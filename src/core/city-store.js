'use strict';
// The Infinite City's saved state for one world. It shares the world's housing.db with LayoutStore
// and ConstructionStore, so the existing world backup covers it and there is one spatial store.
// Only the owner's edits are kept: every generated block comes back from the seed (src/core/city).
// Each change is one transaction, validated by the contract, with a bounded undo history and an
// audit log. A stored document this code cannot read is refused and left as it is.
const { randomUUID } = require('node:crypto');
const city = require('./city/index.mjs');

const HISTORY = 40;
const LOG_KEEP = 500;
const CHANGES = Object.freeze(['name', 'type', 'style', 'tint', 'floors', 'app']);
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
    `);
    this.db.prepare('INSERT OR IGNORE INTO city_state(singleton,seed,edits,revision) VALUES (1,?,?,0)').run(city.DEFAULT_SEED, JSON.stringify(city.emptyEdits()));
  }
  tx(action) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const out = action(); this.db.exec('COMMIT'); return out; }
    catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
  }
  read() {
    const r = this.db.prepare('SELECT seed,edits,revision FROM city_state WHERE singleton=1').get();
    let edits;
    try { edits = city.validEdits(JSON.parse(r.edits)); }
    catch (e) { throw Object.assign(Error('This world\'s saved city could not be read (' + String(e.message).slice(0, 120) + '). It was left unchanged. Reset the city in City Hall to start again from the seed; the unreadable copy is kept.'), { code: 'CITY_DAMAGED' }); }
    return { seed: city.validSeed(r.seed), edits, revision: r.revision };
  }
  state() {
    const s = this.read();
    return { format: city.FORMAT, ...s, pluginTypes: city.pluginTypes(), canUndo: !!this.db.prepare('SELECT id FROM city_history WHERE damaged=0 ORDER BY id DESC LIMIT 1').get(),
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
    return city.applyEdits(city.chunk(s.seed, cx, cz), s.edits);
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
  setSeed(seed) { return this.change('seed', null, { seed }, () => ({ seed })); }
  // Rename, restyle, retype or reassign any building. Generated and named buildings keep an
  // override; a placed building is changed in place.
  alter(id, change) {
    city.validId(id);
    const clean = city.validOverride(change);
    return this.change('alter', id, clean, (seed, edits) => {
      const placed = edits.buildings.find((b) => b.id === id);
      if (placed) Object.assign(placed, clean);
      else {
        if (!this.existsGenerated(seed, id)) throw Error('No such building in this city.');
        edits.overrides[id] = { ...edits.overrides[id], ...clean };
      }
      return { edits };
    });
  }
  existsGenerated(seed, id) {
    const g = /^g_(-?\d+)_(-?\d+)_\d+$/.exec(id);
    if (g) return city.chunk(seed, Number(g[1]), Number(g[2])).buildings.some((b) => b.id === id);
    return city.directory(seed).some((b) => b.id === id);
  }
  // Put a new building on free ground inside one block. The store mints the id.
  place(input) {
    const b = city.validBuilding({ tint: 0, rot: 0, ...input, id: 'u_' + randomUUID() });
    if (!city.typeOf(b.type)) throw Error('That building type comes from a plugin that is not switched on.');
    const cx = chunkOf(b.x), cz = chunkOf(b.z), lx = b.x - cx * city.CHUNK, lz = b.z - cz * city.CHUNK, lo = city.ROAD + city.WALK;
    if (lx < lo || lz < lo || lx + b.w > city.CHUNK - city.WALK || lz + b.d > city.CHUNK - city.WALK) throw Error('A building stands inside one block, clear of the roads and sidewalks.');
    return this.change('place', b.id, { type: b.type, x: b.x, z: b.z }, (seed, edits) => {
      if (edits.buildings.length >= city.LIMITS.buildings) throw Error(`A city keeps at most ${city.LIMITS.buildings} placed buildings.`);
      const there = city.applyEdits(city.chunk(seed, cx, cz), edits).buildings;
      if (there.some((o) => overlaps(b, o))) throw Error('Another building already stands there.');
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
      if (n >= 0) { edits.buildings.splice(n, 1); return { edits }; }
      if (!id.startsWith('g_')) throw Error('A named building cannot be removed. Assign it a different app instead.');
      if (!this.existsGenerated(seed, id)) throw Error('No such building in this city.');
      if (!edits.removed.includes(id)) edits.removed.push(id);
      delete edits.overrides[id];
      return { edits };
    });
  }
  // Give a generated or named building back its original form.
  restore(id) {
    city.validId(id);
    return this.change('restore', id, null, (seed, edits) => {
      edits.removed = edits.removed.filter((x) => x !== id);
      delete edits.overrides[id];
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
    return JSON.stringify(city.validLayout({ format: city.FORMAT, seed: s.seed, name, edits: s.edits }), null, 2);
  }
  import(text) {
    if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > city.LIMITS.importBytes) throw Error('A city layout file is at most 512 KB.');
    const layout = city.parseLayout(text);
    return this.change('import', null, { name: layout.name, seed: layout.seed }, () => ({ seed: layout.seed, edits: layout.edits }));
  }
  // Start again from the seed. A readable document goes to the undo history; an unreadable one is
  // kept in the same table, marked damaged and never offered for undo, so nothing is thrown away.
  reset() {
    return this.tx(() => {
      const r = this.db.prepare('SELECT seed,edits FROM city_state WHERE singleton=1').get();
      let readable = true;
      try { city.validSeed(r.seed); city.validEdits(JSON.parse(r.edits)); } catch { readable = false; }
      this.db.prepare('INSERT INTO city_history(seed,edits,damaged) VALUES (?,?,?)').run(String(r.seed), String(r.edits), readable ? 0 : 1);
      let seed = city.DEFAULT_SEED;
      try { seed = city.validSeed(r.seed); } catch {}
      this.db.prepare('UPDATE city_state SET seed=?, edits=?, revision=revision+1 WHERE singleton=1').run(seed, JSON.stringify(city.emptyEdits()));
      this.note('reset', null, { readable });
      return this.state();
    });
  }
}

module.exports = { CityStore, CHANGES };
