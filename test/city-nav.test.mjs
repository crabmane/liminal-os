// M2 of the Infinite City: navigation. Saved view choices, remappable keys, a controller, the map
// you can click, the fast-travel menu and the building card. The real window is rehearsed by
// scripts/accept-city.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cameraFor, groundAt } from '../src/ui/city/camera.mjs';
import { readPad } from '../src/ui/city/pad.mjs';
import { cityView, FLAT } from '../src/ui/city/view.mjs';
import { cityPanel } from '../src/ui/city/panel.mjs';

const require = createRequire(import.meta.url);
const prefsFile = require('../src/core/city-prefs.js');
const { removeLater } = require('./tempdir.js');
const SEED = city.DEFAULT_SEED;
const state = () => ({ format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } });

test('view choices: every field is checked, a bad value keeps the last good one', () => {
  const d = city.normalizePrefs();
  assert.deepEqual({ preset: d.preset, mode: d.mode, fov: d.fov, sensitivity: d.sensitivity, invertY: d.invertY, toggleSprint: d.toggleSprint, minimap: d.minimap, labels: d.labels, gamepad: d.gamepad },
    { preset: 'auto', mode: 'first', fov: 70, sensitivity: 5, invertY: false, toggleSprint: false, minimap: true, labels: true, gamepad: true });
  assert.deepEqual(d.keys, city.DEFAULT_KEYS);
  assert.notEqual(d.keys.forward, city.DEFAULT_KEYS.forward, 'the key lists are copies');
  const bad = city.normalizePrefs({ preset: 'ultra', mode: 'vr', fov: 500, sensitivity: 2.5, invertY: 'yes', keys: { forward: ['w'] }, shell: 'rm' }, { ...d, fov: 90 });
  assert.deepEqual({ preset: bad.preset, mode: bad.mode, fov: bad.fov, sensitivity: bad.sensitivity, invertY: bad.invertY }, { preset: 'auto', mode: 'first', fov: 90, sensitivity: 5, invertY: false });
  assert.deepEqual(bad.keys, city.DEFAULT_KEYS);
  assert.equal(Object.hasOwn(bad, 'shell'), false);
  for (const junk of [null, 7, 'x', []]) assert.deepEqual(city.normalizePrefs(junk), d);
});

test('controls: every action keeps a key, no key does two things, and app-wide keys stay free', () => {
  assert.deepEqual(Object.keys(city.DEFAULT_KEYS), city.ACTION_IDS);
  assert.doesNotThrow(() => city.validKeys(city.DEFAULT_KEYS));
  const keys = (change) => ({ ...city.DEFAULT_KEYS, ...change });
  assert.throws(() => city.validKeys(keys({ map: ['w'] })), /W is already used for “Walk forward”/);
  assert.throws(() => city.validKeys(keys({ map: [] })), /needs 1 to 3 keys/);
  assert.throws(() => city.validKeys(keys({ map: ['a', 'b', 'c', 'q'] })), /needs 1 to 3 keys/);
  assert.throws(() => city.validKeys(keys({ map: ['Escape'] })), /cannot be used/);
  assert.throws(() => city.validKeys(keys({ map: ['M'] })), /cannot be used/, 'letters are stored in lower case');
  assert.throws(() => city.validKeys(keys({ fly: ['f'] })), /Unknown city action/);
  for (const k of city.RESERVED_KEYS) assert.equal(city.keyOf(k), null, k);
  assert.equal(city.keyOf('Q'), 'q');
  assert.equal(city.keyOf(' '), ' ');
  assert.equal(city.keyOf('é'), null);
  assert.equal(city.actionFor(city.DEFAULT_KEYS, 'E'), 'use');
  assert.equal(city.actionFor(keys({ use: ['f'] }), 'e'), null);
  assert.equal(city.actionFor(city.DEFAULT_KEYS, 'F6'), null);
  assert.equal(city.keyLabel(' '), 'Space');
  assert.equal(city.keyLabel('ArrowUp'), 'Arrow Up');
  // A request from the window with a bad key map is an error; a saved file with one falls back.
  assert.throws(() => city.mergePrefs(city.normalizePrefs(), { keys: keys({ map: ['w'] }) }), /already used/);
  assert.equal(city.mergePrefs(city.normalizePrefs(), { fov: 95, keys: keys({ use: ['f'] }) }).keys.use[0], 'f');
});

test('the choices are one small file in the profile, written whole, and a damaged file gives the defaults', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cityprefs-')); removeLater(dir);
  assert.deepEqual(prefsFile.load(dir), city.normalizePrefs());
  const saved = prefsFile.save(dir, prefsFile.merge(prefsFile.load(dir), { fov: 88, preset: 'ps1', keys: { ...city.DEFAULT_KEYS, travel: ['g'] } }));
  assert.equal(saved.fov, 88);
  assert.deepEqual(fs.readdirSync(dir), ['city-view.json']);
  const again = prefsFile.load(dir);
  assert.deepEqual({ fov: again.fov, preset: again.preset, travel: again.keys.travel }, { fov: 88, preset: 'ps1', travel: ['g'] });
  fs.writeFileSync(path.join(dir, 'city-view.json'), '{"fov": 88, "preset":');
  assert.deepEqual(prefsFile.load(dir), city.normalizePrefs());
  fs.writeFileSync(path.join(dir, 'city-view.json'), JSON.stringify({ fov: 60, keys: { forward: ['Escape'] } }));
  const mixed = prefsFile.load(dir);
  assert.equal(mixed.fov, 60);
  assert.deepEqual(mixed.keys, city.DEFAULT_KEYS);
});

test('a controller: sticks hold, buttons fire once, and a missing pad is nothing', () => {
  const button = (pressed) => ({ pressed, value: pressed ? 1 : 0 });
  const pad = (axes, down = []) => ({ connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => button(down.includes(i))) });
  const memory = {};
  let r = readPad(pad([0, -1, 0.6, -0.4], [0, 1]), memory);
  assert.deepEqual(r.held, { forward: true, sprint: true });
  assert.deepEqual(r.look, [0.6, -0.4]);
  assert.deepEqual(r.pressed, ['use']);
  r = readPad(pad([0.1, 0.1, 0.1, 0.1], [0]), memory);
  assert.deepEqual([r.held, r.look, r.pressed], [{}, [0, 0], []], 'inside the dead zone, and a held button does not fire again');
  r = readPad(pad([1, 1, 0, 0], [3, 9, 12]), memory);
  assert.deepEqual(r.held, { back: true, right: true, forward: true });
  assert.deepEqual(r.pressed.sort(), ['camera', 'travel']);
  assert.deepEqual(readPad(pad([0, 0, 0, 0], [0]), memory).pressed, ['use'], 'released and pressed again fires again');
  for (const none of [null, undefined, { connected: false, axes: [1, 1], buttons: [] }]) assert.deepEqual(readPad(none, {}), { held: {}, look: [0, 0], pressed: [] });
});

test('a click on the map lands on the ground it shows, in both cameras that look down', () => {
  const player = { x: 100, z: -40, yaw: 0, pitch: 0 }, free = { x: 0, y: 50, z: 0, yaw: 0, pitch: 0 };
  for (const mode of ['top', 'iso']) {
    const cam = cameraFor({ mode, player, free, zoom: 80, fov: 70, pan: [12, -7] }, 1.5, 3);
    const centre = groundAt(cam, 0, 0);
    assert.ok(Math.abs(centre[0] - 112) < 1e-3 && Math.abs(centre[1] + 47) < 1e-3, mode + ' centre is the panned focus');
    // The corners differ, and going back through the camera gives the same screen point.
    for (const [nx, ny] of [[0.5, 0.5], [-0.8, 0.2], [0.3, -0.9]]) {
      const g = groundAt(cam, nx, ny), m = cam.viewProj;
      const w = m[3] * g[0] + m[11] * g[1] + m[15];
      const sx = (m[0] * g[0] + m[8] * g[1] + m[12]) / w, sy = (m[1] * g[0] + m[9] * g[1] + m[13]) / w;
      assert.ok(Math.abs(sx - nx) < 1e-3 && Math.abs(sy - ny) < 1e-3, `${mode} ${nx},${ny} -> ${sx},${sy}`);
    }
  }
  const top = cameraFor({ mode: 'top', player, free, zoom: 80, fov: 70 }, 1, 3);
  assert.ok(groundAt(top, 0, 1)[1] < player.z, 'up the screen is north');
  assert.equal(groundAt(cameraFor({ mode: 'first', player, free, zoom: 80, fov: 70 }, 1, 3), 0, 0), null);
});

// ---- the view's controls on a document without a graphics card --------------------------------------
function open(calls = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section><div id="panel"></div></body></html>');
  const said = [], opened = [], saved = [];
  let prefs = city.normalizePrefs(calls.prefs ?? {});
  const call = async (name, ...args) => {
    if (name === 'cityPrefsGet') return prefs;
    if (name === 'cityPrefsSet') { prefs = city.mergePrefs(prefs, args[0]); saved.push(args[0]); return prefs; }
    return state();
  };
  const layer = document.getElementById('city-layer');
  const view = cityView({ layer, call, gamepads: calls.gamepads, covered: calls.covered, controllerActivity: calls.controllerActivity, say: (m) => said.push(m), hasPanel: (id) => id !== 'treasury', open: (id, arg) => opened.push([id, arg]), finder: () => opened.push(['finder']), room: (id) => opened.push(['room', id]) });
  const key = (target, type, k) => { const e = new document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; target.dispatchEvent(e); return e; };
  return { document, layer, view, said, opened, saved, call, key, flat: () => layer.querySelector('.city-flat') };
}

test('saved choices are applied when the city opens, and a remapped key takes over from the old one', async () => {
  const ui = open({ prefs: { minimap: false, keys: { ...city.DEFAULT_KEYS, forward: ['i'], use: ['f'] } } });
  await ui.view.open();
  assert.equal(ui.layer.querySelector('.city-minimap').hidden, true);
  assert.equal(ui.view.prefs().keys.forward[0], 'i');
  const before = ui.view.where();
  assert.equal(ui.key(ui.flat(), 'keydown', 'w').defaultPrevented, false, 'the old key is no longer a city key');
  ui.key(ui.flat(), 'keydown', 'i');
  for (let t = 0; t <= 1000; t += 50) ui.view.frame(t);
  ui.key(ui.flat(), 'keyup', 'i');
  assert.ok(ui.view.where().z < before.z - 3, 'the new key walks');
  await ui.view.setPrefs({ minimap: true, fov: 90 });
  assert.equal(ui.layer.querySelector('.city-minimap').hidden, false);
  assert.deepEqual(ui.saved.at(-1), { minimap: true, fov: 90 });
  assert.equal(ui.view.prefs().fov, 90);
  // Without WebGL2 a 3D preset cannot be chosen, and the view says why.
  ui.view.setPreset('ps1');
  assert.equal(ui.view.where().preset, FLAT);
  assert.match(ui.said.at(-1), /no WebGL2/);
});

test('sprint as a switch: one press starts it, standing still ends it', async () => {
  const ui = open({ prefs: { toggleSprint: true } });
  await ui.view.open();
  const run = (ms, from) => { for (let t = from; t <= from + ms; t += 50) ui.view.frame(t); return from + ms + 50; };
  // East along the plaza, where nothing is in the way.
  const x0 = ui.view.where().x;
  ui.key(ui.flat(), 'keydown', 'd');
  let t = run(1000, 0); const walked = ui.view.where().x - x0;
  ui.key(ui.flat(), 'keydown', 'Shift'); ui.key(ui.flat(), 'keyup', 'Shift');
  t = run(1000, t); const sprinted = ui.view.where().x - x0 - walked;
  assert.ok(sprinted > walked * 1.6, `faster after the switch, with Shift released (${walked} then ${sprinted})`);
  ui.key(ui.flat(), 'keyup', 'd');
  t = run(300, t);
  ui.key(ui.flat(), 'keydown', 'd');
  const from = ui.view.where().x; t = run(1000, t);
  assert.ok(ui.view.where().x - from < walked * 1.3, 'walking again after a stop');
});

test('the fast-travel menu lists districts and buildings, filters, and puts the walker at a door', async () => {
  const ui = open();
  await ui.view.open();
  ui.key(ui.flat(), 'keydown', 't'); ui.key(ui.flat(), 'keyup', 't');
  const menu = ui.layer.querySelector('.city-travel');
  assert.equal(menu.hidden, false);
  const items = () => [...menu.querySelectorAll('li')].filter((li) => !li.hidden).map((li) => li.textContent);
  // Districts, named buildings and the apps behind them; agents and projects join from recorded state (test/city-live.test.mjs).
  // …and the twelve subway stations (test/city-transit.test.mjs).
  // …and the four monorail stops of the first plan (test/city-places.test.mjs).
  assert.equal(items().length, city.cityIndex(city.directory(SEED)).length + city.stationEntries(SEED, null).length + city.monorailEntries(SEED, null).length);
  assert.ok(items().length > 12 + city.directory(SEED).length);
  assert.equal(items()[0], '01 Central District');
  const filter = menu.querySelector('input');
  filter.value = 'relay'; filter.dispatchEvent(new ui.document.defaultView.Event('input'));
  assert.equal(items()[0], 'Relay Tower · Transit District');
  assert.ok(items().length >= 1 && items().every((text) => /relay/i.test(text)));
  assert.match(menu.querySelector('[role=status]').textContent, /\d+ places?/);
  // Enter in the filter takes the first match.
  ui.key(filter, 'keydown', 'Enter');
  assert.equal(menu.hidden, true);
  ui.view.frame(5000); ui.view.frame(5200);
  assert.equal(ui.layer.dataset.near, 'transit.relay-tower');
  assert.equal(ui.layer.dataset.district, 'transit');
  assert.match(ui.said.at(-1), /You are at Relay Tower/);
  // Escape closes it without moving anyone, and does not reach the app.
  ui.view.trigger('travel');
  const esc = ui.key(menu, 'keydown', 'Escape');
  assert.equal(menu.hidden, true);
  assert.equal(esc.defaultPrevented, true);
  assert.equal(ui.layer.dataset.near, 'transit.relay-tower');
});

test('a click on the map selects a building and its card says what it is and what it opens', async () => {
  const ui = open();
  await ui.view.open();
  const dir = city.directory(SEED), tower = dir.find((b) => b.id === 'central.admin-tower'), treasury = dir.find((b) => b.id === 'enterprise.treasury');
  const cardEl = ui.layer.querySelector('.city-card');
  ui.view.select(tower.x + 5, tower.z + 5);
  assert.equal(cardEl.hidden, false);
  assert.equal(cardEl.dataset.building, 'central.admin-tower');
  assert.match(cardEl.textContent, /Central Administration Tower/);
  assert.match(cardEl.textContent, /01 Central District · 24 floors/);
  assert.match(cardEl.textContent, /Opens Command Mode\./);
  const button = (label) => [...cardEl.querySelectorAll('button')].find((b) => b.textContent === label);
  button('Enter').click();
  assert.deepEqual(ui.opened.at(-1), ['command', null]);
  assert.equal(cardEl.hidden, true);
  // A building whose screen does not exist: Enter is disabled and the card says why. Go there still works.
  ui.view.select(treasury.x + 2, treasury.z + 2);
  assert.match(cardEl.textContent, /Not built yet/);
  assert.equal(button('Enter').disabled, true);
  button('Go there').click();
  ui.view.frame(9000); ui.view.frame(9200);
  assert.equal(ui.layer.dataset.near, 'enterprise.treasury');
  // Open ground selects nothing.
  ui.view.select(36, 60);
  assert.equal(cardEl.hidden, true);
});

test('City Hall shows the view settings and changes a key the way a person would', async () => {
  const ui = open();
  const node = (tag, text, attrs = {}) => { const n = ui.document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); return n; };
  const button = (text, fn) => { const b = node('button', text, { type: 'button' }); b.addEventListener('click', fn); return b; };
  const row = (...items) => { const r = node('div'); r.append(...items); return r; }, box = (...items) => { const b = node('div'); b.append(...items); return b; }, text = (v) => node('p', v);
  const out = await cityPanel({ node, button, row, box, text, call: ui.call, act: async (fn) => fn(), say: (m) => ui.said.push(m), city: ui.view, hasPanel: () => true, openApp() {}, finder() {}, goRoom() {} });
  ui.document.getElementById('panel').append(out);
  assert.equal(out.querySelectorAll('.city-keys li').length, city.ACTION_IDS.length);
  const item = (id) => out.querySelector(`.city-keys li[data-action="${id}"]`), status = out.querySelector('#city-keys-status');
  assert.equal(item('travel').querySelector('kbd').textContent, 'T');
  item('travel').querySelector('button').click();
  assert.match(status.textContent, /Press the new key for “Fast travel”/);
  ui.key(item('travel').querySelector('button'), 'keydown', 'w');
  await new Promise((r) => setTimeout(r, 0));
  assert.match(status.textContent, /W is already used for “Walk forward”/);
  assert.equal(item('travel').querySelector('kbd').textContent, 'T', 'a refused key changes nothing');
  item('travel').querySelector('button').click();
  ui.key(item('travel').querySelector('button'), 'keydown', 'g');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(item('travel').querySelector('kbd').textContent, 'G');
  assert.deepEqual(ui.saved.at(-1).keys.travel, ['g']);
  item('map').querySelector('button').click();
  ui.key(item('map').querySelector('button'), 'keydown', 'Escape');
  assert.match(status.textContent, /Unchanged/);
  [...out.querySelectorAll('button')].find((b) => b.textContent === 'Reset city controls').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(item('travel').querySelector('kbd').textContent, 'T');
  // The checkboxes save through the same path.
  const minimap = out.querySelector('#city-set-minimap');
  minimap.checked = false; minimap.dispatchEvent(new ui.document.defaultView.Event('change'));
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(ui.saved.at(-1), { minimap: false });
});

test('the city does not keep walking behind the saver or replay held movement on wake', async () => {
  let cover = false;
  const ui = open({ covered: () => cover });
  await ui.view.open();
  const start = ui.view.where();
  ui.key(ui.flat(), 'keydown', 'w');
  cover = true;
  assert.equal(ui.key(ui.flat(), 'keydown', 'e').defaultPrevented, false);
  assert.deepEqual(ui.opened, []);
  ui.view.frame(1000); ui.view.frame(1250);
  assert.equal(ui.view.where().x, start.x);
  assert.equal(ui.view.where().z, start.z);
  cover = false;
  ui.view.frame(1500);
  assert.equal(ui.view.where().z, start.z);
  ui.key(ui.flat(), 'keydown', 'w');
  ui.view.frame(1750);
  assert.ok(ui.view.where().z < start.z);
  ui.key(ui.flat(), 'keyup', 'w');
  ui.view.close();
});

test('choices made in City Hall before the city was ever opened are kept, not taken for a device that cannot draw', async () => {
  const ui = open();
  // Nothing has been tried yet: no renderer exists, and that says nothing about this device.
  ui.view.setPreset('ps1');
  ui.view.setMode('third');
  await new Promise((r) => setTimeout(r, 0)); // the saved choices are read first, once
  assert.deepEqual([ui.view.prefs().preset, ui.view.prefs().mode], ['ps1', 'third'], 'neither change undid the other');
  assert.deepEqual(ui.saved, [{ preset: 'ps1' }, { mode: 'third' }]);
  assert.ok(ui.said.includes('City graphics: Retro PS1.') && ui.said.includes('Camera: Third person.'), ui.said.join(' | '));
  assert.ok(!ui.said.some((m) => /no WebGL2/.test(m)), 'no claim about the device before it was tried');
  // Once the city opens and the device really gives no WebGL2 (as here), it says so and stays a map.
  await ui.view.open();
  assert.equal(ui.view.where().preset, FLAT);
  ui.view.setPreset('ps2');
  assert.match(ui.said.at(-1), /no WebGL2/);
});

test('with sprint set to a switch, a controller\'s sprint button still sprints while it is held', async () => {
  const distance = async (buttons) => {
    const pad = { connected: true, axes: [0, -1, 0, 0], buttons };
    const ui = open({ prefs: { toggleSprint: true }, gamepads: () => [pad] });
    await ui.view.open();
    const from = ui.view.where();
    let clock = 0;
    for (let i = 0; i < 20; i++) ui.view.frame(clock += 50);
    const to = ui.view.where();
    return Math.hypot(to.x - from.x, to.z - from.z);
  };
  const walking = await distance([]), sprinting = await distance([{ pressed: false }, { pressed: true }]);
  assert.ok(walking > 1, 'the stick walks: ' + walking);
  assert.ok(sprinting > walking * 1.5, `B held covers more ground (${sprinting.toFixed(2)} m against ${walking.toFixed(2)} m)`);
});

test('another world\'s city replaces this one even when both are at the same revision', async () => {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const worlds = {
    a: { ...state(), edits: { ...city.emptyEdits(), overrides: { 'central.city-hall': { name: 'Town Hall' } } } },
    b: { ...state(), edits: { ...city.emptyEdits(), overrides: { 'central.city-hall': { name: 'Rathaus' } } } },
  };
  let current = 'a';
  const call = async (name) => (name.startsWith('cityPrefs') ? city.normalizePrefs({}) : worlds[current]);
  const layer = document.getElementById('city-layer');
  const view = cityView({ layer, call, say: () => {}, world: () => current, hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  await view.open();
  let clock = 0;
  const shown = () => { view.goTo(city.directory(SEED, worlds[current].edits).find((b) => b.id === 'central.city-hall')); view.frame(clock += 200); view.frame(clock += 200); return layer.querySelector('.city-use').textContent; };
  assert.match(shown(), /Town Hall/);
  current = 'b';                       // the app switched worlds; both cities are at revision 1
  await view.refresh();
  assert.match(shown(), /Rathaus/, 'the new world\'s city is the one drawn');
});

test('a covered city consumes controller input until neutral before resuming movement', async () => {
  let cover = true, wakes = 0;
  const pad = { connected: true, axes: [0,-1,0,0], buttons: [{ pressed:true }, {pressed:true}] };
  const ui = open({ prefs: { toggleSprint:true, gamepad:true },
    gamepads: () => [pad], covered: () => cover,
    controllerActivity: () => { wakes++; const wasCovered = cover; cover = false; return wasCovered; } });
  await ui.view.open();
  const start = ui.view.where();
  ui.view.frame(500);
  assert.equal(wakes,1);
  assert.equal(cover,false);
  ui.view.frame(1000); ui.view.frame(1250);
  assert.equal(ui.view.where().z,start.z);
  assert.deepEqual(ui.opened,[]);
  pad.axes = [0,0,0,0]; pad.buttons = [];
  ui.view.frame(1500);
  pad.axes = [0,-1,0,0];
  ui.view.frame(1750);
  assert.ok(ui.view.where().z < start.z);
  ui.view.close();
});
