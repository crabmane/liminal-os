// M6 of the Infinite City: building and arranging. Moving buildings, placing agents, naming
// districts, parks and plazas, pedestrian streets, street parts, themes, templates and example
// layouts: all through the checked city document, with undo, and with no tool locked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { buildBlock, themedEnv, envAt, PRESETS } from '../src/ui/city/scene.mjs';
import { KIND, STRIDE, MESH } from '../src/ui/city/gl.mjs';
import { cityBuild } from '../src/ui/city/build.mjs';
import { cityView } from '../src/ui/city/view.mjs';

const require = createRequire(import.meta.url);
const { CityStore } = require('../src/core/city-store.js');
const { DatabaseSync } = require('node:sqlite');
const { removeLater } = require('./tempdir.js');
const SEED = city.DEFAULT_SEED;
function open(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-citybuild-')); removeLater(dir);
  const db = new DatabaseSync(path.join(dir, 'housing.db'));
  t.after(() => db.close());
  return new CityStore({ db });
}
// A block of the outer city with generated buildings, and a free spot on a park block.
const OUTER = (() => { for (let cx = 8; cx < 14; cx++) for (let cz = -4; cz < 5; cz++) { const b = city.chunk(SEED, cx, cz); if (b.buildings.length >= 3) return b; } return null; })();
const PARK = { cx: 3, cz: -4 };
const lot = (cx, cz, x = 20, z = 20) => ({ name: 'Test Hall', type: 'vacant', style: 'hall', floors: 3, x: cx * 64 + x, z: cz * 64 + z, w: 12, d: 10 });

test('a city saved before these tools reads as one that uses none of them, and every new field is checked', () => {
  assert.deepEqual(city.validEdits({ buildings: [], overrides: {}, removed: [] }), city.emptyEdits());
  assert.deepEqual(Object.keys(city.emptyEdits()), ['buildings', 'overrides', 'removed', 'posts', 'homes', 'wear', 'districts', 'blocks', 'props', 'models', 'rooms', 'theme']);
  const base = city.emptyEdits(), bad = (change, why) => assert.throws(() => city.validEdits({ ...base, ...change }), why);
  bad({ theme: 'neon' }, /Unknown city theme/);
  bad({ models: [{ id: 'q_00000001', asset: '../../etc/passwd', x: 1, z: 1 }] }, /not an imported model/);
  bad({ models: [{ id: 'q_00000001', asset: 'm_0123456789ab', x: 1, z: 1, scale: 5000 }] }, /10 to 400 percent/);
  bad({ blocks: { 'north': { pattern: 'park' } } }, /not a block/);
  bad({ blocks: { '1,1': { pattern: 'lake' } } }, /park or a plaza/);
  bad({ blocks: { '1,1': {} } }, /must change something/);
  bad({ districts: { central: { name: 'Mine' } } }, /past the first twelve/);
  bad({ districts: { outer_4_1: { name: 'Bad\u202ename' } } }, /./);
  bad({ districts: { outer_4_1: { name: 'Port', color: 'red' } } }, /colour/);
  bad({ posts: { 'a b': 'central.city-hall' } }, /not an agent/);
  bad({ posts: { a1: '../etc' } }, /./);
  bad({ props: [{ id: 'k_00000001', part: 'desk', x: 1, z: 1, rot: 0 }] }, /placed in the street/);
  bad({ props: [{ id: 'k_00000001', part: 'bench', x: 1, z: 1, rot: 0 }, { id: 'k_00000001', part: 'bench', x: 5, z: 1, rot: 0 }] }, /share an id/);
  bad({ props: [{ id: 'nope', part: 'bench', x: 1, z: 1 }] }, /needs an id/);
  bad({ overrides: { 'central.city-hall': { room: 'dungeon' } } }, /kind of room/);
  bad({ scripts: [] }, /./);
  assert.deepEqual(city.THEME_IDS, ['standard', 'noir', 'aero', 'mall', 'dusk']);
});

test('a placed building can be moved and turned; generated and named ones stay where the seed put them', (t) => {
  const store = open(t);
  const placed = store.place(lot(PARK.cx, PARK.cz)), id = placed.edits.buildings[0].id;
  let s = store.move(id, { x: PARK.cx * 64 + 30, z: PARK.cz * 64 + 24 });
  assert.deepEqual([s.edits.buildings[0].x, s.edits.buildings[0].z, s.edits.buildings[0].rot], [PARK.cx * 64 + 30, PARK.cz * 64 + 24, 0]);
  s = store.move(id, { rot: 3 });
  assert.deepEqual([s.edits.buildings[0].x, s.edits.buildings[0].rot], [PARK.cx * 64 + 30, 3]);
  assert.throws(() => store.move(id, { x: PARK.cx * 64 + 2 }), /clear of the roads/);
  assert.throws(() => store.move(id, { x: PARK.cx * 64 + 56 }), /clear of the roads/);
  const second = store.place(lot(PARK.cx, PARK.cz, 12, 44)).edits.buildings[1].id;
  assert.throws(() => store.move(second, { x: PARK.cx * 64 + 30, z: PARK.cz * 64 + 24 }), /already stands there/);
  assert.throws(() => store.move('central.city-hall', { x: 0, z: 0 }), /Only a building you placed can be moved/);
  assert.throws(() => store.move('g_999_999_99', { x: 0, z: 0 }), /No such building/);
  assert.throws(() => store.move(city.chunk(SEED, 5, 1).buildings[0].id, { x: 0, z: 0 }), /Only a building you placed can be moved/);
  assert.throws(() => store.move(id, null), /Say where/);
  assert.equal(store.undo().edits.buildings.length, 1, 'undo takes the second building away again');
  assert.equal(store.log(3).some((l) => l.op === 'move'), true);
});

test('agents can be given a workplace, and the choice is only a place', (t) => {
  const store = open(t);
  let s = store.assign('a1', 'central.city-hall');
  assert.deepEqual(s.edits.posts, { a1: 'central.city-hall' });
  assert.throws(() => store.assign('a1', 'central.search-terminal'), /no inside to work in/);
  assert.throws(() => store.assign('a1', 'g_5_1_0'), /named building or one you placed or changed/);
  assert.throws(() => store.assign('../x', 'central.city-hall'), /not an agent/);
  const roster = [{ id: 'a1', name: 'Mara', profession: 'Engineer', state: 'working' }, { id: 'a2', name: 'Bo', profession: 'Engineer', state: 'working' }];
  const named = city.directory(SEED, s.edits), people = city.peopleOf({ agents: roster, tasks: [] }, named, s.edits.posts);
  assert.deepEqual(people.map((p) => p.workId), ['central.city-hall', 'technology.dev-studio']);
  assert.equal(people[0].place.buildingId, 'central.city-hall');
  assert.equal(city.staffing(roster, named, s.edits.posts).get('a1').placed, true);
  assert.equal(city.staffing(roster, named, { a1: 'no.such-place' }).get('a1').workId, 'technology.dev-studio', 'a place that is gone falls back to the profession');
  s = store.assign('a1', null);
  assert.deepEqual(s.edits.posts, {});
  assert.deepEqual(Object.keys(JSON.parse(store.export()).edits), ['buildings', 'overrides', 'removed'], 'what was never used is left out of the file');
});

test('outer districts can be named, blocks laid out as parks and plazas, and streets closed to traffic', (t) => {
  const store = open(t), { cx, cz } = OUTER, key = cx + ',' + cz, id = city.districtAt(cx, cz).id;
  assert.match(id, /^outer_/);
  let s = store.nameDistrict(id, { name: 'Harbour', color: '#7fb8d9' });
  assert.deepEqual(s.edits.districts, { [id]: { name: 'Harbour', color: '#7fb8d9' } });
  assert.throws(() => store.nameDistrict('central', { name: 'Mine' }), /past the first twelve/);
  assert.deepEqual(store.nameDistrict(id, null).edits.districts, {});
  // A park: the generated buildings give way, the streetlights and crossings stay, and it is the same park every time.
  s = store.landscape(cx, cz, { pattern: 'park' });
  const park = city.applyEdits(city.chunk(SEED, cx, cz), s.edits);
  assert.deepEqual([park.pattern, park.buildings.length, park.landscaped], ['park', 0, true]);
  assert.equal(park.props.filter((p) => p.part === 'streetlight').length, 6);
  assert.equal(park.props.filter((p) => p.part === 'crosswalk').length, 2);
  assert.ok(park.props.filter((p) => p.part.startsWith('tree_')).length >= 6);
  assert.deepEqual(city.applyEdits(city.chunk(SEED, cx, cz), s.edits), park);
  s = store.landscape(cx, cz, { street: 'walk' });
  assert.deepEqual(s.edits.blocks[key], { pattern: 'park', street: 'walk' });
  const walk = city.applyEdits(city.chunk(SEED, cx, cz), s.edits);
  assert.equal(walk.street, 'walk');
  assert.equal(walk.props.some((p) => p.part === 'crosswalk'), false);
  const drawn = buildBlock(walk, { preset: PRESETS.ps2 })[MESH.box];
  let roads = 0; for (let i = 0; i < drawn.length; i += STRIDE) if (drawn[i + 10] === KIND.road) roads++;
  assert.equal(roads, 0, 'a street for people is drawn as paving, not as a road');
  // Giving the block back to the seed brings every generated building back.
  s = store.landscape(cx, cz, null);
  assert.deepEqual(city.applyEdits(city.chunk(SEED, cx, cz), s.edits).buildings, OUTER.buildings);
  // A block with a named building keeps its plan, and so does one the owner built on.
  assert.throws(() => store.landscape(0, -1, { pattern: 'park' }), /named building keeps its plan/);
  store.place(lot(PARK.cx, PARK.cz));
  assert.throws(() => store.landscape(PARK.cx, PARK.cz, { pattern: 'plaza' }), /Move or remove the buildings you placed/);
  assert.throws(() => store.landscape(1.5, 0, { pattern: 'park' }), /not a block/);
});

test('street parts can be stood anywhere but inside a building; a placed building clears the trees under it', (t) => {
  const store = open(t), b = OUTER.buildings[0];
  assert.throws(() => store.addProp({ part: 'bench', x: b.x + 2, z: b.z + 2 }), /A building stands there/);
  assert.throws(() => store.addProp({ part: 'server_rack', x: 5, z: 5 }), /placed in the street/);
  let s = store.addProp({ part: 'van', x: PARK.cx * 64 + 30, z: PARK.cz * 64 + 30, rot: 1 });
  const prop = s.edits.props[0];
  assert.match(prop.id, /^k_[a-f0-9]{8}$/);
  const block = city.applyEdits(city.chunk(SEED, PARK.cx, PARK.cz), s.edits);
  assert.deepEqual(block.props.filter((p) => p.owner), [{ ...prop, owner: true }]);
  assert.throws(() => store.removeProp('k_ffffffff'), /No such placed part/);
  // A building placed in the park clears the generated trees under it and a metre around.
  const tree = city.chunk(SEED, PARK.cx, PARK.cz).props.find((p) => p.part.startsWith('tree_') && p.x - PARK.cx * 64 > 16 && p.x - PARK.cx * 64 < 50 && p.z - PARK.cz * 64 > 16 && p.z - PARK.cz * 64 < 50);
  s = store.place({ ...lot(PARK.cx, PARK.cz), x: tree.x - 6, z: tree.z - 5 });
  const built = city.applyEdits(city.chunk(SEED, PARK.cx, PARK.cz), s.edits), mine = built.buildings.find((x) => x.origin === 'user');
  assert.equal(built.props.some((p) => !p.owner && p.x > mine.x - 1 && p.x < mine.x + mine.w + 1 && p.z > mine.z - 1 && p.z < mine.z + mine.d + 1), false);
  assert.equal(built.props.some((p) => p.x === tree.x && p.z === tree.z), false);
  assert.equal(store.removeProp(prop.id).edits.props.length, 0);
});

test('a room can be chosen for a building, and a theme for the whole city', (t) => {
  const store = open(t);
  let s = store.alter('central.city-hall', { room: 'library' });
  const hall = city.directory(SEED, s.edits).find((b) => b.id === 'central.city-hall');
  assert.equal(city.interior(hall).kind, 'library');
  assert.equal(city.interior({ ...hall, room: 'nonsense' }).kind, 'hall', 'an unknown room falls back to what the building suggests');
  assert.equal(city.interior({ ...hall, style: 'kiosk', room: 'office' }), null, 'a kiosk still has no inside');
  assert.throws(() => store.alter('central.city-hall', { room: 'dungeon' }), /kind of room/);
  s = store.setTheme('noir');
  assert.equal(s.edits.theme, 'noir');
  assert.throws(() => store.setTheme('neon'), /Unknown city theme/);
  // The theme tints walls, lamps and the air; the block's shape does not change.
  const block = city.chunk(SEED, 0, -1), plain = buildBlock(block, { preset: PRESETS.ps2 }), noir = buildBlock(block, { preset: PRESETS.ps2, theme: city.THEMES.noir });
  assert.deepEqual(noir.map((m) => m.length), plain.map((m) => m.length));
  assert.notDeepEqual(Array.from(noir[MESH.box]), Array.from(plain[MESH.box]));
  for (let i = 0; i < plain[MESH.box].length; i += STRIDE) for (const k of [0, 1, 2, 3, 4, 5]) assert.equal(noir[MESH.box][i + k], plain[MESH.box][i + k]);
  const noon = envAt(12), air = themedEnv(noon, city.THEMES.noir);
  assert.notDeepEqual(air.fog, noon.fog);
  assert.deepEqual(air.sun, noon.sun);
  assert.equal(themedEnv(noon, city.THEMES.standard), noon);
  assert.ok(air.fog.every((v) => v >= 0 && v <= 1) && air.ambient.every((v) => v >= 0 && v <= 1));
});

test('templates and example layouts are valid, fit any seed, and load with undo', (t) => {
  for (const tpl of city.BUILDING_TEMPLATES) assert.doesNotThrow(() => city.validBuilding({ id: 'u_00000000-0000-4000-8000-000000000000', name: tpl.label, type: tpl.type, style: tpl.style, floors: tpl.floors, x: 20, z: 20, w: tpl.w, d: tpl.d }), tpl.id);
  assert.equal(city.templateOf('tower').floors, 16);
  assert.equal(city.templateOf('castle'), null);
  assert.equal(city.EXAMPLE_LAYOUTS.length, 3);
  for (const example of city.EXAMPLE_LAYOUTS) {
    const layout = city.validLayout(example.layout);
    assert.equal(city.exampleOf(example.id), example);
    for (const seed of [SEED, 'after-hours', 'Seed 42_x']) {
      for (const b of layout.edits.buildings) {
        const cx = Math.floor(b.x / 64), cz = Math.floor(b.z / 64), block = city.applyEdits(city.chunk(seed, cx, cz), layout.edits), lx = b.x - cx * 64, lz = b.z - cz * 64;
        assert.ok(lx >= 10 && lz >= 10 && lx + b.w <= 62 && lz + b.d <= 62, `${example.id}: ${b.name} stands inside its block`);
        assert.equal(block.buildings.some((o) => o.id !== b.id && b.x < o.x + o.w && o.x < b.x + b.w && b.z < o.z + o.d && o.z < b.z + b.d), false, `${example.id} on ${seed}: ${b.name} overlaps nothing`);
        const mine = block.buildings.find((o) => o.id === b.id);
        for (const p of block.props) {
          const k = city.part(p.part);
          if (k.round || k.collision.length) assert.equal(p.x > b.x && p.x < b.x + b.w && p.z > b.z && p.z < b.z + b.d, false, `${example.id} on ${seed}: ${p.part} inside ${b.name}`);
          assert.equal(city.hits(p.part, p.x, p.z, p.rot, mine.door[0], mine.door[1], 0.45), false, `${example.id} on ${seed}: ${p.part} blocks the door of ${b.name}`);
        }
        assert.ok(city.interior(mine), b.name + ' has a room');
      }
      for (const key of Object.keys(layout.edits.blocks)) { const [cx, cz] = key.split(',').map(Number); assert.equal(city.districtAt(cx, cz).core, null, 'examples build outside the twelve districts'); }
      for (const id of Object.keys(layout.edits.districts)) assert.ok([...layout.edits.buildings.map((b) => city.districtAt(Math.floor(b.x / 64), Math.floor(b.z / 64)).id), ...Object.keys(layout.edits.blocks).map((k) => city.districtAt(...k.split(',').map(Number)).id)].includes(id), 'a named district is one the example builds in');
    }
    const store = open(t);
    store.alter('central.city-hall', { name: 'My Hall' });
    const loaded = store.import(JSON.stringify(layout));
    assert.equal(loaded.edits.theme, layout.edits.theme);
    assert.equal(store.undo().edits.overrides['central.city-hall'].name, 'My Hall', 'undo brings the owner\'s own changes back');
  }
});

test('an imported 3D model is checked before it is kept, stored with the world, and placed like any other thing', (t) => {
  const store = open(t), car = city.partToGlb('car');
  const added = store.addModel('Parked car', car);
  assert.match(added.id, /^m_[a-f0-9]{12}$/);
  assert.deepEqual(added.models.map((m) => [m.name, m.triangles, m.size, m.bytes, m.placed]), [['Parked car', 164, [1.8, 1.5, 4.2], car.length, 0]]);
  assert.equal(store.addModel('The same file again', car).models.length, 1, 'the same file is kept once');
  // What the window is given to draw stands on the ground with the middle of its base at the origin.
  const mesh = store.modelMesh(added.id);
  let lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < mesh.positions.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], mesh.positions[i + k]); hi[k] = Math.max(hi[k], mesh.positions[i + k]); }
  assert.ok(Math.abs(lo[1]) < 1e-6 && Math.abs(lo[0] + hi[0]) < 1e-6 && Math.abs(lo[2] + hi[2]) < 1e-6);
  assert.equal(mesh.positions.length, mesh.colors.length);
  // Colours come back as the display values the kit was written in (a car's body is #7b7873), not the file's
  // linear ones: drawn as they are stored, the car would be nearly black.
  const shades = new Set();
  for (let i = 0; i < mesh.colors.length; i += 3) shades.add([0, 1, 2].map((k) => Math.round(mesh.colors[i + k] * 255)).join(','));
  assert.ok(shades.has('123,120,115'), [...shades].join(' | '));
  // Refusals keep nothing.
  for (const [bytes, why] of [[new Uint8Array(64), /not binary glTF/], [new Uint8Array(city.LIMITS.assetBytes + 1), /at most 2 MB/], ['a string', /Choose a .glb file/]]) assert.throws(() => store.addModel('Bad', bytes), why);
  assert.throws(() => store.addModel('Bad\u0007name', car), /./);
  assert.throws(() => city.modelFromGlb(car, { maxBytes: 1e6, maxTriangles: 10, maxSide: 60 }), /too large|more than 10 triangles/);
  assert.throws(() => city.modelFromGlb(city.partToGlb('train_carriage'), { maxBytes: 1e6, maxTriangles: 2e4, maxSide: 10 }), /19 m across; a model in the city is at most 10 m/);
  assert.equal(store.models().length, 1);
  // Placing, undo, and the rule that a model in use cannot be deleted.
  assert.throws(() => store.placeModel({ asset: 'm_0123456789ab', x: 1, z: 1 }), /No such imported model/);
  const b = OUTER.buildings[0];
  assert.throws(() => store.placeModel({ asset: added.id, x: b.x + 2, z: b.z + 2 }), /A building stands there/);
  let s = store.placeModel({ asset: added.id, x: PARK.cx * 64 + 30, z: PARK.cz * 64 + 30, rot: 1, scale: 200 });
  assert.deepEqual(s.edits.models.map((m) => [m.asset, m.x, m.z, m.rot, m.scale]), [[added.id, PARK.cx * 64 + 30, PARK.cz * 64 + 30, 1, 200]]);
  assert.match(s.edits.models[0].id, /^q_[a-f0-9]{8}$/);
  assert.equal(store.models()[0].placed, 1);
  assert.throws(() => store.removeModel(added.id), /stands in the city once/);
  assert.equal(store.undo().edits.models.length, 0);
  s = store.placeModel({ asset: added.id, x: PARK.cx * 64 + 30, z: PARK.cz * 64 + 30 });
  assert.throws(() => store.unplaceModel('q_ffffffff'), /No such placed model/);
  assert.equal(store.unplaceModel(s.edits.models[0].id).edits.models.length, 0);
  assert.deepEqual(store.removeModel(added.id).models, []);
  assert.throws(() => store.modelMesh(added.id), /No such imported model/);
  assert.deepEqual(store.log(20).filter((l) => ['model', 'unmodel', 'stand', 'unstand'].includes(l.op)).map((l) => l.op).sort(), ['model', 'stand', 'stand', 'unmodel', 'unstand']);
});

test('the window draws an imported model from what the main process checked, and it stops the walker', async () => {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const layer = document.getElementById('city-layer'), asked = [], drawn = { model: [], stand: [] };
  const size = [1.8, 1.5, 4.2], spot = { x: city.SPAWN.x + 6, z: city.SPAWN.z };
  const edits = { ...city.emptyEdits(), models: [{ id: 'q_00000001', asset: 'm_0123456789ab', x: spot.x, z: spot.z, rot: 0, scale: 100 }, { id: 'q_00000002', asset: 'm_ffffffffffff', x: 90, z: 90, rot: 0, scale: 100 }] };
  const saved = { format: city.FORMAT, seed: SEED, edits, revision: 1, canUndo: false, pluginTypes: [], counts: { placed: 0, changed: 0, removed: 0 } };
  const call = async (name, id) => {
    asked.push(name);
    if (name.startsWith('cityPrefs')) return city.normalizePrefs({ passersBy: false });
    if (name === 'cityModelMesh') { if (id !== 'm_0123456789ab') throw Error('No such imported model.'); return { positions: new Float32Array(18), colors: new Float32Array(18), triangles: 2, size }; }
    if (name === 'harnessState') throw Error('none');
    if (name === 'serverRoom') return null;
    return saved;
  };
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: () => {}, draw: () => true, model: (id, p, c) => drawn.model.push([id, p.length, c.length]), stand: (id, data, n) => drawn.stand.push([id, n, Array.from(data.subarray(0, 6))]) });
  const view = cityView({ layer, renderer, call, say: () => {}, hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  await view.open(); view.frame(0);
  assert.deepEqual(drawn.model, [['m_0123456789ab', 18, 18]], 'one fetch for the model this world has; the unknown one draws nothing');
  assert.deepEqual(drawn.stand.find((s) => s[0] === 'm_0123456789ab'), ['m_0123456789ab', 1, [spot.x, 0.2, spot.z, 1, 1, 1].map(Math.fround)]);
  assert.equal(layer.dataset.models, '1');
  assert.equal(asked.filter((n) => n === 'cityModelMesh').length, 2);
  // Walking east from the plaza: stopped at the model's side.
  const key = (k, type = 'keydown') => { const e = new document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  key('d'); for (let ms = 50; ms <= 4000; ms += 50) view.frame(ms); key('d', 'keyup');
  assert.ok(view.where().x < spot.x - size[0] / 2 - 0.44 && view.where().x > spot.x - 2, 'stopped beside it: ' + view.where().x);
  assert.deepEqual(view.here().models.map((m) => m.id), ['q_00000001']);
});

// City Hall's building tools with a recording call.
function tools(extra = {}) {
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v); return n; };
  const button = (label, run) => { const b = node('button', label); b.addEventListener('click', () => { last = run(); }); return b; };
  let last = null;
  const calls = [], said = [], refreshed = [];
  const edits = { ...city.emptyEdits(), ...(extra.edits ?? {}) }, state = { format: city.FORMAT, seed: SEED, edits, revision: 3 };
  const all = city.directory(SEED, edits);
  const here = extra.here ?? { x: 345.4, z: 91.6, ahead: { x: 345.4, z: 88.6 }, cx: 5, cz: 1, districtId: 'creative', core: true, pattern: 'quad', street: 'road', named: false, parts: [] };
  const box = (...kids) => { const d = node('section'); d.append(...kids); return d; };
  const el = cityBuild({ call: async (name, ...args) => { calls.push([name, ...args]); if (extra.fail) throw Error(extra.fail); return {}; }, act: async (f) => { try { await f(); } catch (e) { said.push('ERR ' + e.message); } }, say: (m) => said.push(m), node, button,
    row: (...kids) => { const d = node('div'); d.append(...kids); return d; }, text: (t) => node('p', t), box, city: { here: () => here, active: () => true, refresh: async () => { refreshed.push(1); } } }, { state, all, staff: extra.staff ?? [], models: extra.models ?? [] });
  const press = async (label) => { const b = [...el.querySelectorAll('button')].find((x) => x.textContent === label); assert.ok(b, 'a button “' + label + '”'); b.click(); await last; await new Promise((r) => setTimeout(r, 0)); };
  const pick = (label, value) => { const s = el.querySelector(`select[aria-label="${label}"]`); assert.ok(s, 'a list “' + label + '”'); for (const o of s.querySelectorAll('option')) o.toggleAttribute('selected', o.getAttribute('value') === value); s.dispatchEvent(new document.defaultView.Event('change')); };
  const type = (label, value) => { const i = el.querySelector(`input[aria-label="${label}"]`); assert.ok(i, 'a field “' + label + '”'); i.value = value; };
  return { el, calls, said, refreshed, press, pick, type, all };
}

test('City Hall\'s tools: each button is one checked operation on the block and spot where you stand', async () => {
  const ui = tools();
  await ui.press('Make it a park');
  assert.deepEqual(ui.calls.at(-1), ['cityBlock', 5, 1, { pattern: 'park' }]);
  assert.deepEqual([ui.said.at(-1), ui.refreshed.length], ['This block is a park now.', 1]);
  await ui.press('Close its streets to traffic');
  assert.deepEqual(ui.calls.at(-1), ['cityBlock', 5, 1, { street: 'walk' }]);
  ui.pick('City theme', 'dusk'); await ui.press('Use this theme');
  assert.deepEqual(ui.calls.at(-1), ['cityTheme', 'dusk']);
  ui.pick('Building to place', 'tower'); ui.type('Name of the new building', 'North Tower'); await ui.press('Place it where I stand');
  assert.deepEqual(ui.calls.at(-1), ['cityPlace', { name: 'North Tower', type: 'vacant', style: 'tower', floors: 16, w: 18, d: 18, x: 336, z: 83 }]);
  // A part is stood three metres ahead of the walker, so it does not land on the walker.
  ui.pick('Part to place', 'tree_large'); ui.pick('Facing', '2'); await ui.press('Place it in front of me');
  assert.deepEqual(ui.calls.at(-1), ['cityProp', { part: 'tree_large', x: 345, z: 89, rot: 2 }]);
  // Change a building: only what was changed is sent.
  ui.pick('Building to change', 'central.city-hall');
  ui.type('Building name', 'Town Hall'); ui.pick('Room inside', 'library'); ui.pick('App behind the door', 'memory');
  await ui.press('Save changes');
  assert.deepEqual(ui.calls.at(-1), ['cityAlter', 'central.city-hall', { name: 'Town Hall', room: 'library', app: { panel: 'memory' } }]);
  assert.equal([...ui.el.querySelectorAll('.city-change button')].some((b) => /^Move |^Remove$/.test(b.textContent)), false, 'a named building has no move or remove');
  const before = ui.calls.length; ui.pick('Building to change', 'central.admin-tower'); await ui.press('Save changes');
  assert.deepEqual([ui.calls.length, ui.said.at(-1)], [before, 'Nothing was changed.']);
  ui.pick('Example layout', 'company-town'); await ui.press('Load this example');
  assert.deepEqual(ui.calls.at(-1), ['cityExample', 'company-town']);
  ui.type('City seed', 'after-hours'); await ui.press('Grow the city from this seed');
  assert.deepEqual(ui.calls.at(-1), ['citySeed', 'after-hours']);
  await ui.press('Clear every change');
  assert.deepEqual(ui.calls.at(-1), ['cityReset']);
  assert.equal(ui.el.textContent.includes('coin') || ui.el.textContent.includes('unlock'), false, 'no tool is locked behind anything');
});

test('City Hall\'s tools: a placed building moves and turns, agents are placed, outer districts are named, refusals are shown', async () => {
  const mine = { id: 'u_00000000-0000-4000-8000-000000000001', name: 'Depot', type: 'vacant', style: 'warehouse', tint: 0, floors: 2, x: 8 * 64 + 12, z: 12, w: 22, d: 14, rot: 0 };
  const staff = city.peopleOf({ agents: [{ id: 'a1', name: 'Mara', profession: 'Engineer', state: 'idle' }], tasks: [] }, city.directory(SEED));
  const ui = tools({ edits: { buildings: [mine], blocks: { '8,0': { pattern: 'park' } } }, staff, here: { x: 540, z: 30, cx: 8, cz: 0, districtId: 'outer_4_1', core: false, pattern: 'park', street: 'road', named: false, parts: [{ id: 'k_0000000a', part: 'van', x: 540, z: 36, rot: 1, owner: true }] } });
  ui.pick('Building to change', mine.id);
  await ui.press('Move east');
  assert.deepEqual(ui.calls.at(-1), ['cityMove', mine.id, { x: mine.x + 2, z: mine.z }]);
  await ui.press('Turn the door');
  assert.deepEqual(ui.calls.at(-1), ['cityMove', mine.id, { rot: 1 }]);
  await ui.press('Give the block back to the seed');
  assert.deepEqual(ui.calls.at(-1), ['cityBlock', 8, 0, null]);
  // An outer district: its generated name is offered, and naming it alone sends no zoning.
  assert.equal(ui.el.querySelector('input[aria-label="District name"]').getAttribute('value'), city.outerName(SEED, 4, 1));
  ui.type('District name', 'Harbour Yard'); await ui.press('Save this district');
  assert.deepEqual(ui.calls.at(-1), ['cityDistrict', 'outer_4_1', { name: 'Harbour Yard' }]);
  ui.pick('Zoning of this district', 'suburb'); await ui.press('Save this district');
  assert.deepEqual(ui.calls.at(-1), ['cityDistrict', 'outer_4_1', { name: 'Harbour Yard', zone: 'suburb' }]);
  assert.match(ui.said.at(-1), /built as houses now; what you placed stayed/);
  ui.pick('Workplace of Mara', 'central.city-hall'); await ui.press('Move Mara');
  assert.deepEqual(ui.calls.at(-1), ['cityAssign', 'a1', 'central.city-hall']);
  ui.pick('Workplace of Mara', ''); await ui.press('Move Mara');
  assert.deepEqual(ui.calls.at(-1), ['cityAssign', 'a1', null]);
  const removePart = ui.el.querySelector('.city-placed li[data-part="k_0000000a"] button');
  removePart.click(); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(ui.calls.at(-1), ['cityPropRemove', 'k_0000000a']);
  // The owner's own models: import through the main process, stand one here, take it away, delete it.
  const mine3d = tools({ models: [{ id: 'm_0123456789ab', name: 'Crate', bytes: 900, triangles: 12, size: [1, 1, 1], placed: 1 }], here: { x: 540.4, z: 30.2, ahead: { x: 540.4, z: 27.2 }, cx: 8, cz: 0, districtId: 'outer_4_1', core: false, pattern: 'park', street: 'road', named: false, parts: [], models: [{ id: 'q_0000000b', asset: 'm_0123456789ab', x: 540, z: 30, rot: 0, scale: 100 }] } });
  await mine3d.press('Import a .glb file…');
  assert.deepEqual(mine3d.calls.at(-1), ['cityModelImport']);
  mine3d.pick('Size of Crate', '200'); await mine3d.press('Stand it in front of me');
  assert.deepEqual(mine3d.calls.at(-1), ['cityModelPlace', { asset: 'm_0123456789ab', x: 540, z: 27, scale: 200 }]);
  await mine3d.press('Take it away');
  assert.deepEqual(mine3d.calls.at(-1), ['cityModelUnplace', 'q_0000000b']);
  await mine3d.press('Delete the model');
  assert.deepEqual(mine3d.calls.at(-1), ['cityModelRemove', 'm_0123456789ab']);
  // A refusal from the store is shown in its own words and nothing is called a success.
  const refused = tools({ fail: 'A block with a named building keeps its plan.' });
  await refused.press('Make it a plaza');
  assert.deepEqual([refused.said.at(-1), refused.refreshed.length], ['ERR A block with a named building keeps its plan.', 0]);
});

test('the design document counts the city operations the window may call as the allowlist has them', () => {
  const main = fs.readFileSync(new URL('../src/desktop/main.js', import.meta.url), 'utf8');
  const ops = new Set([...main.matchAll(/^\s*(city[A-Z]\w*):/gm)].map((m) => m[1]));
  const said = /where (\d+) `city\*` operations are allowlisted/.exec(fs.readFileSync(new URL('../docs/city/CITY_DESIGN.md', import.meta.url), 'utf8'));
  assert.ok(said, 'docs/city/CITY_DESIGN.md says how many');
  assert.equal(Number(said[1]), ops.size, [...ops].join(' '));
});

test('the store zones an outer district, keeps what was built there, and remembers a found passage once', (t) => {
  const store = open(t), { cx, cz } = OUTER, id = city.districtAt(cx, cz).id;
  const placed = store.place(lot(PARK.cx, PARK.cz)).edits.buildings[0];
  let s = store.nameDistrict(id, { name: 'Harbour', zone: 'suburb' });
  assert.deepEqual(s.edits.districts[id], { name: 'Harbour', zone: 'suburb' });
  assert.ok(store.block(cx, cz).buildings.every((b) => b.style === 'house'), 'the block is houses now');
  assert.throws(() => store.nameDistrict(id, { name: 'Harbour', zone: 'casino' }), /Unknown zoning/);
  assert.throws(() => store.nameDistrict('central', { name: 'Mine', zone: 'suburb' }), /past the first twelve/);
  // A generated building of the new zone can be changed; one that only the old zone had is no building now.
  const house = store.block(cx, cz).buildings[0];
  assert.equal(store.alter(house.id, { name: 'Corner house' }).edits.overrides[house.id].name, 'Corner house');
  assert.throws(() => store.alter(`g_${cx}_${cz}_40`, { name: 'x' }), /No such building/);
  assert.equal(store.undo().edits.overrides[house.id], undefined);
  assert.deepEqual(store.nameDistrict(id, null).edits.districts, {});
  assert.deepEqual(store.block(cx, cz).buildings, OUTER.buildings, 'given back to the seed, the block is as it was');
  assert.ok(store.state().edits.buildings.some((b) => b.id === placed.id));

  // Found passages: only a building that hides one, once, kept apart from the edits and from Undo and Reset.
  const [doorId] = [...city.passagesOf(SEED, store.state().edits, 0, 0).keys()];
  assert.deepEqual(store.state().found, []);
  const revision = store.state().revision;
  assert.deepEqual(store.found(doorId).found, [doorId]);
  assert.deepEqual(store.found(doorId).found, [doorId], 'the same door again changes nothing');
  assert.equal(store.state().revision, revision, 'finding a passage is not an edit');
  assert.throws(() => store.found('central.city-hall'), /no unmarked door/);
  assert.throws(() => store.found('g_0_0_99'), /no unmarked door/);
  assert.throws(() => store.found('../x'), /./);
  store.reset();
  assert.deepEqual(store.state().found, [doorId], 'clearing every change does not forget what was found');
  store.change('seed', null, null, () => ({ seed: 'another-seed' }));
  assert.deepEqual(store.state().found, [], 'another seed is another city: nothing is found there yet');
  assert.deepEqual(store.log(20).filter((e) => e.op === 'found').map((e) => e.target), [doorId]);
});

