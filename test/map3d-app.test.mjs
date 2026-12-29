import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import display from '../src/core/display.js';

// A WebGL2 context that accepts everything, so the page runs its 3D path with no graphics card.
// What it draws is checked in the real window by scripts/accept-ui.js.
const card = () => new Proxy({}, { get: (_, name) => {
  if (typeof name !== 'string') return undefined;
  if (/^[A-Z0-9_]+$/.test(name)) return name;
  if (name === 'isContextLost') return () => false;
  if (name === 'getExtension') return () => null;
  if (name === 'getParameter') return () => 4096;
  if (/^get(Shader|Program)InfoLog$/.test(name)) return () => '';
  return () => ({});
} });

async function open(t, tag, { gl = card, prefs: first = {}, lowPower = false, agents = [] } = {}) {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  const { document } = window;
  Object.assign(globalThis, { window, document });
  let focused = null;
  window.Element.prototype.focus = function () { focused = this; };
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => focused });
  const make = document.createElement.bind(document);
  document.createElement = (name) => { const el = make(name); if (name === 'canvas') el.getContext = (kind) => (kind === 'webgl2' ? gl() : null); return el; };
  const frames = []; let clock = 0;
  window.requestAnimationFrame = (fn) => frames.push(fn);
  window.cancelAnimationFrame = () => {};
  Object.defineProperty(document, 'defaultView', { configurable: true, value: window });
  let saved = display.normalize({ motion: 'reduce', ...first });
  const sets = [];
  const view = () => ({ prefs: display.forSession(saved, lowPower), gpu: { drawing: true, byEnv: false, restart: false } });
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (name === 'displayGet') return view();
      if (name === 'harnessState' && agents.length) return { agents, tasks: [], plugins: null };
      if (name === 'displaySet') { sets.push(args[0]); saved = display.merge(saved, args[0], lowPower); return view(); }
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {}, onHarness: () => {},
  };
  await import('../src/ui/app.mjs?map3d-' + tag);
  const until = async (ok, label) => { for (let i = 0; i < 400; i++) { const v = ok(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const press = (key, target = window) => {
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'key', { value: key }); Object.defineProperty(e, 'shiftKey', { value: false });
    target.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const $ = (id) => document.getElementById(id);
  await until(() => $('map3d-toggle'), 'the switch is on the map');
  await until(() => !document.body.dataset.starting && $('district-strip').querySelector('button'), 'the page is up');
  const draw = () => { const c = document.querySelector('.map3d-canvas'); if (c) c.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1180, height: 720 }); for (let i = 0; i < 3; i++) for (const fn of frames.splice(0)) fn(clock += 40); };
  return { document, window, draw, $, until, press, sets, saved: () => saved, at: () => focused, frames, words: () => document.body.textContent,
    names: () => [...$('map3d-bar').querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent) };
}

test('the colony map opens flat; the switch and V turn it to 3D and back, and the choice is kept', async (t) => {
  const p = await open(t, 'switch');
  assert.equal(p.document.querySelector('.map3d'), null, 'nothing 3D is built until it is asked for');
  assert.equal(p.document.body.dataset.map3d, 'off');
  assert.deepEqual(p.names(), ['3D map']);
  p.$('map3d-toggle').click();
  await p.until(() => p.document.body.dataset.map3d === 'on', 'the 3D map is up');
  assert.deepEqual(p.sets, [{ map: '3d' }]);
  assert.equal(p.document.querySelectorAll('.map3d-label').length, 12);
  assert.ok(p.$('mall-map').querySelector('.district'), 'the flat map stays drawn underneath');
  assert.equal(p.$('map3d-toggle').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(p.names(), ['3D map', 'Turn left (Q)', 'Turn right (R)', 'Closer (+)', 'Farther (−)', 'Whole colony (H)']);
  assert.match(p.$('map-instructions').textContent, /Drag to turn.*V flat map/);
  // The same state on both: the selection moves with the arrow keys, the district list and a press on a label.
  p.press('ArrowRight');
  const chosen = () => p.document.querySelector('.map3d-label.current')?.dataset.district;
  const flat = () => p.$('mall-map').querySelector('.district.selected')?.getAttribute('data-district');
  await p.until(() => chosen() !== 'nexus', 'the arrow keys move the selection');
  assert.equal(chosen(), flat());
  p.document.querySelector('.map3d-label[data-district="archive"]').dispatchEvent(new p.document.defaultView.Event('click'));
  await p.until(() => chosen() === 'archive', 'a label is a district');
  assert.equal(flat(), 'archive');
  assert.match(p.$('panel').textContent, /archive/i);
  // F6 starts at the map that is showing.
  p.press('F6');
  assert.equal(p.at()?.tagName, 'CANVAS');
  // The local floor has no 3D map, and coming back brings it back.
  p.press('c');
  await p.until(() => p.document.body.dataset.map3d === 'off', 'C leaves the 3D map');
  assert.equal(p.$('map3d-bar').hidden, true);
  p.press('c');
  await p.until(() => p.document.body.dataset.map3d === 'on', 'and comes back to it');
  p.press('v');
  await p.until(() => p.document.body.dataset.map3d === 'off', 'V goes back to the flat map');
  assert.deepEqual(p.sets.at(-1), { map: 'flat' });
  assert.equal(p.document.querySelector('.map3d'), null, 'and nothing of it is left on the page');
  assert.deepEqual(p.names(), ['3D map']);
  assert.match(p.$('map-instructions').textContent, /V 3D map/);
});

test('a saved 3D map comes back at the next start; a low-power session keeps the flat one and the choice', async (t) => {
  await t.test('normal start', async (t) => {
    const p = await open(t, 'saved', { prefs: { map: '3d' } });
    await p.until(() => p.document.body.dataset.map3d === 'on', 'it opens in 3D');
    assert.deepEqual(p.sets, []);
  });
  await t.test('low power', async (t) => {
    const p = await open(t, 'low', { prefs: { map: '3d' }, lowPower: true });
    assert.equal(p.document.body.dataset.map3d, 'off');
    assert.equal(p.$('map3d-toggle').disabled, true);
    assert.match(p.$('map3d-toggle').title, /low-power session keeps the flat map/);
    p.press('v');
    await p.until(() => /A low-power session keeps the flat map/.test(p.words()), 'the key says why');
    assert.deepEqual(p.sets, [], 'and changes nothing');
    assert.equal(p.document.body.dataset.map3d, 'off');
    assert.equal(p.saved().map, '3d', 'the saved choice waits for a normal start');
  });
});

test('a computer without WebGL2 is told so and keeps a working flat map', async (t) => {
  const p = await open(t, 'none', { gl: () => null });
  p.$('map3d-toggle').click();
  await p.until(() => /cannot draw the 3D map/.test(p.words()), 'the reason is said');
  assert.equal(p.document.body.dataset.map3d, 'off');
  assert.equal(p.document.querySelector('.map3d'), null);
  assert.ok(p.$('mall-map').querySelector('.district.selected'));
  p.press('ArrowRight');
  assert.notEqual(p.$('mall-map').querySelector('.district.selected').getAttribute('data-district'), 'nexus', 'the flat map still answers');
});

test('the keyboard stays on the map when it changes, and Page Up is the map\'s only while the map has it', async (t) => {
  const p = await open(t, 'focus');
  p.$('mall-map').focus();
  p.press('v');
  await p.until(() => p.document.body.dataset.map3d === 'on', 'V turns it to 3D');
  assert.equal(p.at(), p.document.querySelector('.map3d-canvas'), 'from the flat map to the 3D one');
  assert.equal(p.press('PageUp', p.at()), true);
  assert.equal(p.press('PageUp', p.$('map3d-toggle')), true, 'its own buttons count as the map');
  assert.equal(p.press('PageUp', p.$('panel')), false, 'the console keeps its own Page Up');
  assert.equal(p.press('PageDown', p.$('panel')), false);
  p.press('v', p.at());
  await p.until(() => p.document.body.dataset.map3d === 'off', 'and back');
  assert.equal(p.at(), p.$('mall-map'));
  // Someone who is elsewhere is left where they are.
  const list = p.$('district-strip').querySelector('button'); list.focus();
  p.$('map3d-toggle').click();
  await p.until(() => p.document.body.dataset.map3d === 'on', 'on again');
  assert.equal(p.at(), list);
});

test('when the graphics card drops the picture the flat map is back with its own hint and the keyboard', async (t) => {
  const p = await open(t, 'lost', { prefs: { map: '3d' } });
  await p.until(() => p.document.body.dataset.map3d === 'on', 'it is up');
  assert.match(p.$('map-instructions').textContent, /V flat map/, 'the hint is right from the start');
  const canvas = p.document.querySelector('.map3d-canvas'); canvas.focus();
  canvas.dispatchEvent(new p.window.Event('webglcontextlost', { cancelable: true }));
  p.draw();
  assert.equal(p.document.body.dataset.map3d, 'off');
  assert.match(p.words(), /dropped the 3D map, so the flat map is back/);
  assert.match(p.$('map-instructions').textContent, /V 3D map/);
  assert.equal(p.at(), p.$('mall-map'));
});

test('a crew member has one name on both maps, and nothing is drawn behind the Palm Court', async (t) => {
  let draws = 0;
  const gl = () => new Proxy(card(), { get: (g, name) => (/^draw/.test(String(name)) ? () => { draws++; } : g[name]) });
  const p = await open(t, 'crew', { gl, prefs: { map: '3d' }, agents: [{ id: 'nova', name: 'Nova', profession: 'Engineer', state: 'working', scripted: true, avatar: { outfit: '#5a86c9' } }] });
  await p.until(() => p.document.body.dataset.map3d === 'on', 'it is up');
  const flat = (await p.until(() => p.$('mall-map').querySelector('[data-colony-crew="h:nova"] title'), 'the agent is on the flat map')).textContent;
  p.draw();
  const canvas = p.document.querySelector('.map3d-canvas'), seen = new Set();
  assert.equal(flat, 'Nova · AI agent · active');
  for (let y = 3; y < 720; y += 9) for (let x = 3; x < 1180; x += 9) { const e = new p.window.Event('pointermove'); Object.assign(e, { pointerId: 1, clientX: x, clientY: y }); canvas.dispatchEvent(e); if (canvas.title) seen.add(canvas.title); }
  assert.deepEqual([...seen], [flat]);
  p.press('ArrowRight'); draws = 0; p.draw();
  assert.ok(draws > 0);
  p.$('idle-court').open = true;
  p.press('ArrowRight'); draws = 0; p.draw();
  assert.equal(draws, 0);
  p.$('idle-court').open = false; p.draw();
  assert.ok(draws > 0, 'and it goes on afterwards');
});

test('a district asked for by name comes to the middle, also when it is the chosen one already', async (t) => {
  const p = await open(t, 'name', { prefs: { map: '3d' } });
  await p.until(() => p.document.body.dataset.map3d === 'on', 'it is up');
  p.draw();
  const label = p.document.querySelector('.map3d-label[data-district="archive"]'), at = () => { p.draw(); return label.style.transform; };
  const press = () => label.dispatchEvent(new p.window.Event('click')), list = () => [...p.$('district-strip').querySelectorAll('button')].find((b) => b.dataset.district === 'archive').click();
  for (let i = 0; i < 4; i++) p.press('+');
  const before = at();
  press();
  await p.until(() => label.classList.contains('current'), 'it is chosen');
  assert.equal(at(), before, 'a press leaves it under the pointer');
  press();
  assert.equal(at(), before, 'a second one too');
  list();
  const middle = at();
  assert.notEqual(middle, before);
  p.press('d'); assert.notEqual(at(), middle);
  list(); assert.equal(at(), middle, 'and again after the map was moved away');
});

test('the map switch updates open settings: the radio, the matching profile and the notice', async (t) => {
  const p = await open(t, 'settings');
  const inner = p.window.mall.call, profiles = [{ id: 'gaming', name: 'Gaming computer', line: 'x' }];
  let current = 'gaming';
  p.window.mall.call = async (name, ...args) => {
    if (name === 'presenceGet') return { prefs: { on: false, world: false }, available: true, state: 'off', preview: { plain: [], world: [] } };
    if (name === 'cinematicGet') throw Error('not here');
    if (name === 'profileGet') return { profiles, current, recommendation: null, tasks: 2, damaged: false, undo: false, lowPower: false };
    if (name === 'displaySet') current = 'custom';
    return inner(name, ...args);
  };
  p.press('?');
  const q = (s) => p.document.querySelector(s);
  await p.until(() => q('.profiles')?.textContent.includes('Your settings match'), 'settings are open');
  p.$('map3d-toggle').click();
  await p.until(() => q('.profiles').textContent.includes('Your settings are custom'), 'the profile section is read again');
  assert.equal(q('#display-map-3d').checked, true);
});
