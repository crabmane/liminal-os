// M3 of the Infinite City: the modular kit, its exported files, street furniture, the far-away
// version of a block, and generated rooms. The real window is rehearsed by scripts/accept-city.js
// and the exported files are opened in Blender by tools/blender/validate_kit.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { buildBlock, buildRoom, PRESETS } from '../src/ui/city/scene.mjs';
import { createWorld } from '../src/ui/city/world.mjs';
import { STRIDE } from '../src/ui/city/gl.mjs';
import { cityView } from '../src/ui/city/view.mjs';

const require = createRequire(import.meta.url);
const assets = require('../scripts/city-assets.js');
const SEED = city.DEFAULT_SEED;
const named = city.directory(SEED);
const count = (meshes) => meshes.reduce((n, m) => n + m.length / STRIDE, 0);

test('the four unit solids are closed and wound outwards', () => {
  assert.deepEqual(Object.keys(city.UNIT_MESHES), city.MESH_IDS);
  for (const [name, v] of Object.entries(city.UNIT_MESHES)) {
    assert.equal(v.length % 9, 0, name);
    const edges = new Map();
    let volume = 0;
    for (let i = 0; i < v.length; i += 9) {
      const p = [0, 3, 6].map((k) => [v[i + k], v[i + k + 1], v[i + k + 2]]);
      volume += (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6;
      for (let k = 0; k < 3; k++) { const a = p[k].join(','), b = p[(k + 1) % 3].join(','); edges.set(a + '>' + b, (edges.get(a + '>' + b) ?? 0) + 1); }
      for (const q of p) assert.ok(Math.abs(q[0]) <= 0.5 && Math.abs(q[2]) <= 0.5 && q[1] >= 0 && q[1] <= 1, name + ' stays in the unit box');
    }
    assert.ok(volume > 0.2, name + ' faces outwards');
    for (const [edge, n] of edges) { const [a, b] = edge.split('>'); assert.equal(n, 1, name); assert.equal(edges.get(b + '>' + a), 1, `${name}: every edge is shared by two faces that run opposite ways`); }
  }
});

test('the kit: stable names, known colours, and every part fits the box it declares', () => {
  const ids = city.KIT.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length >= 48);
  for (const category of city.CATEGORIES) assert.ok(city.KIT.some((p) => p.category === category), category + ' has parts');
  // The brief's list: buildings and roads come from the generator, the rest are kit parts.
  for (const id of ['streetlight', 'train_carriage', 'car', 'bus', 'subway_entrance', 'platform', 'elevator_cab', 'stairs', 'desk', 'office_chair', 'terminal', 'server_rack', 'tree_medium', 'hedge', 'agent', 'crosswalk', 'bench', 'vending_machine']) assert.ok(city.part(id), id);
  for (const p of city.KIT) {
    assert.match(p.id, /^[a-z][a-z0-9_]{1,31}$/);
    assert.ok(city.CATEGORIES.includes(p.category));
    for (const s of p.solids) {
      assert.ok(city.MESH_IDS.includes(s[0]), p.id);
      assert.ok(s[7][0] === '$' ? city.SLOTS.includes(s[7]) : Object.hasOwn(city.PALETTE, s[7]), `${p.id}: colour ${s[7]}`);
      assert.ok(s[8] === undefined || ['glow', 'water'].includes(s[8]));
      assert.ok(s[4] > 0 && s[5] > 0 && s[6] > 0, p.id);
    }
    const r = city.readGlb(city.partToGlb(p.id));
    for (let i = 0; i < 3; i++) {
      const size = r.max[i] - r.min[i];
      assert.ok(size <= p.size[i] + 1e-4, `${p.id}: ${size} over the declared ${p.size[i]}`);
      assert.ok(size >= p.size[i] * 0.85 - 1e-4, `${p.id}: ${size} well under the declared ${p.size[i]}`);
    }
    assert.ok(Math.abs(r.min[1]) < 1e-6, p.id + ' stands on its base');
    for (const i of [0, 2]) assert.ok(Math.max(Math.abs(r.min[i]), Math.abs(r.max[i])) <= p.size[i] / 2 + 0.05, p.id + ' is centred on its origin');
    for (const [x, y, z, sx, sy, sz] of p.collision) assert.ok(Math.abs(x) + sx / 2 <= p.size[0] / 2 + 0.05 && y >= 0 && y + sy <= p.size[1] + 0.01 && Math.abs(z) + sz / 2 <= p.size[2] / 2 + 0.05, p.id + ': collision inside the part');
    assert.deepEqual(r.collision, p.collision.length ? [p.id + '-colonly'] : []);
    assert.equal(r.nodes[0], p.id);
  }
});

test('placing a part: quarter turns, slot colours, and what stops a walker', () => {
  const front = city.place('vending_machine', 10, 0, 20, 0).find((s) => s[8] === 'glow');
  assert.ok(front[3] > 20, 'a part faces south at quarter 0');
  assert.ok(city.place('vending_machine', 10, 0, 20, 1).find((s) => s[8] === 'glow')[1] < 10, 'west at 1');
  assert.ok(city.place('vending_machine', 10, 0, 20, 2).find((s) => s[8] === 'glow')[3] < 20, 'north at 2');
  assert.ok(city.place('vending_machine', 10, 0, 20, 3).find((s) => s[8] === 'glow')[1] > 10, 'east at 3');
  const body = (q) => city.place('bench', 0, 0, 0, q)[0];
  assert.deepEqual([body(0)[4], body(0)[6]], [2.4, 0.7]);
  assert.deepEqual([body(1)[4], body(1)[6]], [0.7, 2.4], 'a quarter turn swaps width and depth');
  assert.equal(city.place('car', 0, 0, 0, 0, { $wall: '#112233' })[0][7], '#112233');
  assert.equal(city.place('car', 0, 0, 0, 0)[0][7], city.SLOT_DEFAULTS.$wall);
  assert.equal(city.place('bench', 0, 0, 0, 0, {}, city.PALETTE)[0][7], city.PALETTE.trunk);
  assert.throws(() => city.place('nothing', 0, 0, 0), /Unknown kit part/);
  assert.equal(city.hits('fountain', 0, 0, 0, 4, 0, 0.45), true, 'a round part stops a walker inside its radius');
  assert.equal(city.hits('fountain', 0, 0, 0, 5.2, 0, 0.45), false);
  assert.equal(city.hits('bench', 0, 0, 0, 1.3, 0, 0.3), true);
  assert.equal(city.hits('bench', 0, 0, 1, 1.3, 0, 0.3), false, 'turned, the bench is narrow that way');
  assert.equal(city.hits('bench', 0, 0, 1, 0, 1.3, 0.3), true);
  assert.equal(city.hits('crosswalk', 0, 0, 0, 0, 0, 0.45), false, 'a crossing stops nobody');
});

test('the exported files: one GLB per part, a manifest with their hashes, and nothing out of date', () => {
  assert.deepEqual(assets.stale(), [], 'run node scripts/city-assets.js');
  const made = assets.build(), manifest = JSON.parse(made.get(assets.MANIFEST).toString('utf8'));
  assert.equal(manifest.parts.length, city.KIT.length);
  assert.equal(manifest.license, 'MIT');
  assert.deepEqual(Buffer.from(city.partToGlb('car')), Buffer.from(city.partToGlb('car')), 'the same bytes every time');
  const car = city.readGlb(city.partToGlb('car', { slots: { $wall: '#ff0000' } }));
  assert.equal(car.triangles, city.part('car').solids.reduce((n, s) => n + city.UNIT_MESHES[s[0]].length / 9, 0));
  assert.ok(car.colors[0] > 0.99 && car.colors[1] < 0.01, 'a slot colour reaches the file');
  assert.equal(car.extras.liminalCityKit, 1);
});

test('the GLB reader takes only what it understands and says why it refuses the rest', () => {
  const good = city.partToGlb('desk');
  const edit = (change) => {
    const dv = new DataView(good.buffer, good.byteOffset, good.byteLength), n = dv.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(good.subarray(20, 20 + n)));
    change(gltf);
    let text = JSON.stringify(gltf); while (text.length % 4) text += ' ';
    const head = new TextEncoder().encode(text), rest = good.subarray(20 + n), out = new Uint8Array(20 + head.length + rest.length), o = new DataView(out.buffer);
    out.set(good.subarray(0, 12)); o.setUint32(8, out.length, true); o.setUint32(12, head.length, true); o.setUint32(16, 0x4e4f534a, true); out.set(head, 20); out.set(rest, 20 + head.length);
    return out;
  };
  assert.throws(() => city.readGlb(new Uint8Array(10)), /cannot be used/);
  assert.throws(() => city.readGlb(good.subarray(0, good.length - 8)), /stated length/);
  const notGlb = good.slice(); notGlb[0] = 0x58;
  assert.throws(() => city.readGlb(notGlb), /not binary glTF/);
  assert.throws(() => city.readGlb(good, { ...city.GLB_LIMITS, bytes: 100 }), /at most/);
  assert.throws(() => city.readGlb(good, { ...city.GLB_LIMITS, triangles: 10 }), /too large|more than 10 triangles/);
  assert.throws(() => city.readGlb(edit((g) => { g.buffers[0].uri = 'https://example.invalid/mesh.bin'; })), /outside the file/);
  assert.throws(() => city.readGlb(edit((g) => { g.images = [{ uri: 'file:///etc/passwd' }]; })), /outside the file/);
  assert.throws(() => city.readGlb(edit((g) => { g.extensionsRequired = ['KHR_draco_mesh_compression']; })), /needs an extension/);
  assert.throws(() => city.readGlb(edit((g) => { g.accessors[0].sparse = { count: 1 }; })), /does not read/);
  assert.throws(() => city.readGlb(edit((g) => { g.accessors[0].count = 9000; })), /past the end/);
  assert.throws(() => city.readGlb(edit((g) => { g.bufferViews[0].byteOffset = 4000000; })), /past the end/);
  assert.throws(() => city.readGlb(edit((g) => { g.meshes[0].primitives[0].mode = 1; })), /only triangle meshes/);
  assert.throws(() => city.readGlb(edit((g) => { g.nodes[0].children = [0]; })), /node tree is damaged/);
  assert.throws(() => city.readGlb(edit((g) => { g.nodes[0].scale = [1e9, 1, 1]; })), /sensible size/);
  assert.throws(() => city.readGlb(edit((g) => { g.nodes[0].matrix = [1, 2, 3]; })), /bad matrix/);
  assert.throws(() => city.readGlb(edit((g) => { g.asset.version = '1.0'; })), /not glTF 2.0/);
  assert.throws(() => city.readGlb(edit((g) => { g.scenes[0].nodes = []; })), /no triangles/);
  // A moved, turned node is applied; a collision node is listed, not drawn.
  const moved = city.readGlb(edit((g) => { g.nodes[0].translation = [10, 0, 0]; }));
  assert.ok(moved.min[0] > 9 && moved.max[0] < 11);
});

test('street furniture names kit parts, is the same for a block every time, and never blocks a door', () => {
  let stops = 0, benches = 0;
  for (let cx = -6; cx <= 7; cx++) for (let cz = -5; cz <= 4; cz++) {
    const block = city.chunk(SEED, cx, cz);
    assert.deepEqual(city.chunk(SEED, cx, cz).props, block.props);
    for (const p of block.props) { assert.ok(city.part(p.part), p.part); assert.ok([0, 1, 2, 3].includes(p.rot)); assert.ok(Number.isInteger(p.x) && Number.isInteger(p.z)); }
    assert.equal(block.props.filter((p) => p.part === 'crosswalk').length, 2);
    assert.equal(block.props.filter((p) => p.part === 'streetlight').length, 6);
    stops += block.props.filter((p) => p.part === 'bus_stop').length; benches += block.props.filter((p) => p.part === 'trash_bin').length;
    for (const b of block.buildings) {
      for (const p of block.props) {
        assert.equal(city.hits(p.part, p.x, p.z, p.rot, b.door[0], b.door[1], 0.45), false, `${p.part} blocks the door of ${b.id}`);
        const k = city.part(p.part);
        if (k.round || k.collision.length) assert.equal(p.x > b.x && p.x < b.x + b.w && p.z > b.z && p.z < b.z + b.d, false, `${p.part} stands inside ${b.id}`);
      }
    }
  }
  assert.ok(stops > 10 && benches > 10, 'some blocks have a bus stop, some a bench and a bin');
  const plaza = city.chunk(SEED, 0, 0);
  assert.equal(plaza.props.filter((p) => p.part === 'planter').length, 4);
  for (const p of plaza.props) if (p.part.startsWith('tree_')) assert.ok(Math.abs(p.x - 36) >= 4 && Math.abs(p.z - 36) >= 4, 'the plaza walks stay clear');
  assert.equal(plaza.props.some((p) => city.hits(p.part, p.x, p.z, p.rot, city.SPAWN.x, city.SPAWN.z, 0.45)), false, 'nothing stands on the arrival point');
});

test('a block far from the camera is drawn simpler, and the lightest preset keeps only streetlights', () => {
  const block = city.chunk(SEED, 0, -1), full = buildBlock(block, { preset: PRESETS.ps2, lod: 0 }), far = buildBlock(block, { preset: PRESETS.ps2, lod: 1 }), lite = buildBlock(block, { preset: PRESETS.lite, lod: 0 });
  assert.ok(count(far) < count(full), 'fewer solids far away');
  assert.equal(count(far), count(lite));
  for (const m of [...full, ...far]) for (const v of m) assert.ok(Number.isFinite(v));
  const world = createWorld();
  world.set({ seed: SEED, edits: city.emptyEdits(), preset: PRESETS.ps2 });
  const near = world.around(32, 32, 0).meshes.reduce((n, m) => n + m.count, 0), wide = world.around(32, 32, 2).meshes.reduce((n, m) => n + m.count, 0);
  assert.ok(wide > near && wide < near * 25, 'the outer ring costs less than 25 full blocks');
  assert.equal(world.around(32, 32, 2).changed, false);
  world.touch();
  assert.equal(world.around(32, 32, 2).changed, true, 'after a room was shown the blocks are uploaded again');
  const lamp = world.block(0, 0).props.find((p) => p.part === 'streetlight');
  assert.ok(world.solid(lamp.x, lamp.z, 0.45), 'a streetlight stops the walker');
  const crossing = world.block(0, 0).props.find((p) => p.part === 'crosswalk');
  assert.equal(world.solid(crossing.x, crossing.z, 0.45), null);
});

test('every building has the same room every time, and every point in it can be reached on foot', () => {
  const extra = [];
  for (let cx = -8; cx <= 8; cx += 2) for (let cz = -7; cz <= 7; cz += 3) extra.push(...city.chunk(SEED, cx, cz).buildings);
  const seen = new Set();
  for (const b of [...named, ...extra]) {
    const room = city.interior(b);
    if (!room) { assert.equal(b.style, 'kiosk', b.id + ': only a street kiosk has no inside'); continue; }
    seen.add(room.kind);
    assert.deepEqual(city.interior(b), room, b.id);
    assert.ok(room.w >= 10 && room.w <= 24 && room.d >= 10 && room.d <= 20 && room.h === city.FLOOR);
    assert.equal(room.kind === 'empty', !city.opensOf(b), b.id + ': a building that opens nothing is an empty unit');
    // The way out, the terminal where the building opens something, and in an arcade the one cabinet that is played (M16).
    assert.deepEqual(room.points.map((p) => p.kind), [...(city.opensOf(b) ? ['exit', 'app'] : ['exit']), ...(room.kind === 'arcade' ? ['game'] : [])]);
    for (const p of room.parts) {
      const k = city.part(p.part), w = p.rot % 2 ? k.size[2] : k.size[0], d = p.rot % 2 ? k.size[0] : k.size[2];
      assert.ok(k, p.part);
      assert.ok(p.x - w / 2 >= -0.06 && p.x + w / 2 <= room.w + 0.06 && p.z - d / 2 >= -0.06 && p.z + d / 2 <= room.d + 0.06, `${b.id}: ${p.part} inside the walls`);
      assert.ok(p.y + k.size[1] <= room.h, `${b.id}: ${p.part} under the ceiling`);
    }
    assert.equal(city.roomSolid(room, room.spawn.x, room.spawn.z), false, b.id);
    const step = 0.25, key = (x, z) => Math.round(x / step) + ',' + Math.round(z / step), done = new Set([key(room.spawn.x, room.spawn.z)]), queue = [[room.spawn.x, room.spawn.z]], got = new Set();
    while (queue.length) {
      const [x, z] = queue.shift();
      for (const p of room.points) if (Math.hypot(p.x - x, p.z - z) <= 1.2) got.add(p.id);
      for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const k = key(x + dx, z + dz); if (!done.has(k) && !city.roomSolid(room, x + dx, z + dz)) { done.add(k); queue.push([x + dx, z + dz]); } }
    }
    assert.deepEqual([...got].sort(), room.points.map((p) => p.id).sort(), b.id + ': every point is reachable');
    for (const m of buildRoom(room)) for (const v of m) assert.ok(Number.isFinite(v));
  }
  for (const kind of city.ROOM_KINDS) assert.ok(seen.has(kind), 'a ' + kind + ' exists in the city');
  assert.equal(city.interior(named.find((b) => b.id === 'technology.data-center')).kind, 'server_hall', 'the data center is a server hall inside');
  assert.equal(city.interior(named.find((b) => b.id === 'central.search-terminal')), null);
  assert.equal(city.roomPoint(city.interior(named[0]), 0.5, 0.5), null);
  assert.equal(city.roomSolid(city.interior(named[0]), -1, 5), true, 'the walls hold');
});

test('a key map saved before “go inside” existed keeps its keys and gains the new one', () => {
  const old = { ...city.DEFAULT_KEYS, travel: ['g'] }; delete old.enter;
  const now = city.normalizePrefs({ keys: old });
  assert.deepEqual(now.keys.travel, ['g']);
  assert.deepEqual(now.keys.enter, ['r']);
  const taken = { ...city.DEFAULT_KEYS, travel: ['r'] }; delete taken.enter;
  assert.deepEqual(city.normalizePrefs({ keys: taken }).keys, city.DEFAULT_KEYS, 'with its usual key taken the map cannot be completed, so the defaults stand');
  assert.equal(city.actionFor(city.DEFAULT_KEYS, 'r'), 'enter');
});

test('a slow device walks as fast as a quick one, and walls still hold at four frames a second', async () => {
  const walk = async (every) => {
    const ui = open3d();
    await ui.view.open();
    ui.view.frame(0);
    ui.key('d'); for (let t = every; t <= 2000; t += every) ui.view.frame(t); ui.key('d', 'keyup');
    return ui.view.where().x - city.SPAWN.x;
  };
  const quick = await walk(20), slow = await walk(200), crawl = await walk(250);
  assert.ok(Math.abs(quick - 9) < 0.2, 'two seconds at walking speed is nine metres: ' + quick);
  assert.ok(Math.abs(slow - quick) < 0.2 && Math.abs(crawl - quick) < 0.2, `the same distance at 50, 5 and 4 frames a second: ${quick}, ${slow}, ${crawl}`);
  // Into the fountain at four frames a second: stopped at its rim, never through it.
  const ui = open3d();
  await ui.view.open();
  ui.view.frame(0);
  ui.key('w'); for (let t = 250; t <= 6000; t += 250) ui.view.frame(t); ui.key('w', 'keyup');
  const at = ui.view.where();
  assert.ok(at.z > 36 + 4.6 + 0.44 && at.z < 42, 'stopped at the rim: ' + at.z);
});

// The view with a stand-in renderer, so the 3D paths run without a graphics card.
function open3d() {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], opened = [], uploads = [];
  const state = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, layerIndex) => { if (layerIndex === 0) uploads.push(n); }, draw: () => true });
  const view = cityView({ layer, renderer, call: async (name) => (name.startsWith('cityPrefs') ? city.normalizePrefs() : state), say: (m) => said.push(m),
    hasPanel: (id) => id !== 'treasury', open: (id, arg) => opened.push([id, arg]), finder: () => {}, room: () => {} });
  const key = (k, type = 'keydown') => { const e = new document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  return { layer, view, said, opened, uploads, key };
}

test('going inside: the room replaces the street, the terminal opens the real panel, the way out returns to the door', async () => {
  const ui = open3d(), tower = named.find((b) => b.id === 'central.admin-tower');
  await ui.view.open();
  assert.equal(ui.view.where().webgl, true);
  ui.view.goTo(tower); ui.view.frame(0); ui.view.frame(200);
  assert.equal(ui.layer.dataset.near, tower.id);
  const street = ui.view.where();
  ui.key('r'); ui.view.frame(400);
  assert.equal(ui.view.where().inside, tower.id);
  assert.equal(ui.view.where().room, 'lobby');
  assert.equal(ui.layer.dataset.inside, tower.id);
  assert.match(ui.said.at(-1), /Inside Central Administration Tower: Lobby/);
  assert.match(ui.layer.querySelector('.city-place').textContent, /Lobby/);
  assert.equal(ui.layer.querySelector('.city-minimap').hidden, true);
  assert.match(ui.layer.querySelector('.city-use').textContent, /Back to the street/);
  // The room as the city has it: the building's own room plus its doors to the roof and the service level.
  const room = city.roomOf(city.DEFAULT_SEED, null, tower);
  assert.equal(ui.uploads.slice(-4).reduce((n, v) => n + v, 0), count(buildRoom(room)), 'the room is what is drawn');
  // The camera stays in first person and the map waits outside.
  ui.key('v'); assert.match(ui.said.at(-1), /first person/); assert.equal(ui.view.where().mode, 'first');
  ui.key('m'); assert.match(ui.said.at(-1), /map is outside/);
  // Walk north to the terminal; the walls and the desk hold.
  ui.key('w'); for (let t = 600; t <= 6000; t += 50) ui.view.frame(t); ui.key('w', 'keyup');
  const at = ui.view.where();
  assert.ok(at.z < 6.4 && at.z > 2.7 && Math.abs(at.x - room.w / 2) < 0.01, 'stopped by the desk, in front of the terminal');
  assert.equal(ui.layer.dataset.near, 'app');
  assert.match(ui.layer.querySelector('.city-use').textContent, /Open Command Mode/);
  ui.key('e');
  assert.deepEqual(ui.opened.at(-1), ['command', null]);
  // R, or the way out, puts the walker back at the door, facing the street.
  ui.key('r'); ui.view.frame(6200);
  assert.equal(ui.view.where().inside, null);
  assert.ok(Math.hypot(ui.view.where().x - street.x, ui.view.where().z - street.z) < 0.01);
  assert.equal(ui.layer.dataset.inside, undefined);
  assert.match(ui.said.at(-1), /Back on the street by Central Administration Tower/);
  assert.ok(ui.uploads.at(-1) >= 0 && ui.uploads.length >= 12, 'the street is uploaded again');
});

test('going inside: a kiosk has no inside, an empty unit has only the way out, and travelling leaves the room', async () => {
  const ui = open3d(), kiosk = named.find((b) => b.id === 'central.search-terminal'), treasury = named.find((b) => b.id === 'enterprise.treasury');
  await ui.view.open();
  assert.equal(ui.view.enter(kiosk), false);
  assert.match(ui.said.at(-1), /street terminal/);
  const vacant = city.chunk(SEED, 5, 1).buildings.find((b) => !city.opensOf(b));
  assert.equal(ui.view.enter(vacant), true);
  assert.equal(ui.view.where().room, 'empty');
  ui.view.frame(0); ui.view.frame(200);
  ui.key('e'); ui.view.frame(400);
  assert.equal(ui.view.where().inside, null, 'the only point is the way out');
  // A building whose screen is not built yet: the terminal says so and opens nothing.
  ui.view.enter(treasury);
  ui.key('w'); for (let t = 600; t <= 6000; t += 50) ui.view.frame(t); ui.key('w', 'keyup');
  assert.equal(ui.layer.dataset.near, 'app');
  assert.match(ui.layer.querySelector('.city-use').textContent, /Not built yet/);
  assert.equal(ui.layer.querySelector('.city-use').disabled, true);
  const before = ui.opened.length; ui.key('e');
  assert.equal(ui.opened.length, before);
  ui.view.goTo(named.find((b) => b.id === 'transit.relay-tower'));
  assert.equal(ui.view.where().inside, null);
  ui.view.enter(treasury); ui.view.close();
  assert.equal(ui.view.where().inside, null, 'closing the city leaves the room');
});
