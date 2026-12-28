// M11 of the Infinite City: the recovery drill. A world's saved city is damaged in each way a file
// can be damaged, and every time the same has to hold: the damage is named in plain words, nothing
// is thrown away, the rest of the world's file is untouched, and City Hall still opens with a way
// back that needs nothing but a press.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityPanel } from '../src/ui/city/panel.mjs';
import { cityView } from '../src/ui/city/view.mjs';

const require = createRequire(import.meta.url);
const { CityStore } = require('../src/core/city-store.js');
const { DatabaseSync } = require('node:sqlite');
const { removeLater } = require('./tempdir.js');

function open(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cityrecover-')); removeLater(dir);
  const file = path.join(dir, 'housing.db');
  const db = new DatabaseSync(file);
  t.after(() => { try { db.close(); } catch {} });
  // Another store's table in the same file, standing for the rest of the world's saved state.
  db.exec("CREATE TABLE neighbour (id INTEGER PRIMARY KEY, note TEXT NOT NULL); INSERT INTO neighbour(note) VALUES ('layout studio'), ('construction office')");
  return { store: new CityStore({ db }), db, file };
}
const damaged = (e) => e instanceof Error && e.code === 'CITY_DAMAGED' && /left unchanged/.test(e.message) && /City Hall/.test(e.message) && e.message.length < 400;
const neighbours = (db) => db.prepare('SELECT note FROM neighbour ORDER BY id').all().map((r) => r.note);

// Every way the one saved row can be wrong, as [what it is, how to do it to the database].
const DAMAGE = [
  ['cut off in the middle of the text', (db) => db.prepare("UPDATE city_state SET edits=substr(edits,1,length(edits)/2)").run()],
  ['not JSON at all', (db) => db.prepare('UPDATE city_state SET edits=?').run('\u0000\u0001 not a city')],
  ['empty', (db) => db.prepare("UPDATE city_state SET edits=''").run()],
  ['JSON of the wrong shape', (db) => db.prepare("UPDATE city_state SET edits='[1,2,3]'").run()],
  ['a field this version does not know', (db) => db.prepare("UPDATE city_state SET edits=json_set(edits,'$.shell','rm -rf')").run()],
  ['a building outside every limit', (db) => db.prepare("UPDATE city_state SET edits=json_set(edits,'$.buildings[0].floors',100000)").run()],
  ['a seed that is not a seed', (db) => db.prepare("UPDATE city_state SET seed=?").run('bad\u0000seed' + 'x'.repeat(80))],
  ['the row gone', (db) => db.prepare('DELETE FROM city_state').run()],
];

for (const [what, harm] of DAMAGE) {
  test(`a saved city that is ${what} is named, kept and recovered from City Hall`, (t) => {
    const { store, db } = open(t);
    store.place({ name: 'Annex', type: 'vacant', style: 'hall', floors: 3, x: 3 * 64 + 20, z: -4 * 64 + 20, w: 12, d: 10 });
    store.alter('central.city-hall', { name: 'Town Hall' });
    harm(db);
    const bad = db.prepare('SELECT seed,edits FROM city_state').get();
    // Reading and every kind of change refuse in the same plain words, and change nothing.
    assert.throws(() => store.state(), damaged, 'reading says what is wrong and what to do');
    for (const change of [() => store.alter('central.city-hall', { name: 'X' }), () => store.setTheme('noir'), () => store.import(JSON.stringify({ format: city.FORMAT, seed: 'liminal', edits: city.emptyEdits() })), () => store.export(), () => store.block(0, 0)]) {
      assert.throws(change, damaged);
    }
    assert.deepEqual(db.prepare('SELECT seed,edits FROM city_state').get(), bad, 'a refused change leaves the damaged row as it was found');
    assert.deepEqual(neighbours(db), ['layout studio', 'construction office'], 'the rest of the world\'s file is untouched');
    // The way back: the city from its seed.
    const fresh = store.reset();
    assert.deepEqual(fresh.counts, { placed: 0, changed: 0, removed: 0 });
    assert.deepEqual(fresh.edits, city.emptyEdits());
    // Nothing was thrown away: the damaged copy is kept, marked, and never offered for undo.
    if (bad) {
      const kept = db.prepare('SELECT seed,edits FROM city_history WHERE damaged=1 ORDER BY id DESC').get();
      assert.deepEqual({ seed: kept.seed, edits: kept.edits }, { seed: String(bad.seed), edits: String(bad.edits) }, 'the unreadable copy is kept as it was');
    }
    // The city works again, and the undo history from before the damage is still there.
    assert.equal(store.alter('central.city-hall', { name: 'After' }).counts.changed, 1);
    store.undo();
    const back = store.undo();
    assert.deepEqual(back.counts, { placed: 1, changed: 0, removed: 0 }, 'the last readable state from before the damage comes back by undo: the Annex stands, the rename after it was the damaged copy');
    assert.doesNotThrow(() => store.state());
    assert.deepEqual(neighbours(db), ['layout studio', 'construction office']);
    assert.ok(store.log(50).some((l) => l.op === 'reset' && l.detail?.readable === false), 'the audit line says the city was unreadable when it was reset');
  });
}

test('a model whose saved bytes are damaged is left out of the picture, said plainly, and can be removed', (t) => {
  const { store, db } = open(t);
  const model = store.addModel('Car', city.partToGlb('car'));
  const placed = store.placeModel({ asset: model.id, x: 3 * 64 + 30, z: -4 * 64 + 30 });
  assert.equal(placed.edits.models.length, 1);
  db.prepare('UPDATE city_assets SET data=?').run('not base64 !!! \u0000');
  assert.throws(() => store.modelMesh(model.id), (e) => e.constructor === Error && /cannot be used/.test(e.message));
  assert.doesNotThrow(() => store.state(), 'the city itself still reads');
  assert.equal(store.models().length, 1, 'the model is still listed, so it can be removed');
  const s = store.state(), q = s.edits.models[0].id;
  store.unplaceModel(q);
  assert.doesNotThrow(() => store.removeModel(model.id));
  assert.equal(store.models().length, 0);
});

test('City Hall opens on a damaged city, says what happened and offers the city from its seed', async (t) => {
  const { store, db } = open(t);
  store.alter('central.city-hall', { name: 'Town Hall' });
  db.prepare("UPDATE city_state SET edits='{broken'").run();
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], calls = [];
  const call = async (name, ...args) => {
    calls.push(name);
    if (name === 'cityState') return store.state();
    if (name === 'cityReset') return store.reset();
    if (name === 'cityPrefsGet') return city.normalizePrefs({});
    throw Error('not expected: ' + name);
  };
  const node = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v); return n; };
  const button = (label, run) => { const b = node('button', label); b.addEventListener('click', run); return b; };
  const row = (...kids) => { const d = node('div'); d.append(...kids); return d; }, box = (...kids) => { const d = node('section'); d.append(...kids); return d; };
  let pending = null, refreshed = 0;
  const ctx = { call, act: (f) => { pending = f(); return pending; }, say: (m) => said.push(m), node, button, row, text: (m) => node('p', m), box, openApp: () => {}, hasPanel: () => true, finder: () => {}, goRoom: () => {},
    city: { active: () => false, open: async () => {}, close: () => {}, refresh: async () => { refreshed++; } } };
  const panel = await cityPanel(ctx);
  assert.match(panel.textContent, /saved city could not be read/);
  assert.match(panel.textContent, /unreadable copy is kept/);
  const buttons = [...panel.querySelectorAll('button')];
  assert.deepEqual(buttons.map((b) => b.textContent), ['Start the city again from its seed'], 'one way back, and nothing that would fail');
  buttons[0].click();
  await pending;
  assert.ok(calls.includes('cityReset'));
  assert.equal(refreshed, 1, 'the city view is told to read the city again');
  assert.match(said.at(-1), /starts again from its seed/);
  // City Hall opens as usual afterwards.
  const again = await cityPanel(ctx);
  assert.match(again.textContent, /named buildings/);
  assert.ok(again.querySelector('#city-enter'));

  // The 3D view over a damaged city says the same instead of drawing nothing without a word.
  db.prepare("UPDATE city_state SET edits='{broken'").run();
  const layer = document.getElementById('city-layer');
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: () => {}, draw: () => true });
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  await view.open(); view.frame(100);
  const trouble = layer.querySelector('.city-trouble');
  assert.equal(trouble.hidden, false);
  assert.match(trouble.textContent, /saved city could not be read.*City Hall/);
  assert.equal(trouble.getAttribute('role'), 'alert', 'and a screen reader is told at once');
});
