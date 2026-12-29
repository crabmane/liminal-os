// M1 of the Infinite City: the view's rules without a graphics card. Walking, cameras, the block
// builder, streaming, the directory panel and the 2D fallback are checked here; the real window
// with WebGL is rehearsed by scripts/accept-city.js.
import { citySettings } from '../src/ui/city/settings.mjs';
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { STRIDE, MESH, KIND } from '../src/ui/city/gl.mjs';
import { PRESETS, DEFAULT_PRESET, LOOK, buildBlock, join, envAt } from '../src/ui/city/scene.mjs';
import { createWorld, chunkOf } from '../src/ui/city/world.mjs';
import { MODE_IDS, SPEED, RADIUS, DEFAULT_KEYS, stepWalker, stepFree, settle, forwardOf } from '../src/ui/city/walk.mjs';
import { cameraFor, ZOOM } from '../src/ui/city/camera.mjs';
import { project } from '../src/ui/city/math.mjs';
import { cityView, closedReason, FLAT } from '../src/ui/city/view.mjs';
import { cityPanel } from '../src/ui/city/panel.mjs';

const SEED = city.DEFAULT_SEED;
const world = () => { const w = createWorld(); w.set({ seed: SEED, edits: city.emptyEdits(), preset: PRESETS[DEFAULT_PRESET] }); return w; };
const finite = (list) => [...list].every(Number.isFinite);

test('every building style has a look, and the presets differ in cost', () => {
  for (const s of city.STYLES) assert.ok(LOOK[s], s + ' has a look');
  assert.deepEqual(Object.keys(PRESETS), ['cine', 'ps1', 'ps2', 'modern', 'lite']);
  assert.deepEqual(Object.values(PRESETS).map((p) => p.label), ['Cinematic', 'Retro PS1', 'Enhanced PS2', 'Modern atmospheric', 'Ultra-lightweight']);
  assert.ok(PRESETS.lite.radius < PRESETS.ps1.radius && PRESETS.ps1.radius < PRESETS.ps2.radius && PRESETS.ps2.radius < PRESETS.modern.radius);
  const block = city.chunk(SEED, 0, 0), count = (preset) => buildBlock(block, { preset }).reduce((n, m) => n + m.length / STRIDE, 0);
  assert.ok(count(PRESETS.lite) < count(PRESETS.ps2), 'the lightest preset draws fewer solids');
});

test('a block becomes whole instances with no stray numbers; a real activity share reaches the windows', () => {
  const block = city.chunk(SEED, 0, -1), tower = block.buildings.find((b) => b.id === 'central.admin-tower');
  const meshes = buildBlock(block, { preset: PRESETS.ps2, lit: (b) => (b.id === tower.id ? 0.75 : null) });
  assert.equal(meshes.length, 4);
  for (const m of meshes) { assert.equal(m.length % STRIDE, 0); assert.ok(finite(m)); }
  const boxes = meshes[MESH.box], rows = [];
  for (let i = 0; i < boxes.length; i += STRIDE) rows.push(boxes.subarray(i, i + STRIDE));
  const body = rows.find((r) => r[10] === KIND.building && r[3] === tower.w && r[4] === tower.h && r[5] === tower.d);
  assert.ok(body, 'the tower has a body with windows');
  assert.equal(Math.round(body[11] * 100), 75, 'its lit share is the one given');
  assert.ok(rows.some((r) => r[10] === KIND.glow), 'a building that opens something carries a lit sign');
  assert.ok(rows.some((r) => r[10] === KIND.road), 'the block has roads');
  const joined = join([meshes[0], meshes[0]]);
  assert.equal(joined.count, 2 * meshes[0].length / STRIDE);
});

test('the walker moves at walking speed, sprints, slides along walls and never ends inside a building', () => {
  const w = world(), p = { x: city.SPAWN.x, z: city.SPAWN.z, yaw: Math.PI, pitch: 0 }; // facing south, away from the fountain
  assert.equal(stepWalker(p, {}, 0.1, w), 0);
  const moved = stepWalker(p, { forward: true }, 1, w);
  assert.ok(Math.abs(moved - SPEED.walk) < 1e-6);
  assert.ok(Math.abs(stepWalker(p, { forward: true, sprint: true }, 0.5, w) - SPEED.sprint / 2) < 1e-6);
  assert.deepEqual(forwardOf(0).map((v) => Math.round(v)), [0, -1], 'yaw 0 faces north');
  // Straight into the Administration Tower's south wall: the walker stops at it.
  const tower = city.chunk(SEED, 0, -1).buildings.find((b) => b.id === 'central.admin-tower');
  const q = { x: tower.x + 10, z: tower.z + tower.d + 3, yaw: 0, pitch: 0 };
  for (let i = 0; i < 100; i++) stepWalker(q, { forward: true }, 0.05, w);
  assert.ok(q.z >= tower.z + tower.d + RADIUS - 1e-6 && q.z < tower.z + tower.d + RADIUS + 0.3, 'stopped at the wall');
  // At an angle the walker slides along it instead of sticking.
  q.yaw = 0.6; const x0 = q.x;
  for (let i = 0; i < 40; i++) stepWalker(q, { forward: true }, 0.05, w);
  assert.ok(q.x > x0 + 1, 'slid along the wall');
  // A long seeded wander through four districts in every mode that walks.
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296;
  for (const mode of ['first', 'third', 'iso', 'top']) {
    const r = { x: city.SPAWN.x, z: city.SPAWN.z, yaw: 0, pitch: 0 };
    for (let i = 0; i < 3000; i++) {
      const input = { forward: rnd() < 0.8, back: rnd() < 0.1, left: rnd() < 0.3, right: rnd() < 0.3, turnLeft: rnd() < 0.2, turnRight: rnd() < 0.2, sprint: rnd() < 0.5 };
      stepWalker(r, input, 0.05, w, mode);
      assert.equal(w.solid(r.x, r.z, RADIUS - 0.01), null, `${mode}: inside something at step ${i}`);
    }
  }
  const [sx, sz] = settle(w, tower.x + 5, tower.z + 5);
  assert.equal(w.solid(sx, sz, RADIUS), null, 'settle finds open ground from inside a building');
  const cam = { x: 0, y: 50, z: 0, yaw: 0, pitch: 0 };
  stepFree(cam, { forward: true, rise: true }, 1);
  assert.ok(cam.z < 0 && cam.y > 50);
  for (const keys of Object.values(DEFAULT_KEYS)) assert.ok(keys.length >= 1);
  assert.equal(new Set(Object.values(DEFAULT_KEYS).flat()).size, Object.values(DEFAULT_KEYS).flat().length, 'no key does two things');
});

test('five cameras: each gives finite matrices, keeps the walker in view and asks for enough city', () => {
  assert.deepEqual(MODE_IDS, ['first', 'third', 'iso', 'top', 'free']);
  const player = { x: 36, z: 52, yaw: 0.4, pitch: 0.1 }, free = { x: 36, y: 60, z: 120, yaw: 0, pitch: -0.6 };
  for (const mode of MODE_IDS) {
    const cam = cameraFor({ mode, player, free, zoom: ZOOM.start, fov: 70, back: 6 }, 16 / 9, 3);
    assert.ok(finite(cam.viewProj) && finite(cam.eye), mode);
    assert.ok(cam.radius >= 1 && cam.radius <= 7, mode);
    if (mode === 'first') assert.equal(cam.eye[1], 1.7);
    if (mode === 'top' || mode === 'iso') { assert.equal(cam.half, ZOOM.start); assert.equal(cam.fogScale < 1, true); }
    if (mode !== 'first') {
      const seen = project(cam.viewProj, mode === 'free' ? 36 : player.x, 1, mode === 'free' ? 60 : player.z);
      assert.ok(seen && Math.abs(seen[0]) <= 1.01 && Math.abs(seen[1]) <= 1.01, mode + ' sees its subject');
    }
  }
  // North is up in the top view, and the isometric view keeps it up and to the right.
  const top = cameraFor({ mode: 'top', player, free, zoom: 70, fov: 70 }, 1, 3);
  const a = project(top.viewProj, player.x, 0, player.z - 20), b = project(top.viewProj, player.x + 20, 0, player.z);
  assert.ok(a[1] > 0.2 && Math.abs(a[0]) < 0.01 && b[0] > 0.2 && Math.abs(b[1]) < 0.01);
});

test('the loaded city follows the camera, and doors and signs are found from where the walker stands', () => {
  const w = world();
  const first = w.around(36, 52, 2);
  assert.equal(first.changed, true);
  assert.equal(first.meshes.length, 4);
  assert.equal(w.loaded, 25);
  assert.equal(w.around(40, 50, 2).changed, false, 'still over the same block');
  assert.equal(w.around(36 + 64, 52, 2).changed, true, 'one block east loads a new column');
  assert.equal(chunkOf(-1), -1);
  for (let i = 0; i < 40; i++) w.around(i * 64 * 3, 0, 3);
  assert.ok(w.loaded <= 160, 'far blocks are dropped');
  const tower = w.block(0, -1).buildings.find((b) => b.id === 'central.admin-tower');
  const near = w.door(tower.door[0], tower.door[1] + 2);
  assert.equal(near.building.id, 'central.admin-tower');
  assert.deepEqual(near.opens, { panel: 'command' });
  assert.equal(w.door(2, 2), null, 'no door at a crossroads');
  const signs = w.signs(36, 52, 150);
  assert.ok(signs.length >= 8 && signs.every((s) => s.building.origin === 'landmark'));
  assert.ok(signs[0].distance <= signs.at(-1).distance);
  assert.ok(w.solid(36, 36), 'the fountain is solid');
});

test('light follows the hour: deep night at midnight, day at noon, nothing out of range', () => {
  assert.ok(envAt(0).night > 0.9 && envAt(12).night < 0.1);
  for (let h = 0; h <= 24; h += 0.5) {
    const e = envAt(h);
    assert.ok(finite([...e.sun, ...e.sunColor, ...e.ambient, ...e.fog, ...e.zenith, e.fogDensity, e.night]));
    assert.ok(Math.abs(Math.hypot(...e.sun) - 1) < 1e-6 && e.sun[1] > 0);
    for (const c of [...e.fog, ...e.zenith]) assert.ok(c >= 0 && c <= 1);
  }
});

test('a building says in words why it opens nothing', () => {
  const has = (id) => id !== 'treasury';
  const dir = city.directory(SEED), by = (id) => dir.find((b) => b.id === id);
  assert.equal(closedReason(by('central.admin-tower'), has), null);
  assert.match(closedReason(by('enterprise.treasury'), has), /Not built yet/);
  assert.match(closedReason(by('residential.garage'), has), /Scenery/);
  assert.match(closedReason(city.chunk(SEED, 2, 2).buildings.find((b) => b.origin === 'generated'), has), /No app is assigned/);
});

// ---- the panel and the view on a document without a graphics card ---------------------------------
function page() {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section><div id="panel"></div></body></html>');
  const node = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); return n; };
  const button = (text, fn, primary) => { const b = node('button', text, { type: 'button', class: primary ? 'primary' : null }); b.addEventListener('click', fn); return b; };
  const row = (...items) => { const r = node('div', null, { class: 'row' }); r.append(...items); return r; };
  const box = (...items) => { const b = node('div', null, { class: 'readout' }); b.append(...items); return b; };
  const text = (value, muted) => node('p', value, { class: muted ? 'muted' : null });
  return { document, node, button, row, box, text };
}
const state = (edits = city.emptyEdits()) => ({ format: city.FORMAT, seed: SEED, edits, revision: 1, canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } });

test('the City panel lists every named building by district, with Open only where something opens', async () => {
  const ui = page(), opened = [], went = [];
  const cityApi = { active: () => false, open: async () => { opened.push('view'); }, close() {}, refresh: async () => {}, goTo: (b) => went.push(b.id), openBuilding: (b) => opened.push('building ' + b.id) };
  const out = await cityPanel({ ...ui, call: async () => state(), act: async (fn) => fn(), say() {}, city: cityApi, hasPanel: (id) => !['treasury', 'hq', 'academy', 'library', 'crm', 'marketing', 'studio', 'approvals'].includes(id),
    openApp: (id, arg) => opened.push(arg ? id + ':' + arg : id), finder: () => opened.push('finder'), goRoom: (id) => opened.push('room ' + id) });
  ui.document.getElementById('panel').append(out);
  const items = [...out.querySelectorAll('li[data-building]')];
  assert.equal(items.length, city.directory(SEED).length);
  assert.equal(out.querySelectorAll('ul.city-directory').length, 12);
  const li = (id) => items.find((n) => n.dataset.building === id), btn = (id, label) => [...li(id).querySelectorAll('button')].find((b) => b.textContent === label);
  btn('central.admin-tower', 'Open').click();
  btn('memory.skylight-gate', 'Open').click();
  btn('central.search-terminal', 'Open').click();
  btn('entertainment.arcade', 'Open').click();
  assert.deepEqual(opened, ['command', 'expansion:N', 'finder', 'room arcade']);
  assert.equal(btn('enterprise.treasury', 'Open'), undefined, 'a building whose screen does not exist has no Open button');
  assert.match(li('enterprise.treasury').textContent, /Not built yet/);
  assert.match(li('residential.garage').textContent, /Scenery/);
  btn('enterprise.treasury', 'Go there').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(went, ['enterprise.treasury']);
  const filter = out.querySelector('#city-filter');
  filter.value = 'library'; filter.dispatchEvent(new ui.document.defaultView.Event('input'));
  const shown = items.filter((n) => !n.hidden).map((n) => n.dataset.building);
  assert.ok(shown.includes('memory.infinite-library') && !shown.includes('central.admin-tower'));
  assert.match(out.querySelector('[role=status]').textContent, /match/);
});

test('without WebGL2 the city opens as a 2D map, walks the same way and opens the same apps', async () => {
  const ui = page(), said = [], opened = [];
  const layer = ui.document.getElementById('city-layer');
  const view = cityView({ layer, call: async () => state(), say: (m) => said.push(m), hasPanel: () => true, open: (id, arg) => opened.push([id, arg]), finder: () => opened.push(['finder']), room: (id) => opened.push(['room', id]) });
  assert.equal(view.active(), false);
  await view.open();
  assert.equal(view.active(), true);
  assert.equal(layer.hidden, false);
  assert.deepEqual({ preset: view.where().preset, mode: view.where().mode, webgl: view.where().webgl }, { preset: FLAT, mode: 'top', webgl: false });
  assert.match(said.at(-1), /2D map/);
  assert.equal(layer.querySelector('.city-canvas').hidden, true);
  assert.equal(layer.querySelector('.city-flat').hidden, false);
  // Hold "forward" for two seconds of frames: in the 2D map that is north.
  const flat = layer.querySelector('.city-flat'), key = (type, k) => { const e = new ui.document.defaultView.Event(type, { bubbles: true, cancelable: true }); e.key = k; flat.dispatchEvent(e); return e; };
  const before = view.where();
  assert.equal(key('keydown', 'w').defaultPrevented, true, 'a city key is handled by the city');
  for (let t = 0; t <= 2000; t += 50) view.frame(t);
  key('keyup', 'w');
  const after = view.where();
  assert.ok(after.z < before.z - 5 && Math.abs(after.x - before.x) < 0.01, 'walked north');
  assert.equal(layer.dataset.district, 'central');
  assert.equal(key('keydown', 'F6').defaultPrevented, false, 'app-wide keys pass through');
  // Fast travel to a building, then use its door.
  const tower = city.directory(SEED).find((b) => b.id === 'central.admin-tower');
  view.goTo(tower);
  view.frame(3000); view.frame(3200);
  assert.equal(layer.dataset.near, 'central.admin-tower');
  assert.match(layer.querySelector('.city-use').textContent, /Enter Central Administration Tower/);
  key('keydown', 'e'); key('keyup', 'e');
  assert.deepEqual(opened.at(-1), ['command', null]);
  view.close();
  assert.equal(view.active(), false);
  assert.equal(layer.hidden, true);
});

test('city buttons keep their own colours under a plugin theme', () => {
  // A plugin theme recolours every button's background with html.plugin-theme button (one class,
  // two elements). A city rule that sets a button's colours has to outrank that, or its text is
  // left on the theme's background: the Enter prompt was unreadable that way.
  const css = fs.readFileSync(new URL('../src/ui/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // Every rule, one after the other. (An earlier pattern here also swallowed the brace before a rule and so read only every second one.)
  const rules = [...css.matchAll(/([^{}@]+)\{([^}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
  let seen = 0;
  for (const [selector, body] of rules) {
    if (!/background:/.test(body)) continue;
    for (const one of selector.split(',').map((x) => x.trim())) {
      if (!/\.city-/.test(one) || !/(button|\.city-use)(?![\w-])/.test(one)) continue;
      seen++;
      assert.ok(one.startsWith('.city-layer '), one + ' has to start with .city-layer');
    }
  }
  assert.ok(seen >= 8, 'the city colours its buttons in ' + seen + ' rules');
});

test('small text written over the 3D picture keeps its contrast over the brightest sky', () => {
  // Each of these sits on a translucent dark backing. The worst case for light text is a white
  // picture behind that backing; WCAG asks 4.5 to 1 for text of this size.
  const css = fs.readFileSync(new URL('../src/ui/style.css', import.meta.url), 'utf8');
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  for (const selector of ['.city-sky', '.city-stats', '.city-help', '.city-label', '.city-place']) {
    const rule = new RegExp('(?:^|[},])' + selector.replace('.', '\\.') + '\\{([^}]*)\\}', 'm').exec(css)?.[1];
    assert.ok(rule, selector + ' has a rule');
    const color = /(?:^|;)color:#([0-9a-f]{6})/.exec(rule)?.[1], back = /background:rgba\((\d+),(\d+),(\d+),([.\d]+)\)/.exec(rule);
    assert.ok(color && back, selector + ' has a text colour and a translucent backing');
    const text = [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16)), alpha = Number(back[4]);
    const behind = [1, 2, 3].map((i) => Number(back[i]) * alpha + 255 * (1 - alpha));
    const ratio = (lum(text) + 0.05) / (lum(behind) + 0.05);
    assert.ok(ratio >= 4.5, `${selector}: ${ratio.toFixed(2)} to 1 over a white picture`);
  }
});


test('an open city takes up city choices saved elsewhere, such as by a performance profile', async () => {
  const ui = page();
  let saved = city.normalizePrefs();
  const view = cityView({ layer: ui.document.getElementById('city-layer'), call: async (name) => (name === 'cityPrefsGet' ? saved : state()), say() {}, hasPanel: () => true, open() {}, finder() {}, room() {} });
  await view.open();
  saved = city.normalizePrefs({ streetLife: 'quiet', traffic: false });
  await view.reloadPrefs();
  assert.deepEqual([view.prefs().streetLife, view.prefs().traffic], ['quiet', false]);
});

test('a graphics choice the app refuses is said and not left on screen as made', async () => {
  const ui = page(), said = [], saved = city.normalizePrefs();
  const layer = ui.document.getElementById('city-layer');
  const view = cityView({ layer, say: (m) => said.push(m), hasPanel: () => true, open() {}, finder() {}, room() {},
    call: async (name) => { if (name === 'cityPrefsSet') throw Error('Safe mode is on.'); return name === 'cityPrefsGet' ? saved : state(); } });
  await view.open();
  const graphics = layer.querySelector('[aria-label="City graphics"]');
  Object.defineProperty(graphics, 'value', { configurable: true, value: FLAT });
  graphics.dispatchEvent(new ui.document.defaultView.Event('change'));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(view.prefs().preset, saved.preset);
  assert.equal(said.at(-1), 'Safe mode is on.');
});

test('City Hall used before the city was ever opened shows the saved choice after a refusal, and saves nobody’s keys away', async () => {
  const ui = page(), saved = city.normalizePrefs({ preset: FLAT, keys: { ...city.DEFAULT_KEYS, forward: ['i'], back: ['k'] } }), sent = [];
  const view = cityView({ layer: ui.document.getElementById('city-layer'), say() {}, hasPanel: () => true, open() {}, finder() {}, room() {},
    call: async (name, change) => { if (name === 'cityPrefsSet') { sent.push(change); if (Object.hasOwn(change, 'preset')) throw Error('Safe mode is on.'); return { ...saved, ...change }; } return name === 'cityPrefsGet' ? saved : state(); } });
  const node = (tag, value, attrs = {}) => { const e = ui.document.createElement(tag); if (value != null) e.textContent = value; for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); return e; };
  const wrap = (tag) => (...items) => { const e = node(tag); e.append(...items); return e; };
  const button = (label, run) => { const b = node('button', label); b.addEventListener('click', run); return b; };
  const out = citySettings({ node, button, row: wrap('div'), box: wrap('div'), text: (v) => node('p', v), say() {}, city: view }, saved), tick = () => new Promise((r) => setTimeout(r, 0));
  const select = out.querySelector('#city-set-preset');
  let value = 'auto';
  Object.defineProperty(select, 'value', { configurable: true, get: () => value, set: (v) => { value = v; } });
  select.dispatchEvent(new ui.document.defaultView.Event('change'));
  await tick();
  assert.equal(value, FLAT, 'the list shows what is saved and in use');
  const change = out.querySelector('li[data-action="left"] button');
  change.dispatchEvent(new ui.document.defaultView.Event('click'));
  change.dispatchEvent(Object.assign(new ui.document.defaultView.Event('keydown', { cancelable: true }), { key: 'o' }));
  await tick();
  assert.deepEqual([sent.at(-1).keys.forward, sent.at(-1).keys.back, sent.at(-1).keys.left], [['i'], ['k'], ['o']]);
});

test('City Hall’s Graphics list goes back to what is in use when the app refuses the pick', async () => {
  const ui = page(), said = [], saved = city.normalizePrefs();
  const view = cityView({ layer: ui.document.getElementById('city-layer'), say: (m) => said.push(m), hasPanel: () => true, open() {}, finder() {}, room() {},
    call: async (name) => { if (name === 'cityPrefsSet') throw Error('Safe mode is on.'); return name === 'cityPrefsGet' ? saved : state(); } });
  await view.open();
  const node = (tag, value, attrs = {}) => { const e = ui.document.createElement(tag); if (value != null) e.textContent = value; for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); return e; };
  const wrap = (tag) => (...items) => { const e = node(tag); e.append(...items); return e; };
  const select = citySettings({ node, button: (label) => node('button', label), row: wrap('div'), box: wrap('div'), text: (v) => node('p', v), say() {}, city: view }, view.prefs()).querySelector('#city-set-preset');
  let value = saved.preset;
  Object.defineProperty(select, 'value', { configurable: true, get: () => value, set: (v) => { value = v; } });
  value = FLAT; // the person picks it
  select.dispatchEvent(new ui.document.defaultView.Event('change'));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(value, saved.preset);
  assert.deepEqual(said.filter((m) => /City graphics:|City drawn/.test(m)), []);
  assert.equal(said.at(-1), 'Safe mode is on.');
});
