'use strict';
// The Infinite City's saved state for one world. It shares the world's housing.db with LayoutStore
// and ConstructionStore, so the existing world backup covers it and there is one spatial store.
// Only the owner's edits are kept: every generated block comes back from the seed (src/core/city).
// Each change is one transaction, validated by the contract, with a bounded undo history and an
// audit log. A stored document this code cannot read is refused and left as it is.
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const city = require('./city/index.mjs');

const HISTORY = 40;
const LOG_KEEP = 500;
const FOUND_KEEP = 512;
const CHANGES = Object.freeze(['name', 'type', 'style', 'tint', 'floors', 'app', 'room']);
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;
const chunkOf = (v) => Math.floor(v / city.CHUNK);

class CityStore {
  constructor(layout, { now = () => new Date().toISOString() } = {}) {
    this.db = layout.db;
    this.now = now;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS city_state (singleton INTEGER PRIMARY KEY CHECK(singleton=1), seed TEXT NOT NULL, edits TEXT NOT NULL, revision INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS city_history (id INTEGER PRIMARY KEY, seed TEXT NOT NULL, edits TEXT NOT NULL, damaged INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS city_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, op TEXT NOT NULL, target TEXT, detail TEXT);
      CREATE TABLE IF NOT EXISTS city_assets (id TEXT PRIMARY KEY, name TEXT NOT NULL, bytes INTEGER NOT NULL, triangles INTEGER NOT NULL, size TEXT NOT NULL, data TEXT NOT NULL, added_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS city_found (seed TEXT NOT NULL, id TEXT NOT NULL, found_at TEXT NOT NULL, PRIMARY KEY (seed, id)) WITHOUT ROWID;
    `);
    this.db.prepare('INSERT OR IGNORE INTO city_state(singleton,seed,edits,revision) VALUES (1,?,?,0)').run(city.DEFAULT_SEED, JSON.stringify(city.emptyEdits()));
  }
  tx(action) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const out = action(); this.db.exec('COMMIT'); return out; }
    catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
  }
  // The one saved row, checked. Whatever is wrong with it (cut short, not JSON, a field or a value
  // this version does not know, a bad seed, the row itself gone) is answered the same way: the
  // damage is named, nothing is changed, and City Hall's reset is the way back.
  read() {
    const r = this.db.prepare('SELECT seed,edits,revision FROM city_state WHERE singleton=1').get();
    try {
      if (!r) throw Error('its record is missing');
      return { seed: city.validSeed(r.seed), edits: city.validEdits(JSON.parse(r.edits)), revision: r.revision };
    } catch (e) {
      const why = String(e.message).slice(0, 120).replace(/[^\x20-\x7e]/g, '?');
      throw Object.assign(Error('This world\'s saved city could not be read (' + why + '). It was left unchanged. Reset the city in City Hall to start again from the seed; the unreadable copy is kept.'), { code: 'CITY_DAMAGED' });
    }
  }
  state() {
    const s = this.read();
    return { format: city.FORMAT, ...s, pluginTypes: city.pluginTypes(), found: this.db.prepare('SELECT id FROM city_found WHERE seed=? ORDER BY found_at,id').all(s.seed).map((r) => r.id), canUndo: !!this.db.prepare('SELECT id FROM city_history WHERE damaged=0 ORDER BY id DESC LIMIT 1').get(),
      counts: { placed: s.edits.buildings.length, changed: Object.keys(s.edits.overrides).length, removed: s.edits.removed.length } };
  }
  note(op, target, detail) {
    this.db.prepare('INSERT INTO city_log(at,op,target,detail) VALUES (?,?,?,?)').run(this.now(), op, target ?? null, detail == null ? null : JSON.stringify(detail).slice(0, 400));
    this.db.prepare('DELETE FROM city_log WHERE id NOT IN (SELECT id FROM city_log ORDER BY id DESC LIMIT ?)').run(LOG_KEEP);
  }
  log(limit = 50) {
    return this.db.prepare('SELECT at,op,target,detail FROM city_log ORDER BY id DESC LIMIT ?').all(Math.min(LOG_KEEP, Math.max(1, limit | 0)))
      .map((r) => ({ at: r.at, op: r.op, target: r.target, detail: r.detail ? JSON.parse(r.detail) : null }));
  }
  // fn(seed, edits) returns { seed, edits } or nothing for "no change". Runs inside one transaction.
  change(op, target, detail, fn) {
    return this.tx(() => {
      const prev = this.read(), made = fn(prev.seed, structuredClone(prev.edits));
      const next = { seed: city.validSeed(made.seed ?? prev.seed), edits: city.validEdits(made.edits ?? prev.edits) };
      const before = JSON.stringify(prev.edits), after = JSON.stringify(next.edits);
      if (before === after && prev.seed === next.seed) return this.state();
      this.db.prepare('INSERT INTO city_history(seed,edits) VALUES (?,?)').run(prev.seed, before);
      this.db.prepare('DELETE FROM city_history WHERE damaged=0 AND id NOT IN (SELECT id FROM city_history WHERE damaged=0 ORDER BY id DESC LIMIT ?)').run(HISTORY);
      this.db.prepare('UPDATE city_state SET seed=?, edits=?, revision=revision+1 WHERE singleton=1').run(next.seed, after);
      this.note(op, target, detail);
      return this.state();
    });
  }
  block(cx, cz) {
    const s = this.read();
    return city.blockOf(s.seed, cx, cz, s.edits);
  }
  directory() { const s = this.read(); return city.directory(s.seed, s.edits); }
  find(id) {
    city.validId(id);
    const s = this.read();
    const placed = s.edits.buildings.find((b) => b.id === id);
    if (placed) return this.block(chunkOf(placed.x), chunkOf(placed.z)).buildings.find((b) => b.id === id);
    const g = /^g_(-?\d+)_(-?\d+)_\d+$/.exec(id);
    if (g) return this.block(Number(g[1]), Number(g[2])).buildings.find((b) => b.id === id) ?? null;
    return this.directory().find((b) => b.id === id) ?? null;
  }
  // Growing the city from another seed makes other generated buildings under the same ids, so a room
  // furnished for the old one is given back wherever the furniture no longer fits.
  setSeed(seed) { return this.change('seed', null, { seed }, (old, edits) => { this.dropUnfit(city.validSeed(seed), edits); return { seed, edits }; }); }
  // Give an agent a home of the owner's choosing (any building that is there), or (null) give the
  // choice back. Where an agent's character stands when it is off duty, and nothing else.
  house(agentId, buildingId) {
    city.validAgentId(agentId);
    if (buildingId !== null) city.validId(buildingId);
    return this.change('house', agentId, { building: buildingId }, (seed, edits) => {
      if (buildingId === null) { delete edits.homes[agentId]; return { edits }; }
      if (!city.directory(seed, edits).some((x) => x.id === buildingId)) throw Error('Choose a named building or one you placed or changed.');
      if (!edits.homes[agentId] && Object.keys(edits.homes).length >= city.LIMITS.homes) throw Error(`A city keeps at most ${city.LIMITS.homes} chosen homes.`);
      edits.homes[agentId] = buildingId;
      return { edits };
    });
  }
  // Dress an agent's character: a top, trousers and a hat from the contract's fixed lists, or
  // (null) back to what its HR avatar has. How it looks in the city, and nothing else.
  dress(agentId, wear) {
    city.validAgentId(agentId);
    const clean = wear === null ? null : city.validWear(wear);
    return this.change('dress', agentId, { wear: clean }, (seed, edits) => {
      if (clean === null) { delete edits.wear[agentId]; return { edits }; }
      if (!edits.wear[agentId] && Object.keys(edits.wear).length >= city.LIMITS.wear) throw Error(`A city keeps at most ${city.LIMITS.wear} dressed agents.`);
      edits.wear[agentId] = clean;
      return { edits };
    });
  }
  // Rename, restyle, retype or reassign any building. Generated and named buildings keep an
  // override; a placed building is changed in place.
  alter(id, change) {
    city.validId(id);
    const clean = city.validOverride(change);
    return this.change('alter', id, clean, (seed, edits) => {
      const placed = edits.buildings.find((b) => b.id === id);
      if (placed) Object.assign(placed, clean);
      else {
        if (!this.existsGenerated(seed, id, edits)) throw Error('No such building in this city.');
        edits.overrides[id] = { ...edits.overrides[id], ...clean };
      }
      // Another kind of room has other furniture of its own: what the owner stood in it has to fit still.
      if (edits.rooms[id]) { try { this.roomHolds(seed, edits, id); } catch (e) { throw Error(`${e.message} This building's room has furniture of yours in it: give the room back as generated first, or keep the building as it is.`); } }
      return { edits };
    });
  }
  // Where a placed building may stand: inside one block, clear of roads and walks, on free ground.
  fits(seed, edits, b) {
    const cx = chunkOf(b.x), cz = chunkOf(b.z), lx = b.x - cx * city.CHUNK, lz = b.z - cz * city.CHUNK, lo = city.ROAD + city.WALK;
    if (lx < lo || lz < lo || lx + b.w > city.CHUNK - city.WALK || lz + b.d > city.CHUNK - city.WALK) throw Error('A building stands inside one block, clear of the roads and sidewalks.');
    if (city.blockOf(seed, cx, cz, edits).buildings.some((o) => o.id !== b.id && overlaps(b, o))) throw Error('Another building already stands there.');
  }
  // Move or turn a building the owner placed. Generated and named buildings stay where the seed put them.
  move(id, to) {
    city.validId(id);
    if (!to || typeof to !== 'object' || Array.isArray(to)) throw Error('Say where the building goes.');
    return this.change('move', id, { x: to.x, z: to.z, rot: to.rot }, (seed, edits) => {
      const at = edits.buildings.findIndex((b) => b.id === id);
      if (at < 0) throw Error(this.existsGenerated(seed, id, edits) ? 'Only a building you placed can be moved.' : 'No such building in this city.');
      const next = city.validBuilding({ ...edits.buildings[at], x: to.x ?? edits.buildings[at].x, z: to.z ?? edits.buildings[at].z, rot: to.rot ?? edits.buildings[at].rot });
      this.fits(seed, edits, next);
      edits.buildings[at] = next;
      // A room is generated for where its building stands (over a station it has stairs down), so
      // what the owner stood in it has to fit the room it becomes there.
      if (edits.rooms[id]) { try { this.roomHolds(seed, edits, id); } catch (e) { throw Error(`${e.message} This building's room has furniture of yours in it: give the room back as generated first, or leave the building where it is.`); } }
      return { edits };
    });
  }
  // Give an agent a workplace of the owner's choosing, or (null) give the choice back to its profession.
  // Only the place is saved here: who the agent is and what it does stay in the app's own records.
  assign(agentId, buildingId) {
    city.validAgentId(agentId);
    if (buildingId !== null) city.validId(buildingId);
    return this.change('assign', agentId, { building: buildingId }, (seed, edits) => {
      if (buildingId === null) { delete edits.posts[agentId]; return { edits }; }
      const b = city.directory(seed, edits).find((x) => x.id === buildingId);
      if (!b) throw Error('Choose a named building or one you placed or changed.');
      if (!city.interior(b)) throw Error(b.name + ' has no inside to work in.');
      if (!edits.posts[agentId] && Object.keys(edits.posts).length >= city.LIMITS.posts) throw Error(`A city keeps at most ${city.LIMITS.posts} placed agents.`);
      edits.posts[agentId] = buildingId;
      return { edits };
    });
  }
  // Name a district past the first twelve, or (null) give it back its generated name.
  nameDistrict(id, change) {
    city.validOuter(id);
    const clean = change === null ? null : city.validDistrict(change);
    return this.change('district', id, clean, (seed, edits) => {
      if (clean === null) delete edits.districts[id];
      else { if (!edits.districts[id] && Object.keys(edits.districts).length >= city.LIMITS.districts) throw Error(`A city keeps at most ${city.LIMITS.districts} renamed districts.`); edits.districts[id] = clean; }
      return { edits };
    });
  }
  // Lay a block out as a park or a plaza, close its two streets to traffic, or (null) undo both.
  // A block with a named building keeps its plan: those are the doors to the apps.
  landscape(cx, cz, change) {
    if (!Number.isInteger(cx) || !Number.isInteger(cz)) throw Error('That is not a block.');
    const key = city.validBlockKey(cx + ',' + cz), clean = change === null ? null : city.validBlock(change);
    return this.change('block', key, clean, (seed, edits) => {
      if (clean === null) { delete edits.blocks[key]; return { edits }; }
      if (clean.pattern && city.chunk(seed, cx, cz).buildings.some((b) => b.origin === 'landmark')) throw Error('A block with a named building keeps its plan.');
      if (clean.pattern && edits.buildings.some((b) => chunkOf(b.x) === cx && chunkOf(b.z) === cz)) throw Error('Move or remove the buildings you placed on this block first.');
      if (!edits.blocks[key] && Object.keys(edits.blocks).length >= city.LIMITS.blocks) throw Error(`A city keeps at most ${city.LIMITS.blocks} changed blocks.`);
      edits.blocks[key] = { ...edits.blocks[key], ...clean };
      return { edits };
    });
  }
  setTheme(id) { return this.change('theme', null, { theme: id }, (seed, edits) => { edits.theme = city.validTheme(id); return { edits }; }); }
  // Stand a street part somewhere: a bench, a tree, a parked car. Not inside a building.
  addProp(input) {
    const p = city.validProp({ rot: 0, ...input, id: 'k_' + randomBytes(4).toString('hex') });
    return this.change('prop', p.id, { part: p.part, x: p.x, z: p.z }, (seed, edits) => {
      if (edits.props.length >= city.LIMITS.props) throw Error(`A city keeps at most ${city.LIMITS.props} placed parts.`);
      if (city.blockOf(seed, chunkOf(p.x), chunkOf(p.z), edits).buildings.some((b) => p.x > b.x && p.x < b.x + b.w && p.z > b.z && p.z < b.z + b.d)) throw Error('A building stands there.');
      edits.props.push(p);
      return { edits };
    });
  }
  removeProp(id) {
    return this.change('unprop', id, null, (seed, edits) => {
      const n = edits.props.findIndex((p) => p.id === id);
      if (n < 0) throw Error('No such placed part.');
      edits.props.splice(n, 1);
      return { edits };
    });
  }
  // ---- 3D models the owner imported ----------------------------------------------------------------
  // A model is a .glb file the owner chose. It is read by the city's guarded reader before anything
  // is kept: static triangles only, nothing outside the file, bounded in bytes, triangles and size.
  // The checked file's own bytes are stored (as base64 text, so every saved row can be read and written down),
  // so a backup of the world holds them.
  models() {
    const placed = this.read().edits.models;
    return this.db.prepare('SELECT id,name,bytes,triangles,size,added_at FROM city_assets ORDER BY added_at,id').all()
      .map((r) => ({ id: r.id, name: r.name, bytes: r.bytes, triangles: r.triangles, size: JSON.parse(r.size), addedAt: r.added_at, placed: placed.filter((m) => m.asset === r.id).length }));
  }
  addModel(name, bytes) {
    const clean = city.validName(name);
    if (!(bytes instanceof Uint8Array)) throw Error('Choose a .glb file.');
    const L = city.LIMITS, made = city.modelFromGlb(bytes, { maxBytes: L.assetBytes, maxTriangles: L.assetTriangles, maxSide: L.assetSide });
    const id = 'm_' + createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    return this.tx(() => {
      if (!this.db.prepare('SELECT id FROM city_assets WHERE id=?').get(id)) {
        if (this.db.prepare('SELECT COUNT(*) n FROM city_assets').get().n >= L.assets) throw Error(`A world keeps at most ${L.assets} imported models. Remove one first.`);
        this.db.prepare('INSERT INTO city_assets(id,name,bytes,triangles,size,data,added_at) VALUES (?,?,?,?,?,?,?)').run(id, clean, bytes.length, made.triangles, JSON.stringify(made.size), Buffer.from(bytes).toString('base64'), this.now());
        this.note('model', id, { name: clean, bytes: bytes.length, triangles: made.triangles });
      }
      return { id, models: this.models() };
    });
  }
  // The triangles of a model, for the window to draw. Read again from the stored file every time.
  modelMesh(id) {
    const r = this.db.prepare('SELECT data FROM city_assets WHERE id=?').get(city.validAssetId(id));
    if (!r) throw Error('No such imported model.');
    const L = city.LIMITS;
    return city.modelFromGlb(new Uint8Array(Buffer.from(String(r.data), 'base64')), { maxBytes: L.assetBytes, maxTriangles: L.assetTriangles, maxSide: L.assetSide });
  }
  removeModel(id) {
    city.validAssetId(id);
    return this.tx(() => {
      const used = this.read().edits.models.filter((m) => m.asset === id).length;
      if (used) throw Error(`This model stands in the city ${used === 1 ? 'once' : used + ' times'}. Remove it from the street first.`);
      if (!this.db.prepare('DELETE FROM city_assets WHERE id=?').run(id).changes) throw Error('No such imported model.');
      this.note('unmodel', id, null);
      return { models: this.models() };
    });
  }
  placeModel(input) {
    const m = city.validModel({ rot: 0, scale: 100, ...input, id: 'q_' + randomBytes(4).toString('hex') });
    return this.change('stand', m.id, { asset: m.asset, x: m.x, z: m.z }, (seed, edits) => {
      if (!this.db.prepare('SELECT id FROM city_assets WHERE id=?').get(m.asset)) throw Error('No such imported model.');
      if (edits.models.length >= city.LIMITS.models) throw Error(`A city keeps at most ${city.LIMITS.models} placed models.`);
      if (city.blockOf(seed, chunkOf(m.x), chunkOf(m.z), edits).buildings.some((b) => m.x > b.x && m.x < b.x + b.w && m.z > b.z && m.z < b.z + b.d)) throw Error('A building stands there.');
      edits.models.push(m);
      return { edits };
    });
  }
  unplaceModel(id) {
    return this.change('unstand', id, null, (seed, edits) => {
      const n = edits.models.findIndex((m) => m.id === id);
      if (n < 0) throw Error('No such placed model.');
      edits.models.splice(n, 1);
      return { edits };
    });
  }
  // The owner walked through the unmarked door of this building: it is remembered for this seed, so
  // fast travel can list it from now on. This is the only thing a passage ever writes, and it is
  // refused for a building that hides none. Not an edit: nothing to undo, and Reset leaves it.
  found(id) {
    city.validId(id);
    return this.tx(() => {
      const s = this.read(), b = city.buildingById(s.seed, s.edits, id);
      if (!b || !city.passageOf(s.seed, s.edits, b)) throw Error('There is no unmarked door in that building.');
      if (!this.db.prepare('SELECT id FROM city_found WHERE seed=? AND id=?').get(s.seed, id)) {
        if (this.db.prepare('SELECT COUNT(*) n FROM city_found WHERE seed=?').get(s.seed).n >= FOUND_KEEP) throw Error(`A city remembers at most ${FOUND_KEEP} found passages.`);
        this.db.prepare('INSERT INTO city_found(seed,id,found_at) VALUES (?,?,?)').run(s.seed, id, this.now());
        this.note('found', id, null);
      }
      return this.state();
    });
  }
  // Whether the seed makes a building with this id, in the zone its district has now.
  existsGenerated(seed, id, edits = null) {
    const g = /^g_(-?\d+)_(-?\d+)_\d+$/.exec(id);
    if (g) return city.chunk(seed, Number(g[1]), Number(g[2]), city.zoningOf(edits, Number(g[1]), Number(g[2]))).buildings.some((b) => b.id === id);
    return city.directory(seed).some((b) => b.id === id);
  }
  // Put a new building on free ground inside one block. The store mints the id.
  place(input) {
    const b = city.validBuilding({ tint: 0, rot: 0, ...input, id: 'u_' + randomUUID() });
    if (!city.typeOf(b.type)) throw Error('That building type comes from a plugin that is not switched on.');
    return this.change('place', b.id, { type: b.type, x: b.x, z: b.z }, (seed, edits) => {
      if (edits.buildings.length >= city.LIMITS.buildings) throw Error(`A city keeps at most ${city.LIMITS.buildings} placed buildings.`);
      this.fits(seed, edits, b);
      edits.buildings.push(b);
      return { edits };
    });
  }
  // Take a building away. A placed one is deleted; a generated one is listed as removed and can be
  // restored. Named buildings stay: they are the doors to the apps (reassign them instead).
  remove(id) {
    city.validId(id);
    return this.change('remove', id, null, (seed, edits) => {
      const n = edits.buildings.findIndex((b) => b.id === id);
      if (n >= 0) { edits.buildings.splice(n, 1); delete edits.rooms[id]; return { edits }; }
      if (!id.startsWith('g_')) throw Error('A named building cannot be removed. Assign it a different app instead.');
      if (!this.existsGenerated(seed, id, edits)) throw Error('No such building in this city.');
      if (!edits.removed.includes(id)) edits.removed.push(id);
      delete edits.overrides[id]; delete edits.rooms[id];
      return { edits };
    });
  }
  // Give a generated or named building back its original form.
  restore(id) {
    city.validId(id);
    return this.change('restore', id, null, (seed, edits) => {
      edits.removed = edits.removed.filter((x) => x !== id);
      delete edits.overrides[id]; delete edits.rooms[id];
      return { edits };
    });
  }
  // ---- furniture in a room ------------------------------------------------------------------------
  // Each change is checked twice by the city contract: the piece fits (inside the walls, on free
  // floor), and the room can still be used (the way in, every door, the terminal and every seat
  // are reached on foot, as they were in the room as generated).
  roomFor(seed, edits, id) {
    const b = city.buildingById(seed, edits, id);
    if (!b) throw Error('No such building in this city.');
    const room = city.roomOf(seed, edits, b);
    if (!room) throw Error('A street kiosk has no inside to furnish.');
    return room;
  }
  // The saved furniture of one room still holds: every piece fits and the room can be used.
  roomHolds(seed, edits, id) {
    const room = this.roomFor(seed, edits, id);
    for (const p of room.parts) if (p.own) city.checkPiece(room, p, room.parts.filter((o) => o !== p));
    city.checkFurnished(this.roomFor(seed, { ...edits, rooms: {} }, id), room);
  }
  // Give back every furnished room that no longer holds. Returns how many.
  dropUnfit(seed, edits) {
    let dropped = 0;
    for (const id of Object.keys(edits.rooms)) { try { this.roomHolds(seed, edits, id); } catch { delete edits.rooms[id]; dropped++; } }
    return dropped;
  }
  furnishing(op, id, detail, fn) {
    city.validId(id);
    return this.change(op, id, detail, (seed, edits) => {
      const room = this.roomFor(seed, edits, id);
      const edit = { added: [...(edits.rooms[id]?.added ?? [])], removed: [...(edits.rooms[id]?.removed ?? [])] };
      fn(edit, room);
      if (edit.added.length || edit.removed.length) {
        if (!edits.rooms[id] && Object.keys(edits.rooms).length >= city.LIMITS.rooms) throw Error(`A city keeps at most ${city.LIMITS.rooms} furnished rooms.`);
        edits.rooms[id] = city.validRoomEdit(edit);
      } else delete edits.rooms[id];
      city.checkFurnished(this.roomFor(seed, { ...edits, rooms: {} }, id), this.roomFor(seed, edits, id));
      return { edits };
    });
  }
  // A generated piece of a room by its key, if it may be taken out.
  generatedPiece(room, ref) {
    city.validGeneratedKey(ref);
    const p = room.parts.find((x) => !x.own && city.partKey(x) === ref);
    if (!p) throw Error('No such piece in this room.');
    const why = city.fixedPiece(room, p);
    if (why) throw Error(why === 'door' ? 'A door stays where it is.' : 'An agent\'s seat is here. It stays.');
    return p;
  }
  // Stand a piece of the kit in a building's room.
  furnish(id, input) {
    const piece = city.validFurniture({ rot: 0, ...input, id: 'f_' + randomBytes(4).toString('hex') });
    return this.furnishing('furnish', id, { part: piece.part, x: piece.x, z: piece.z }, (edit, room) => {
      if (edit.added.length >= city.LIMITS.furniture) throw Error(`A room keeps at most ${city.LIMITS.furniture} pieces of your furniture.`);
      city.checkPiece(room, piece);
      edit.added.push(piece);
    });
  }
  // Move or turn a piece. One the owner placed is changed in place; a generated one is taken out
  // and a piece of the same kind is stood where the owner said.
  refurnish(id, ref, to) {
    if (!to || typeof to !== 'object' || Array.isArray(to)) throw Error('Say where the piece goes.');
    return this.furnishing('refurnish', id, { ref: String(ref).slice(0, 60), x: to.x, z: to.z, rot: to.rot }, (edit, room) => {
      if (typeof ref === 'string' && ref.startsWith('f_')) {
        const at = edit.added.findIndex((f) => f.id === city.validFurnitureId(ref));
        if (at < 0) throw Error('No such piece in this room.');
        const next = city.validFurniture({ ...edit.added[at], x: to.x ?? edit.added[at].x, z: to.z ?? edit.added[at].z, rot: to.rot ?? edit.added[at].rot });
        city.checkPiece(room, next, room.parts.filter((p) => p.own !== ref));
        edit.added[at] = next;
        return;
      }
      const p = this.generatedPiece(room, ref);
      if (p.y || !city.ROOM_PARTS.includes(p.part)) throw Error('That piece can be taken out, but not moved.');
      if (edit.added.length >= city.LIMITS.furniture) throw Error(`A room keeps at most ${city.LIMITS.furniture} pieces of your furniture.`);
      const next = city.validFurniture({ id: 'f_' + randomBytes(4).toString('hex'), part: p.part, x: to.x, z: to.z, rot: to.rot ?? p.rot ?? 0 });
      // Checked against the room without the piece itself and without what stands on it.
      city.checkPiece(room, next, city.furnish(room, { removed: [ref] }).parts);
      if (!edit.removed.includes(ref)) edit.removed.push(ref);
      edit.added.push(next);
    });
  }
  // Take a piece out of a room: one the owner placed, or a generated one.
  unfurnish(id, ref) {
    return this.furnishing('unfurnish', id, { ref: String(ref).slice(0, 60) }, (edit, room) => {
      if (typeof ref === 'string' && ref.startsWith('f_')) {
        const at = edit.added.findIndex((f) => f.id === city.validFurnitureId(ref));
        if (at < 0) throw Error('No such piece in this room.');
        edit.added.splice(at, 1);
        return;
      }
      this.generatedPiece(room, ref);
      if (!edit.removed.includes(ref)) edit.removed.push(ref);
    });
  }
  // Give a room back as it was generated.
  clearRoom(id) { return this.furnishing('clear-room', id, null, (edit) => { edit.added.length = 0; edit.removed.length = 0; }); }

  // ---- one building as a file ---------------------------------------------------------------------
  // The text of a building template: how the building looks, how big it is, and its room as
  // furnished. No id, no place, no app, nothing else of this world.
  exportBuilding(id) {
    city.validId(id);
    const s = this.read(), b = city.buildingById(s.seed, s.edits, id);
    if (!b) throw Error('No such building in this city.');
    // The room a building shows can come from the app assigned to it, and the app stays behind. The
    // file then names that room, so the copy has the room the template was saved with.
    const shown = city.roomKind(b), alone = city.roomKind({ type: b.type, style: b.style, ...(b.room ? { room: b.room } : {}) });
    const room = shown && shown !== alone ? shown : b.room;
    const building = { name: b.name, type: b.type, style: b.style, tint: b.tint, floors: b.floors, w: b.w, d: b.d, ...(room ? { room } : {}), roomKey: city.roomKeyOf(b) };
    let t;
    try { t = city.validBuildingTemplate({ format: city.BUILDING_FORMAT, building, ...(s.edits.rooms[id] ? { room: s.edits.rooms[id] } : {}) }); }
    catch (e) { throw Error('This building cannot be saved as a template: ' + e.message); }
    return JSON.stringify(t.room ? t : { format: t.format, building: t.building }, null, 2);
  }
  // Place a building from a template file around a spot. The store mints every id; a template's
  // furniture has to fit the room the building gets here, or nothing is placed.
  placeTemplate(text, at) {
    if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > city.LIMITS.templateBytes) throw Error('A building template file is at most 64 KB.');
    const t = city.parseBuildingTemplate(text);
    if (!at || typeof at !== 'object' || Array.isArray(at)) throw Error('Say where the building goes.');
    const b = city.validBuilding({ ...t.building, id: 'u_' + randomUUID(), x: Math.round(at.x - t.building.w / 2), z: Math.round(at.z - t.building.d / 2), rot: 0 });
    if (!city.typeOf(b.type)) throw Error('That building type comes from a plugin that is not switched on.');
    return this.change('place', b.id, { type: b.type, x: b.x, z: b.z, template: true }, (seed, edits) => {
      if (edits.buildings.length >= city.LIMITS.buildings) throw Error(`A city keeps at most ${city.LIMITS.buildings} placed buildings.`);
      this.fits(seed, edits, b);
      edits.buildings.push(b);
      if (t.room) {
        if (Object.keys(edits.rooms).length >= city.LIMITS.rooms) throw Error(`A city keeps at most ${city.LIMITS.rooms} furnished rooms.`);
        edits.rooms[b.id] = { added: t.room.added.map((f) => ({ ...f, id: 'f_' + randomBytes(4).toString('hex') })), removed: t.room.removed };
        try { this.roomHolds(seed, edits, b.id); } catch (e) { throw Error('The template\'s furniture does not fit its room here: ' + e.message + ' Nothing was placed.'); }
      }
      return { edits };
    });
  }
  undo() {
    return this.tx(() => {
      const last = this.db.prepare('SELECT id,seed,edits FROM city_history WHERE damaged=0 ORDER BY id DESC LIMIT 1').get();
      if (!last) return this.state();
      city.validEdits(JSON.parse(last.edits));
      this.db.prepare('UPDATE city_state SET seed=?, edits=?, revision=revision+1 WHERE singleton=1').run(city.validSeed(last.seed), last.edits);
      this.db.prepare('DELETE FROM city_history WHERE id=?').run(last.id);
      this.note('undo', null, null);
      return this.state();
    });
  }
  export(name = 'City layout') {
    const s = this.read();
    const layout = city.validLayout({ format: city.FORMAT, seed: s.seed, name, edits: s.edits }), blank = city.emptyEdits();
    // What the owner never used is left out, so a plain city still reads in an earlier version of the app.
    for (const k of ['posts', 'homes', 'wear', 'districts', 'blocks', 'props', 'models', 'rooms', 'theme']) if (JSON.stringify(layout.edits[k]) === JSON.stringify(blank[k])) delete layout.edits[k];
    return JSON.stringify(layout, null, 2);
  }
  import(text) {
    if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > city.LIMITS.importBytes) throw Error('A city layout file is at most 512 KB.');
    const layout = city.parseLayout(text);
    // A layout is a file from outside: a room it furnishes for a building this city does not have, or
    // so that it could not be used, is left as generated, and the count is said.
    const dropped = this.dropUnfit(layout.seed, layout.edits);
    const out = this.change('import', null, { name: layout.name, seed: layout.seed, ...(dropped ? { roomsDropped: dropped } : {}) }, () => ({ seed: layout.seed, edits: layout.edits }));
    return dropped ? { ...out, roomsDropped: dropped } : out;
  }
  // Start again from the seed. A readable document goes to the undo history; an unreadable one is
  // kept in the same table, marked damaged and never offered for undo, so nothing is thrown away.
  reset() {
    return this.tx(() => {
      const r = this.db.prepare('SELECT seed,edits FROM city_state WHERE singleton=1').get();
      let readable = true;
      try { city.validSeed(r.seed); city.validEdits(JSON.parse(r.edits)); } catch { readable = false; }
      // A row that is gone leaves nothing to keep; anything else is kept as it was found.
      if (r) this.db.prepare('INSERT INTO city_history(seed,edits,damaged) VALUES (?,?,?)').run(String(r.seed), String(r.edits), readable ? 0 : 1);
      let seed = city.DEFAULT_SEED;
      try { seed = city.validSeed(r.seed); } catch {}
      if (r) this.db.prepare('UPDATE city_state SET seed=?, edits=?, revision=revision+1 WHERE singleton=1').run(seed, JSON.stringify(city.emptyEdits()));
      else this.db.prepare('INSERT INTO city_state(singleton,seed,edits,revision) VALUES (1,?,?,1)').run(seed, JSON.stringify(city.emptyEdits()));
      this.note('reset', null, { readable });
      return this.state();
    });
  }
}

module.exports = { CityStore, CHANGES };
