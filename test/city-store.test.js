'use strict';
// M1 of the Infinite City: the saved city of one world (src/core/city-store.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LayoutStore } = require('../src/core/layout');
const { ConstructionStore } = require('../src/core/construction');
const { CityStore } = require('../src/core/city-store');
const city = require('../src/core/city/index.mjs');
const { removeLater } = require('./tempdir');

const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-city-')); removeLater(d); return d; };
const open = (t, dir = temp()) => { const layout = new LayoutStore(dir); t.after(() => layout.close()); return { dir, layout, store: new CityStore(layout) }; };
// A generated (unnamed) building of a block, and its neighbour, whatever the seed drew there.
const generated = (cx, cz, n = 0) => city.chunk(city.DEFAULT_SEED, cx, cz).buildings.filter((b) => b.origin === 'generated')[n].id;
const house = (x, z) => ({ name: 'Annex', type: 'vacant', style: 'house', floors: 2, x, z, w: 8, d: 8 });

test('a new world has the default seed and no edits; edits survive closing and reopening', (t) => {
  const dir = temp();
  let layout = new LayoutStore(dir), store = new CityStore(layout);
  assert.deepEqual({ seed: store.state().seed, format: store.state().format, revision: store.state().revision }, { seed: city.DEFAULT_SEED, format: 'liminal-city/1', revision: 0 });
  assert.equal(store.state().canUndo, false);
  store.alter('central.city-hall', { name: 'Town Hall' });
  const desk = generated(2, 2, 0), gone = generated(2, 2, 1);
  store.alter(desk, { name: 'Night Desk', app: { panel: 'memory' } });
  const placed = store.place(house(3 * 64 + 20, -4 * 64 + 20)).edits.buildings[0]; // a park of the Research District
  store.remove(gone);
  layout.close();
  layout = new LayoutStore(dir); store = new CityStore(layout); t.after(() => layout.close());
  const s = store.state();
  assert.equal(s.revision, 4);
  assert.deepEqual(s.counts, { placed: 1, changed: 2, removed: 1 });
  assert.equal(store.find('central.city-hall').name, 'Town Hall');
  assert.deepEqual(city.opensOf(store.find(desk)), { panel: 'memory' });
  assert.equal(store.find(placed.id).origin, 'user');
  assert.equal(store.block(2, 2).buildings.some((b) => b.id === gone), false);
  assert.equal(store.directory().some((b) => b.id === placed.id), true, 'a placed building is in the directory');
});

test('placing checks the ground: inside one block, off the road, not on another building', (t) => {
  const { store } = open(t);
  assert.throws(() => store.place(house(2, 2)), /clear of the roads/);
  assert.throws(() => store.place(house(60, 20)), /clear of the roads/);
  const taken = store.block(1, 1).buildings[0];
  assert.throws(() => store.place(house(taken.x + 1, taken.z + 1)), /already stands there/);
  assert.throws(() => store.place({ ...house(140, 204), w: 500 }), /4 to 52/);
  assert.throws(() => store.place({ ...house(140, 204), type: 'bank_vault' }), /Unknown building type/);
  const park = [3, -4]; // a park chunk of the Research District
  const s = store.place(house(park[0] * 64 + 20, park[1] * 64 + 20));
  assert.equal(s.counts.placed, 1);
  assert.throws(() => store.place(house(park[0] * 64 + 22, park[1] * 64 + 22)), /already stands there/);
  assert.equal(store.state().revision, 1, 'a refused change saves nothing');
});

test('named buildings cannot be removed, generated ones can and come back', (t) => {
  const { store } = open(t);
  assert.throws(() => store.remove('central.admin-tower'), /cannot be removed/);
  assert.throws(() => store.remove('g_2_2_99'), /No such building/);
  assert.throws(() => store.alter('nowhere.nothing', { name: 'x' }), /No such building/);
  const id = generated(2, 2);
  assert.throws(() => store.alter(id, {}), /must change something/);
  store.alter(id, { name: 'Kept' });
  store.remove(id);
  assert.equal(store.find(id), null);
  assert.deepEqual(store.state().counts, { placed: 0, changed: 0, removed: 1 });
  store.restore(id);
  assert.equal(store.find(id).name, city.chunk(city.DEFAULT_SEED, 2, 2).buildings.find((b) => b.id === id).name);
});

test('undo steps back one change at a time and the log names each change', (t) => {
  const { store } = open(t);
  store.alter('central.city-hall', { name: 'One' });
  store.alter('central.city-hall', { name: 'Two' });
  store.setSeed('second-city');
  assert.equal(store.undo().seed, city.DEFAULT_SEED);
  assert.equal(store.find('central.city-hall').name, 'Two');
  store.undo();
  assert.equal(store.find('central.city-hall').name, 'One');
  store.undo();
  assert.equal(store.find('central.city-hall').name, 'City Hall');
  assert.equal(store.undo().canUndo, false);
  assert.deepEqual(store.log(10).map((e) => e.op), ['undo', 'undo', 'undo', 'seed', 'alter', 'alter']);
  assert.equal(store.log(1)[0].at.length > 10, true);
});

test('a layout exports, imports into another world and refuses a file it does not know', (t) => {
  const a = open(t), b = open(t);
  a.store.setSeed('harbour');
  a.store.alter('transit.central-station', { name: 'Harbour Station' });
  const text = a.store.export('Harbour');
  assert.equal(JSON.parse(text).format, 'liminal-city/1');
  const s = b.store.import(text);
  assert.equal(s.seed, 'harbour');
  assert.equal(b.store.find('transit.central-station').name, 'Harbour Station');
  assert.equal(b.store.undo().seed, city.DEFAULT_SEED, 'an import can be undone');
  assert.throws(() => b.store.import(text.replace('liminal-city/1', 'liminal-city/9')), /not a liminal-city\/1 layout/);
  assert.throws(() => b.store.import('{'), /not valid JSON/);
  assert.equal(b.store.state().revision, 2);
});

test('a damaged saved city is refused, left as it is, and reset sets it aside', (t) => {
  const { layout, store } = open(t);
  store.alter('central.city-hall', { name: 'Before' });
  layout.db.prepare("UPDATE city_state SET edits='{\"buildings\":[],\"overrides\":{},\"removed\":[],\"shell\":1}'").run();
  assert.throws(() => store.state(), (e) => e.code === 'CITY_DAMAGED' && /left unchanged/.test(e.message));
  assert.throws(() => store.alter('central.city-hall', { name: 'After' }), (e) => e.code === 'CITY_DAMAGED');
  assert.match(layout.db.prepare('SELECT edits FROM city_state').get().edits, /shell/);
  const s = store.reset();
  assert.deepEqual(s.counts, { placed: 0, changed: 0, removed: 0 });
  assert.match(layout.db.prepare('SELECT edits FROM city_history WHERE damaged=1').get().edits, /shell/, 'the unreadable copy is kept');
  assert.equal(store.undo().counts.changed, 0, 'undo skips the unreadable copy');
  assert.equal(store.alter('central.city-hall', { name: 'After' }).counts.changed, 1, 'the city works again');
});

test('the city shares housing.db with the layout and construction stores and disturbs neither', (t) => {
  const { dir, layout, store } = open(t);
  const build = new ConstructionStore(layout), before = layout.state();
  store.alter('central.city-hall', { name: 'Shared' });
  assert.deepEqual(layout.state(), before);
  assert.deepEqual(build.list(layout.current().seed), []);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.db')), ['housing.db']);
});
