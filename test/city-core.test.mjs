// M1 of the Infinite City: the shared contract (src/core/city). Pure functions, no window, no files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as city from '../src/core/city/index.mjs';
import { DISTRICTS as COLONY } from '../src/ui/colony-map.mjs';

const require = createRequire(import.meta.url);
const SEED = city.DEFAULT_SEED;
const core = () => { const out = []; for (let cz = -4; cz <= 4; cz++) for (let cx = -4; cx <= 7; cx++) out.push(city.chunk(SEED, cx, cz)); return out; };
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;

test('twelve districts with stable ids fill a 4 by 3 grid and each names a real colony district', () => {
  assert.equal(city.DISTRICTS.length, 12);
  assert.deepEqual(city.DISTRICTS.map((d) => d.n), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
  assert.deepEqual(city.DISTRICTS.map((d) => d.id), ['central', 'enterprise', 'agent', 'research', 'memory', 'technology', 'creative', 'commercial', 'residential', 'entertainment', 'transit', 'forgotten']);
  assert.equal(new Set(city.DISTRICTS.map((d) => d.grid.join())).size, 12);
  const colony = new Set(COLONY.map((d) => d.id));
  for (const d of city.DISTRICTS) {
    assert.ok(colony.has(d.colony), d.id + ' links to a colony district');
    assert.ok(Object.hasOwn(city.ZONES, d.zone));
    assert.match(d.color, /^#[0-9a-f]{6}$/);
    assert.ok(d.landmarks.length >= 3, d.id + ' has named buildings');
  }
  assert.equal(city.districtAt(0, 0).id, 'central');
  assert.equal(city.districtAt(-4, -4).id, 'forgotten');
  assert.equal(city.districtAt(7, 4).id, 'entertainment');
  assert.equal(city.districtAt(8, 0).id, 'outer_4_1');
  assert.equal(city.districtAt(-5, -5).id, 'outer_-1_-1');
});

test('every named building type opens a panel or an action, or says it is scenery', () => {
  for (const [id, t] of Object.entries(city.TYPES)) {
    assert.ok(t.label && t.about, id);
    assert.ok(city.STYLES.includes(t.style), id + ' style');
    if (t.opens) assert.ok(t.opens.panel || t.opens.action, id);
    else assert.ok(t.scenery || t.vacant, id + ' opens nothing, so it must be scenery or vacant');
  }
  // Every style has a look and every panel or action a building opens has a name for its sign.
  for (const s of city.STYLES) assert.equal(city.LOOKS[s].wall.length, 4, s);
  for (const t of Object.values(city.TYPES)) if (t.opens) assert.ok(city.opensLabel(t.opens) && (city.PANELS[t.opens.panel] || city.ACTIONS[t.opens.action]), t.label);
  assert.equal(city.opensLabel({ panel: 'command' }), 'Command Mode');
  assert.equal(city.opensLabel(null), null);
  // The Enterprise District thread binds an organization to its own panel.
  assert.deepEqual(city.TYPES.org_hq.opens, { panel: 'hq' });
  assert.equal(city.TYPES.org_hq.binds, 'org');
});

test('every panel the app has is opened by a named building of the city', () => {
  const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const captions = read('../src/ui/app.mjs').match(/const captions=\{([^}]*)\}/)[1];
  const panels = [...captions.matchAll(/(\w+):'/g)].map((m) => m[1]);
  assert.ok(panels.length >= 26, 'the panel list was read from the app');
  const opened = new Set(city.directory(SEED).map((b) => city.opensOf(b)?.panel).filter(Boolean));
  assert.deepEqual(panels.filter((p) => !opened.has(p)), [], 'no app is left without a building');
});

test('a block is the same every time and differs between seeds', () => {
  for (const [cx, cz] of [[0, 0], [3, -2], [-9, 14], [40, 40]]) assert.deepEqual(city.chunk(SEED, cx, cz), city.chunk(SEED, cx, cz));
  assert.notDeepEqual(city.chunk('one', 9, 9), city.chunk('two', 9, 9));
  // Named buildings of the twelve districts stand in the same place whatever the seed.
  const named = (seed) => city.directory(seed).map((b) => [b.id, b.x, b.z, b.w, b.d]);
  assert.deepEqual(named('one'), named('two'));
});

test('every named building is placed once, on integer metres, clear of roads and each other', () => {
  const blocks = core(), all = blocks.flatMap((b) => b.buildings);
  const named = all.filter((b) => b.origin === 'landmark');
  assert.equal(named.length, city.DISTRICTS.reduce((n, d) => n + d.landmarks.length, 0));
  assert.equal(new Set(all.map((b) => b.id)).size, all.length, 'ids are unique');
  for (const block of blocks) {
    const x0 = block.cx * city.CHUNK, z0 = block.cz * city.CHUNK;
    for (const b of block.buildings) {
      for (const k of ['x', 'z', 'w', 'd', 'h', 'floors']) assert.ok(Number.isInteger(b[k]), b.id + ' ' + k);
      assert.ok(b.x >= x0 + city.ROAD + city.WALK && b.z >= z0 + city.ROAD + city.WALK, b.id + ' is off the road');
      assert.ok(b.x + b.w <= x0 + city.CHUNK - city.WALK && b.z + b.d <= z0 + city.CHUNK - city.WALK, b.id + ' is inside its block');
      assert.equal(b.h, b.floors * city.FLOOR);
      assert.equal(b.districtId, block.districtId);
      assert.doesNotThrow(() => city.validId(b.id));
      // The door stands one metre outside the wall it belongs to.
      const [dx, dz] = b.door;
      assert.ok(dx === b.x - 1 || dx === b.x + b.w + 1 || dz === b.z - 1 || dz === b.z + b.d + 1, b.id + ' door');
    }
    for (const a of block.buildings) for (const b of block.buildings) if (a !== b) assert.ok(!overlaps(a, b), a.id + ' / ' + b.id);
  }
  // The walker starts on open ground.
  assert.ok(!all.some((b) => city.SPAWN.x >= b.x && city.SPAWN.x <= b.x + b.w && city.SPAWN.z >= b.z && city.SPAWN.z <= b.z + b.d));
});

test('the city goes on past the twelve districts, with a stable zone for each outer district', () => {
  const far = city.chunk(SEED, 20, -9);
  assert.equal(far.core, false);
  assert.equal(far.districtId, 'outer_8_-2');
  assert.ok(city.ZONE_IDS.includes(far.zone));
  // Every chunk of one outer district shares its zone.
  const zones = new Set();
  for (let cz = -10; cz <= -8; cz++) for (let cx = 20; cx <= 22; cx++) zones.add(city.chunk(SEED, cx, cz).zone);
  assert.equal(zones.size, 1);
  assert.equal(city.chunk(SEED, 20, -9).buildings.every((b) => b.origin === 'generated'), true);
});

test('edits lay over a generated block without changing it', () => {
  const block = city.chunk(SEED, 2, 2), first = block.buildings.find((b) => b.origin === 'generated');
  const edits = city.validEdits({ buildings: [], overrides: { [first.id]: { name: 'Night Desk', app: { panel: 'memory' } } }, removed: [] });
  const laid = city.applyEdits(block, edits).buildings.find((b) => b.id === first.id);
  assert.equal(laid.name, 'Night Desk');
  assert.deepEqual(city.opensOf(laid), { panel: 'memory' });
  assert.equal(laid.x, first.x);
  assert.equal(block.buildings.find((b) => b.id === first.id).name, first.name, 'the generated block is untouched');
  const gone = city.applyEdits(block, city.validEdits({ buildings: [], overrides: {}, removed: [first.id] }));
  assert.equal(gone.buildings.some((b) => b.id === first.id), false);
  // An explicit "opens nothing" beats the type's default.
  const hall = city.directory(SEED, city.validEdits({ buildings: [], overrides: { 'central.city-hall': { app: null } }, removed: [] })).find((b) => b.id === 'central.city-hall');
  assert.equal(city.opensOf(hall), null);
});

test('the contract refuses what it does not know', () => {
  const ok = { format: city.FORMAT, seed: 'ok', edits: city.emptyEdits() };
  assert.equal(city.validLayout(ok).name, 'City layout');
  for (const bad of [
    { ...ok, format: 'liminal-city/2' }, { ...ok, seed: '../etc' }, { ...ok, extra: 1 }, { ...ok, edits: { ...city.emptyEdits(), shell: 'rm' } },
    { ...ok, edits: { buildings: [], overrides: { 'central.city-hall': { x: 1 } }, removed: [] } },
    { ...ok, edits: { buildings: [], overrides: { 'central.city-hall': { app: { panel: '../x' } } }, removed: [] } },
    { ...ok, edits: { buildings: [], overrides: { 'central.city-hall': { name: 'a\u202eb' } }, removed: [] } },
    { ...ok, edits: { buildings: [], overrides: { 'central.city-hall': { type: 'nuke' } }, removed: [] } },
    { ...ok, edits: { buildings: [{ id: 'g_0_0_1', name: 'x', type: 'vacant', style: 'house', floors: 1, x: 0, z: 0, w: 8, d: 8 }], overrides: {}, removed: [] } },
  ]) assert.throws(() => city.validLayout(bad));
  assert.throws(() => city.parseLayout('{"format":"liminal-city/1","seed":"ok","edits":{"buildings":[],"overrides":{"__proto__":{"name":"x"}},"removed":[]}}'));
  assert.throws(() => city.parseLayout('not json'), /not valid JSON/);
  assert.throws(() => city.parseLayout('x'.repeat(city.LIMITS.importBytes + 1)), /512 KB/);
});

test('the generated contract files match the code', () => {
  const { stale } = require('../scripts/city-contract.js');
  assert.deepEqual(stale(), [], 'run node scripts/city-contract.js');
  const contract = JSON.parse(fs.readFileSync(new URL('./fixtures/city/contract.json', import.meta.url), 'utf8'));
  for (const { seed, block } of contract.blocks) assert.deepEqual(city.chunk(seed, block.cx, block.cz), block);
  assert.equal(contract.vectors.hashText.find(([w]) => w === '')[1], 0x811c9dc5);
});
