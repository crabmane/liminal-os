// The Infinite City past its first plan (M7): zoning and growth that keep what the owner built,
// the service level under the blocks, roofs to stand on, unmarked passages, and the loaded city
// staying bounded however far the walker goes. Everything here is generated, so the tests ask the
// generator the same question twice and from both sides of every door.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';
import { createWorld } from '../src/ui/city/world.mjs';
import { buildBlock, PRESETS } from '../src/ui/city/scene.mjs';
import { MESH, STRIDE } from '../src/ui/city/gl.mjs';
import { parseHTML } from 'linkedom';
import { cityView } from '../src/ui/city/view.mjs';

const SEED = city.DEFAULT_SEED;
const AREA = { cx0: -6, cx1: 11, cz0: -6, cz1: 7 }; // the twelve districts and a ring of outer ones
const each = (fn, a = AREA) => { for (let cz = a.cz0; cz <= a.cz1; cz++) for (let cx = a.cx0; cx <= a.cx1; cx++) fn(cx, cz); };
const edits = (over = {}) => ({ ...city.emptyEdits(), ...over });
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;
const OUTER = { cx: 8, cz: -4, id: 'outer_4_0' };

test('the same seed gives the same blocks far past the first twelve districts, and every id is its own', () => {
  const seen = new Set();
  for (const [cx, cz] of [[0, 0], [8, -4], [40, 3], [-37, 12], [4095, -4096], [-250, 250]]) {
    const a = city.chunk(SEED, cx, cz), b = city.chunk(SEED, cx, cz);
    assert.deepEqual(a, b, `block ${cx}, ${cz}`);
    for (const x of a.buildings) { assert.ok(!seen.has(x.id), x.id); seen.add(x.id); assert.ok(city.validId(x.id)); assert.deepEqual(city.buildingById(SEED, null, x.id), x); }
    assert.equal(a.districtId, city.districtAt(cx, cz).id);
  }
  assert.notDeepEqual(city.chunk('another-seed', 40, 3).buildings.map((b) => [b.style, b.floors]), city.chunk(SEED, 40, 3).buildings.map((b) => [b.style, b.floors]));
  assert.equal(city.buildingById(SEED, null, 'g_40_3_99'), null);
  assert.equal(city.buildingById(SEED, null, 'central.no-such-place'), null);
});

test('a district past the first twelve has a generated name that never changes, until its owner names it', () => {
  const names = new Set();
  for (let dx = -3; dx <= 8; dx++) for (let dz = -3; dz <= 6; dz++) {
    const name = city.outerName(SEED, dx, dz);
    assert.equal(name, city.outerName(SEED, dx, dz));
    assert.equal(city.validName(name), name);
    names.add(name);
  }
  assert.ok(names.size > 40, `${names.size} different names over 120 districts`);
  assert.notEqual(city.outerName('another-seed', 4, 0), city.outerName('another-seed', 5, 0));
});

test('zoning an outer district grows other buildings there and keeps everything its owner built', () => {
  const before = city.blockOf(SEED, OUTER.cx, OUTER.cz, edits());
  const other = city.ZONE_IDS.find((z) => z !== before.zone && city.ZONES[z].patterns.every((p) => p !== 'park' && p !== 'plaza'));
  const zoned = edits({ districts: { [OUTER.id]: { name: 'Harbour', zone: other } } });
  const after = city.blockOf(SEED, OUTER.cx, OUTER.cz, zoned);
  assert.equal(after.zone, other);
  assert.ok(after.buildings.every((b) => city.ZONES[other].styles.includes(b.style)), 'the block is built in the chosen zone');
  assert.deepEqual(city.blockOf(SEED, OUTER.cx, OUTER.cz, zoned), after, 'and the same way every time');
  // A core district keeps its plan whatever the document says about it.
  assert.deepEqual(city.blockOf(SEED, 0, -1, edits({ districts: { central: { name: 'x', zone: 'suburb' } } })), city.blockOf(SEED, 0, -1, edits()));
  assert.throws(() => city.validDistrict({ name: 'Harbour', zone: 'casino' }), /Unknown zoning/);
  assert.deepEqual(city.validDistrict({ name: 'Harbour', zone: 'suburb' }), { name: 'Harbour', zone: 'suburb' });

  // The owner's building stands on a lot the first zone left free. Whatever the district is zoned as
  // next, and whatever seed the city is grown from, it stays, and nothing generated stands in it.
  const mine = { id: 'u_00000000-0000-4000-8000-000000000001', name: 'My Works', type: 'vacant', style: 'warehouse', floors: 2, x: OUTER.cx * 64 + 22, z: OUTER.cz * 64 + 22, w: 20, d: 20, rot: 0 };
  for (const zone of city.ZONE_IDS) for (const seed of [SEED, 'second-seed', 'third seed']) {
    const block = city.blockOf(seed, OUTER.cx, OUTER.cz, edits({ buildings: [mine], districts: { [OUTER.id]: { name: 'Harbour', zone } } }));
    const kept = block.buildings.find((b) => b.id === mine.id);
    assert.ok(kept && kept.origin === 'user' && kept.x === mine.x && kept.z === mine.z, `${zone} ${seed}`);
    for (const b of block.buildings) if (b !== kept) assert.ok(!overlap(b, kept), `${zone} ${seed}: ${b.id} stands in the owner's building`);
    for (let i = 0; i < block.buildings.length; i++) for (let j = i + 1; j < block.buildings.length; j++) assert.ok(!overlap(block.buildings[i], block.buildings[j]));
  }
  // A building given other floors is as tall as its floors (it used to keep its old height and only say the new number).
  const taller = city.buildingById(SEED, edits({ overrides: { 'central.city-hall': { floors: 9 } } }), 'central.city-hall');
  assert.deepEqual([taller.floors, taller.h, city.roofOf(taller)?.y ?? null], [9, 36, city.hasRoof(taller) ? 36.7 : null]);
  // A change to a generated building follows its lot: it is still there after the zone changes, as long as the lot is.
  const lot = before.buildings[0], renamed = edits({ overrides: { [lot.id]: { name: 'Kept name' } } });
  assert.equal(city.blockOf(SEED, OUTER.cx, OUTER.cz, renamed).buildings.find((b) => b.id === lot.id).name, 'Kept name');
});

// A grid walk over a space: which cells a walker can reach from where it arrives, and which points it can use there.
function reach(space, solid, point, step = 0.3) {
  const key = (x, z) => Math.round(x / step) + ',' + Math.round(z / step), start = space.spawn, seen = new Set([key(start.x, start.z)]), queue = [[start.x, start.z]], used = new Set();
  assert.ok(!solid(start.x, start.z), `${space.id}: the walker arrives inside something`);
  while (queue.length) {
    const [x, z] = queue.pop(), p = point(x, z);
    if (p) used.add(p.id);
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const nx = x + dx, nz = z + dz, k = key(nx, nz);
      if (!seen.has(k) && !solid(nx, nz)) { seen.add(k); queue.push([nx, nz]); }
    }
  }
  return used;
}
const roomReach = (room) => reach(room, (x, z) => city.roomSolid(room, x, z), (x, z) => city.roomPoint(room, x, z));

test('every door of every room, service level, roof and passage can be walked to and used, and leads somewhere that leads back', () => {
  const count = { rooms: 0, lifts: 0, stairs: 0, hidden: 0, under: 0, tunnels: 0, roofs: 0 };
  each((cx, cz) => {
    const block = city.blockOf(SEED, cx, cz, null), level = city.under(SEED, null, cx, cz);
    assert.equal(!!level, block.buildings.some(city.goesDown) || !!city.stationGridOf(cx, cz), `block ${cx}, ${cz}`);
    for (const b of block.buildings) {
      const room = city.roomOf(SEED, null, b);
      if (!room) { assert.equal(city.interior(b), null); continue; }
      count.rooms++;
      assert.deepEqual(room.points.slice(0, city.interior(b).points.length), city.interior(b).points, 'the room keeps its own points');
      assert.deepEqual(city.roomOf(SEED, null, b), room);
      const used = roomReach(room);
      for (const p of room.points) assert.ok(used.has(p.id), `${b.id} (${room.kind} ${room.w}x${room.d}): “${p.label}” cannot be reached`);
      for (let i = 0; i < room.points.length; i++) for (let j = i + 1; j < room.points.length; j++) assert.ok(Math.hypot(room.points[i].x - room.points[j].x, room.points[i].z - room.points[j].z) >= 1.2, `${b.id}: two doors on top of each other`);
      const byId = Object.fromEntries(room.points.map((p) => [p.id, p]));
      assert.equal(!!byId.lift, city.hasRoof(b)); assert.equal(!!byId.down, city.goesDown(b)); assert.equal(!!byId.hidden, !!city.passageOf(SEED, null, b));
      if (byId.lift) {
        count.lifts++;
        const roof = city.spaceAt(SEED, null, byId.lift.to);
        assert.equal(roof.kind, 'roof'); assert.equal(roof.building.id, b.id);
        assert.deepEqual(roof.space.points.find((p) => p.id === 'lift').to, { room: b.id });
      }
      if (byId.down) {
        count.stairs++;
        assert.deepEqual(byId.down.to, { under: [cx, cz] });
        assert.deepEqual(level.points.find((p) => p.id === 'up:' + b.id)?.to, { room: b.id }, `${b.id}: the service level has no stairs back up`);
      }
      if (byId.hidden) { count.hidden++; assert.equal(byId.hidden.hidden, true); }
    }
    if (level) {
      count.under++;
      const used = reach(level, (x, z) => city.roomSolid(level, x, z), (x, z) => city.roomPoint(level, x, z));
      for (const p of level.points) {
        assert.ok(used.has(p.id), `${level.id}: “${p.label}” cannot be reached`);
        const there = city.spaceAt(SEED, null, p.to);
        assert.ok(there, `${level.id}: “${p.label}” leads nowhere`);
        if (p.to.under) { count.tunnels++; assert.ok(there.space.points.some((back) => back.to.under && back.to.under[0] === cx && back.to.under[1] === cz), `${level.id}: no tunnel back from ${there.space.id}`); }
        else if (p.to.platform) assert.deepEqual(there.space.points.find((back) => back.id === 'up').to, { under: [cx, cz] });
        else assert.ok(there.space.points.some((back) => back.id === 'down'), `${p.to.room} has no stairs down`);
        // Coming through a door, the walker stands by the door that leads back, clear of everything.
        const at = city.arrival(there.space, { under: [cx, cz] });
        assert.ok(!city.roomSolid(there.space, at.x, at.z), `${there.space.id}: arriving from ${level.id} inside something`);
      }
    }
  });
  assert.ok(count.rooms > 600 && count.lifts > 300 && count.stairs > 400 && count.under > 150 && count.tunnels > 300 && count.hidden > 10, JSON.stringify(count));
});

test('a roof is a place to stand: inside the building\'s edge, around what stands on it, with the lift where the walker arrives', () => {
  let crowned = 0, gardens = 0, tanks = 0;
  each((cx, cz) => {
    for (const b of city.blockOf(SEED, cx, cz, null).buildings) {
      const roof = city.roofOf(b);
      assert.equal(!!roof, city.hasRoof(b));
      if (!roof) continue;
      assert.equal(roof.y, b.h + 0.7);
      const [x0, z0, x1, z1] = roof.rect;
      assert.ok(x0 > b.x && z0 > b.z && x1 < b.x + b.w && z1 < b.z + b.d, 'kept back from the edge');
      for (const p of roof.parts) assert.ok(p.x > b.x && p.x < b.x + b.w && p.z > b.z && p.z < b.z + b.d, `${b.id}: ${p.part} hangs over the edge`);
      const used = reach(roof, (x, z) => city.roofSolid(roof, x, z), (x, z) => city.spacePoint(roof, x, z));
      assert.ok(used.has('lift'), `${b.id}: the lift cannot be reached on its own roof`);
      const back = city.arrival(city.roomOf(SEED, null, b), { roof: b.id });
      assert.ok(!city.roomSolid(city.roomOf(SEED, null, b), back.x, back.z));
      if (roof.solids.length) crowned++;
      if (roof.parts.some((p) => p.part === 'planter')) gardens++;
      if (roof.parts.some((p) => p.part === 'water_tank')) tanks++;
    }
  });
  assert.ok(crowned > 3 && gardens > 10 && tanks > 10, JSON.stringify({ crowned, gardens, tanks }));
  assert.equal(city.roofOf(city.buildingById(SEED, null, 'central.search-terminal')), null, 'a street terminal has no roof to stand on');
  // The street view draws the roof's own furniture, so what stands on a roof is there from below too.
  const block = city.blockOf(SEED, 0, -1, null), b = block.buildings.find(city.hasRoof), roof = city.roofOf(b), lift = roof.parts.find((p) => p.part === 'elevator_cab');
  const onRoof = (lod) => buildBlock(block, { preset: PRESETS.ps2, lod }).some((list) => { for (let i = 0; i < list.length; i += STRIDE) if (Math.abs(list[i] - lift.x) < 1.3 && Math.abs(list[i + 2] - lift.z) < 1.3 && list[i + 1] >= roof.y - 0.01 && list[i + 1] < roof.y + 3) return true; return false; });
  assert.equal(onRoof(0), true, 'the lift head is drawn on the roof');
  assert.equal(onRoof(1), false, 'far away it is left out');
});

test('unmarked passages come in pairs that lead to each other; removing a building never re-pairs the others', () => {
  const found = [];
  for (let dx = -1; dx <= 4; dx++) for (let dz = -1; dz <= 3; dz++) for (const [id, partner] of city.passagesOf(SEED, null, dx, dz)) found.push([id, partner, dx, dz]);
  assert.ok(found.length >= 20 && found.some(([, p]) => p) && found.some(([, p]) => !p), `${found.length} passages`);
  for (const [id, partner, dx, dz] of found) {
    const b = city.buildingById(SEED, null, id), passage = city.passageOf(SEED, null, b);
    assert.ok(passage && b.origin === 'generated');
    assert.equal(passage.partner, partner);
    if (partner) {
      assert.equal(city.passagesOf(SEED, null, dx, dz).get(partner), id, 'a pair leads both ways');
      const far = city.spaceAt(SEED, null, passage.points.find((p) => p.id === 'on').to);
      assert.equal(far.kind, 'room'); assert.equal(far.building.id, partner);
      const at = city.arrival(far.space, { passage: id }), door = far.space.points.find((p) => p.hidden);
      assert.ok(Math.hypot(at.x - door.x, at.z - door.z) < 1, 'the walker comes out by the partner\'s unmarked door');
      assert.equal(passage.oneWay, false);
    } else if (passage.points.length > 1) {
      assert.equal(passage.oneWay, true);
      assert.ok(city.spaceAt(SEED, null, passage.points.find((p) => p.id === 'on').to), `${id}: a far door that leads nowhere`);
    }
    const used = reach(passage, (x, z) => city.roomSolid(passage, x, z), (x, z) => city.roomPoint(passage, x, z));
    for (const p of passage.points) assert.ok(used.has(p.id));
    assert.deepEqual(passage.points[0].to, { room: id });
  }
  // The owner removes one building of a pair: its partner's passage has no partner now, every other pair is as it was.
  const [gone, partner, dx, dz] = found.find(([, p]) => p), removed = edits({ removed: [gone] });
  const after = city.passagesOf(SEED, removed, dx, dz), before = city.passagesOf(SEED, null, dx, dz);
  assert.equal(after.has(gone), false);
  assert.equal(after.get(partner), null);
  for (const [id, p] of before) if (id !== gone && id !== partner) assert.equal(after.get(id), p, id);
  assert.equal(city.spaceAt(SEED, removed, { room: gone }), null, 'a door to a building that is gone leads nowhere, and says so by being null');
  // A named building and a building the owner placed never hide one.
  assert.equal(city.passageOf(SEED, null, city.buildingById(SEED, null, 'central.city-hall')), null);
});

test('the loaded city stays bounded however far the walker goes, and a block walked back to is the block it was', () => {
  const world = createWorld();
  world.set({ seed: SEED, edits: edits(), preset: PRESETS.lite });
  const first = JSON.stringify(world.block(3, 3));
  let most = 0;
  for (let step = 0; step < 400; step++) { const got = world.around(step * 64 + 32, 3 * 64 + 32, 2); assert.equal(got.changed, true); most = Math.max(most, world.loaded); }
  assert.ok(most <= 200, `${most} blocks were held at once`);
  assert.ok(world.loaded <= 160);
  assert.equal(JSON.stringify(world.block(3, 3)), first, 'dropped and generated again, it is the same block');
  assert.equal(world.around(399 * 64 + 32, 3 * 64 + 32, 2).changed, false, 'standing still loads nothing');
});

// The view with a stand-in renderer and a stand-in for the app's one IPC entry, which records every call.
function open3d(extra = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], calls = [], frames = [];
  let state = { format: city.FORMAT, seed: SEED, edits: edits(extra.edits), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: () => {}, draw: (frame) => { frames.push(frame); return true; } });
  const call = async (name, ...args) => {
    calls.push([name, ...args]);
    if (name.startsWith('cityPrefs')) return city.normalizePrefs(extra.prefs);
    if (name === 'cityFound') state = { ...state, found: [...new Set([...state.found, args[0]])] };
    return state;
  };
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  const key = (k, type = 'keydown') => { const e = new document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  let clock = 0;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  // A lift, a bus and a train are rides that take a few seconds (M13); these tests are about where they lead.
  const rideOut = () => { for (let i = 0; layer.dataset.ride && i < 150; i++) tick(1); assert.equal(layer.dataset.ride, undefined, 'the ride never ended'); };
  // Stand at one of this place's doors and use it.
  const use = (space, id) => { const p = space.points.find((x) => x.id === id); assert.ok(p, `no point ${id} in ${space.id}`); assert.equal(view.stand(p.x, p.z) || view.stand(...Object.values(city.arrival(space, p.to)).slice(0, 2)), true, `cannot stand at ${id}`); tick(2); key('e'); tick(2); rideOut(); };
  const prompt = () => layer.querySelector('.city-use').textContent, place = () => layer.querySelector('.city-place').textContent;
  return { layer, view, said, calls, frames, key, tick, use, prompt, place };
}

test('a lift, stairs and a tunnel carry the walker from a room to its roof, under the street and up into another building', async () => {
  const ui = open3d(), tower = city.buildingById(SEED, null, 'central.user-settings'), room = city.roomOf(SEED, null, tower);
  await ui.view.open();
  ui.view.enter(tower); ui.tick(2);
  assert.deepEqual([ui.view.where().space, ui.layer.dataset.space], ['room', 'room']);

  // Up: the roof is a place in the city, at the height of the building.
  ui.use(room, 'lift');
  const roof = city.roofOf(tower), up = ui.view.where();
  assert.deepEqual([up.space, up.on, up.inside, up.height], ['roof', tower.id, null, roof.y]);
  assert.equal(ui.layer.dataset.space, 'roof'); assert.equal(ui.layer.dataset.inside, undefined);
  assert.match(ui.said.at(-1), /On the roof of User Settings, 4 floors up/);
  assert.equal(ui.place(), 'Roof of User Settings');
  assert.match(ui.prompt(), /E · Lift down into User Settings/);
  assert.ok(Math.abs(ui.frames.at(-1).cam[1] - (roof.y + 1.7)) < 1e-6, 'the eye is a person\'s height above the roof');
  // Walking stops at the edge, in every direction.
  for (const k of ['w', 'a', 's', 'd']) { ui.key(k); ui.tick(80); ui.key(k, 'keyup'); const at = ui.view.where(); assert.ok(at.x >= roof.rect[0] && at.x <= roof.rect[2] && at.z >= roof.rect[1] && at.z <= roof.rect[3], `walked off the roof with ${k}: ${at.x}, ${at.z}`); }
  assert.notDeepEqual([ui.view.where().x, ui.view.where().z], [up.x, up.z], 'and the walker did move');
  // The building tools still mean the street by this building's door.
  assert.equal(ui.view.here().cx, Math.floor(tower.door[0] / 64));
  // Down again: back in the room, by the lift.
  ui.use(roof, 'lift');
  const back = ui.view.where(), liftDoor = room.points.find((p) => p.id === 'lift');
  assert.deepEqual([back.space, back.inside, back.on, back.height], ['room', tower.id, null, 0]);
  assert.ok(Math.hypot(back.x - liftDoor.x, back.z - liftDoor.z) < 1);

  // Below: the service level of the block, with no street door of its own.
  ui.use(room, 'down');
  const level = city.under(SEED, null, 1, -1);
  assert.equal(ui.view.where().space, 'under'); assert.equal(ui.place(), 'Service level · block 1, -1');
  assert.match(ui.said.at(-1), /On the service level · block 1, -1/);
  ui.key('r'); assert.match(ui.said.at(-1), /no street door here/); assert.equal(ui.view.where().space, 'under');
  ui.key('m'); assert.match(ui.said.at(-1), /map is outside/);
  // A tunnel to the next block, and the stairs up into a building there.
  const tunnel = level.points.find((p) => p.to.under), next = city.under(SEED, null, ...tunnel.to.under);
  ui.use(level, tunnel.id);
  assert.equal(ui.place(), next.name);
  const stairs = next.points.find((p) => p.to.room), other = city.buildingById(SEED, null, stairs.to.room);
  ui.use(next, stairs.id);
  assert.deepEqual([ui.view.where().space, ui.view.where().inside], ['room', other.id]);
  assert.notEqual(other.id, tower.id);
  // And out by that building's own street door.
  ui.use(city.roomOf(SEED, null, other), 'exit');
  const out = ui.view.where();
  assert.deepEqual([out.space, out.inside], [null, null]);
  assert.ok(Math.hypot(out.x - other.door[0], out.z - other.door[1]) < 3, 'on the street by the other building');
  // Nothing on the way wrote anything: the view read the saved city, its view choices and recorded state, and no more.
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
});

test('an unmarked door is remembered once it is used, listed in fast travel, and writes nothing else', async () => {
  const ui = open3d(), a = city.buildingById(SEED, null, 'g_-2_-3_0'), passage = city.passageOf(SEED, null, a), b = city.buildingById(SEED, null, passage.partner);
  await ui.view.open();
  ui.view.enter(a); ui.tick(2);
  const room = city.roomOf(SEED, null, a), door = room.points.find((p) => p.hidden);
  assert.equal(ui.view.stand(door.x, door.z) || ui.view.stand(...Object.values(city.arrival(room, door.to)).slice(0, 2)), true); ui.tick(2);
  assert.match(ui.prompt(), /E · Unmarked door/);
  assert.deepEqual(city.foundEntries(SEED, null, []), []);
  ui.key('e'); ui.tick(2); await new Promise((r) => setTimeout(r, 0));
  assert.equal(ui.view.where().space, 'passage'); assert.equal(ui.place(), 'Unmarked passage');
  assert.deepEqual(ui.calls.filter((c) => c[0] === 'cityFound'), [['cityFound', a.id]]);
  assert.match(ui.said.join(' | '), /You found an unmarked passage/);
  // Back into the room and through the same door again: it is not recorded a second time.
  ui.use(passage, 'back');
  assert.deepEqual([ui.view.where().space, ui.view.where().inside], ['room', a.id]);
  assert.ok(Math.hypot(ui.view.where().x - door.x, ui.view.where().z - door.z) < 1, 'back by the unmarked door');
  ui.key('e'); ui.tick(2); await new Promise((r) => setTimeout(r, 0));
  assert.equal(ui.view.where().space, 'passage');
  assert.equal(ui.calls.filter((c) => c[0] === 'cityFound').length, 1);
  // Through the far door into the partner's room, by its own unmarked door.
  ui.use(passage, 'on');
  const there = ui.view.where(), roomB = city.roomOf(SEED, null, b), doorB = roomB.points.find((p) => p.hidden);
  assert.deepEqual([there.space, there.inside], ['room', b.id]);
  assert.ok(Math.hypot(there.x - doorB.x, there.z - doorB.z) < 1);
  // Fast travel lists what was found, by the names of the two buildings, and leads to the first one's street door.
  const entries = city.foundEntries(SEED, null, [a.id, 'g_0_0_99', 'central.city-hall']);
  assert.deepEqual(entries.map((e) => [e.kind, e.building.id]), [['passage', a.id]]);
  assert.match(entries[0].label, new RegExp('Unmarked passage · behind ' + a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ', leads to '));
  // The only thing the passage wrote is that it was found.
  for (const [name] of ui.calls) assert.ok(['cityPrefsGet', 'cityState', 'harnessState', 'serverRoom', 'modelFit', 'cityFound'].includes(name), name + ' was called');
});


test('the outer districts grow brutalist buildings and industrial blocks from the seed, with no end to them', () => {
  const find = (seed, from, want) => {
    const found = [];
    for (let cz = from; cz < from + 40 && found.length < 8; cz += 1) for (let cx = from; cx < from + 40; cx += 1) {
      const block = city.chunk(seed, cx, cz);
      if (!block.core && want(block)) found.push(block);
    }
    return found;
  };
  for (const from of [20, 2000, -3000]) {
    const brutal = find(SEED, from, (b) => b.buildings.some((x) => x.style === 'brutalist'));
    assert.ok(brutal.length, 'brutalist buildings near block ' + from);
    const works = find(SEED, from, (b) => b.zone === 'industry' && b.buildings.length);
    assert.ok(works.length, 'an industrial district near block ' + from);
    for (const b of works) assert.ok(b.buildings.every((x) => city.ZONES.industry.styles.includes(x.style)), b.cx + ',' + b.cz);
    for (const b of [...brutal, ...works]) assert.deepEqual(city.chunk(SEED, b.cx, b.cz), b);
    const other = [...brutal, ...works].map((b) => city.chunk('another-seed', b.cx, b.cz));
    assert.notDeepEqual(other, [...brutal, ...works], 'another seed grows another city');
  }
});

test('a performance profile that draws the city as a flat map puts a walker who is indoors on the street', async () => {
  const extra = {}, ui = open3d(extra), tower = city.buildingById(SEED, null, 'central.user-settings');
  await ui.view.open();
  ui.view.enter(tower); ui.tick(2);
  assert.equal(ui.view.where().inside, tower.id);
  extra.prefs = { preset: city.FLAT ?? 'flat' };
  await ui.view.reloadPrefs();
  const at = ui.view.where();
  assert.deepEqual([at.preset, at.inside, at.space], ['flat', null, null]);
  assert.ok(Math.hypot(at.x - tower.door[0], at.z - tower.door[1]) < 12, `${at.x},${at.z} is not by the door`);
});
