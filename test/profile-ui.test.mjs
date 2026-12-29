import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { profileSection } from '../src/ui/profile-section.mjs';
import { settingsPanel } from '../src/ui/settings-panel.mjs';
import { currentDisplay } from '../src/ui/comfort.mjs';

const require = createRequire(import.meta.url);
const display = require('../src/core/display.js');
const cityPrefs = require('../src/core/city-prefs.js');
const { PRESETS, AUTO_LABEL } = await import('../src/ui/city/scene.mjs');
const { VALUE_LABELS } = require('../src/core/profiles.js');
const bench = require('../scripts/bench-profile.js');
const { profileActions } = require('../src/desktop/profile-api.js');
const { removeLater } = require('./tempdir.js');
const idle = async () => { for (let i = 0; i < 5; i++) await new Promise((ok) => setImmediate(ok)); };

async function fixture(t, { lowPower = false, safe = false } = {}) {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML('<!doctype html><html><body></body></html>');
  Object.assign(globalThis, { window, document: window.document });
  // linkedom has no focus of its own: who has the keyboard is kept here.
  let focused = null;
  Object.defineProperty(window.document, 'activeElement', { configurable: true, get: () => (focused?.isConnected ? focused : window.document.body) });
  window.HTMLElement.prototype.focus = function () { focused = this; };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-profile-ui-'));
  removeLater(dir);
  let shown = display.load(dir), city = cityPrefs.load(dir);
  const { actions } = profileActions({ dir, lowPower, safe: () => safe, setConcurrency: () => {},
    facts: async () => ({ cards: [{ vendor: 'Intel', totalMB: null }], cpus: 8, totalMB: 16000, platform: 'linux', arch: 'x64' }),
    display: { get: () => shown, set: (c) => { shown = display.save(dir, display.merge(shown, c)); } },
    city: { get: () => city, set: (c) => { city = cityPrefs.save(dir, cityPrefs.merge(city, c)); } } });
  const node = (tag, value, attrs = {}) => {
    const e = document.createElement(tag);
    if (value != null) e.textContent = value;
    for (const [k, v] of Object.entries(attrs)) if (typeof v === 'boolean') e[k] = v; else if (v != null) e.setAttribute(k, v);
    return e;
  };
  const applied = [];
  const call = async (name, ...args) => {
    if (name === 'displayGet') return { prefs: shown, gpu: { drawing: true } };
    if (name === 'presenceGet') return { prefs: { on: false, world: false }, available: true, state: 'off', preview: { plain: [], world: [] } };
    if (name === 'displaySet') { shown = display.save(dir, display.merge(shown, args[0])); return { prefs: shown, gpu: { drawing: true } }; }
    if (name === 'cinematicGet') throw Error('not here');
    return actions[name](...args);
  };
  const open = async () => {
    const part = profileSection({ call, say: () => {}, node,
      button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; },
      row: (...items) => { const r = node('div'); r.append(...items); return r; },
      text: (value) => node('p', value), onApplied: async () => applied.push(true) });
    document.body.replaceChildren(part);
    await idle();
    return part;
  };
  const press = async (part, label) => { [...part.querySelectorAll('button')].find((b) => b.textContent === label).dispatchEvent(new window.Event('click')); await idle(); };
  const reloads = [], mapped = [];
  const settings = async () => {
    const part = await settingsPanel({ call, say: () => {}, node,
      button: (label, fn) => { const b = node('button', label); b.addEventListener('click', fn); return b; },
      row: (...items) => { const r = node('div'); r.append(...items); return r; }, text: (value) => node('p', value),
      city: { reloadPrefs: async () => reloads.push(true) }, displayApplied: () => mapped.push(currentDisplay().map) });
    document.body.replaceChildren(part);
    await idle();
    return part;
  };
  return { open, press, applied, window, call, settings, reloads, mapped, saved: () => display.load(dir) };
}

test('each profile says what it changes; the current and the recommended one are marked in words', async (t) => {
  const f = await fixture(t), part = await f.open();
  const entry = (id) => part.querySelector(`[data-profile="${id}"]`).textContent;
  assert.match(entry('balanced'), /Your settings now/);
  assert.match(entry('integrated'), /Recommended for this computer: .*Intel.*memory is not reported/);
  assert.doesNotMatch(entry('gaming'), /Your settings now|Recommended/);
  assert.match(entry('headless'), /npm run harness -- run --watch/);
  const names = [...part.querySelectorAll('button')].map((b) => b.textContent);
  assert.equal(names.length, 7, 'no button for headless and none to undo yet');
  assert.equal(new Set(names).size, 7);
  assert.equal(f.saved().effects, 'full');
});

test('using a profile says what changed, moves the mark and offers one undo that survives a redraw', async (t) => {
  const f = await fixture(t), part = await f.open();
  await f.press(part, 'Use Ultra low power');
  assert.match(part.querySelector('[role="status"]').textContent, /Ultra low power is set.*Effects: Full to Low/);
  assert.match(part.querySelector('[data-profile="ultra-low-power"]').textContent, /Your settings now/);
  assert.equal(f.saved().effects, 'low');
  assert.equal(f.applied.length, 1);
  const again = await f.open();
  assert.match(again.querySelector('[role="status"]').textContent, /Ultra low power is set/);
  await f.press(again, 'Undo the last profile change');
  assert.equal(f.saved().effects, 'full');
  assert.equal([...again.querySelectorAll('button')].some((b) => /^Undo/.test(b.textContent)), false);
});

test('the number of agent tasks at once is chosen on the page, and a low-power session cannot use a profile', async (t) => {
  const f = await fixture(t), part = await f.open();
  const select = part.querySelector('select');
  assert.equal(select.getAttribute('aria-label'), 'Agent tasks at once');
  select.querySelector('option[value="4"]').selected = true;
  select.dispatchEvent(new f.window.Event('change'));
  await idle();
  assert.equal((await f.call('profileGet')).tasks, 4);
  const low = await (await fixture(t, { lowPower: true })).open();
  assert.ok([...low.querySelectorAll('button')].every((b) => b.disabled));
  assert.match(low.textContent, /low-power session/);
});

test('the section stands first in Comfort and display, and the choices below and the city follow a profile', async (t) => {
  const f = await fixture(t), panel = await f.settings();
  assert.equal(panel.querySelector('fieldset').getAttribute('data-setting'), 'profile');
  await f.press(panel, 'Use Cinematic');
  assert.equal(panel.querySelector('#display-map-3d').checked, true);
  assert.equal(panel.querySelector('#display-map-flat').checked, false);
  assert.equal(f.reloads.length, 1);
  const low = panel.querySelector('#display-effects-low');
  low.checked = true;
  low.dispatchEvent(new f.window.Event('change'));
  await idle();
  assert.match(panel.querySelector('.profiles').textContent, /Your settings are custom/);
});

test('using or undoing a profile tells the colony map after the new choice is applied, and the app wires it', async (t) => {
  const f = await fixture(t), panel = await f.settings();
  await f.press(panel, 'Use Gaming computer');
  await f.press(panel, 'Undo the last profile change');
  assert.deepEqual(f.mapped, ['3d', 'flat']);
  const app = fs.readFileSync(new URL('../src/ui/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /const ctx=\{displayApplied:\(\)=>syncMap3d\(\),/);
});

test('after Undo the keyboard is on the status line, not on another profile’s button', async (t) => {
  const f = await fixture(t), part = await f.open();
  await f.press(part, 'Use Gaming computer');
  part.querySelector('#profile-undo').focus();
  await f.press(part, 'Undo the last profile change');
  assert.ok(document.activeElement === part.querySelector('[role="status"]'), 'focus on ' + document.activeElement.textContent);
  assert.equal(document.activeElement.getAttribute('tabindex'), '-1');
});

test('the result is written into the status line that was already there', async (t) => {
  const f = await fixture(t), part = await f.open(), status = part.querySelector('[role="status"]');
  await f.press(part, 'Use Ultra low power');
  assert.ok(part.querySelector('[role="status"]') === status, 'the status line was replaced');
  assert.match(status.textContent, /Ultra low power is set/);
});

test('the result goes away on the next change and does not come back when the panel is reopened', async (t) => {
  const f = await fixture(t), part = await f.open(), said = () => part.querySelector('[role="status"]').textContent;
  await f.press(part, 'Use Ultra low power');
  const select = part.querySelector('select');
  select.querySelector('option[value="3"]').selected = true;
  select.dispatchEvent(new f.window.Event('change'));
  await idle();
  assert.equal(said(), '');
  await f.press(part, 'Use Ultra low power');
  await f.call('displaySet', { effects: 'balanced' });
  await part.refresh(); await idle();
  assert.equal(said(), '');
  await f.press(part, 'Use Ultra low power');
  document.body.replaceChildren();
  assert.equal((await f.open()).querySelector('[role="status"]').textContent, '');
});

test('changes are said in the names the page shows, which for the city are the renderer’s', async (t) => {
  const f = await fixture(t), part = await f.open();
  await f.press(part, 'Use Cinematic');
  assert.match(part.querySelector('[role="status"]').textContent, /Colony map: Flat to 3D\. City graphics: Automatic to Cinematic\./);
  assert.deepEqual(VALUE_LABELS.preset, { auto: AUTO_LABEL, ...Object.fromEntries(Object.values(PRESETS).map((p) => [p.id, p.label])), flat: '2D map (lightest)' });
});

// A stand-in for the bench's window: saved settings reach the page only when it is loaded again.
function fakePage(layer = {}) {
  const page = { html: { effects: 'full' }, saved: 'full', body: { map3d: 'off' }, layer };
  const run = (fn, arg) => {
    Object.assign(globalThis, { window: { mall: { call: async () => { page.saved = 'low'; } } },
      document: { documentElement: { dataset: page.html }, body: { dataset: page.body }, getElementById: () => ({ dataset: page.layer }) } });
    return fn(arg);
  };
  return Object.assign(page, { evaluate: async (fn, arg) => run(fn, arg), waitForTimeout: async () => {},
    reload: async () => { page.html.effects = page.saved; },
    waitForFunction: async (fn, arg) => { for (let i = 0; i < 3; i++) { if (run(fn, arg)) return; page.tick?.(); } throw Object.assign(Error('timed out'), { name: 'TimeoutError' }); } });
}

test('the bench loads the page again so the profile’s effects are in the window it measures', async (t) => {
  keepGlobals(t, 'window', 'document');
  assert.deepEqual(await bench.applyProfile(fakePage(), { id: 'ultra-low-power', display: { effects: 'low' } }), { effects: 'low', map3d: 'off' });
});

test('the bench reads an automatic look only once it is made', async (t) => {
  keepGlobals(t, 'window', 'document');
  const page = fakePage({ preset: 'ps2', look: 'making' });
  page.tick = () => Object.assign(page.layer, { preset: 'cine', look: 'fine' });
  assert.equal(await bench.settledPreset(page), 'cine');
  assert.equal(await bench.settledPreset(fakePage({ preset: 'ps2', look: 'making' })), null);
});

test('bench-city.js applies a profile and reads the look through the tested helpers', () => {
  const bench = fs.readFileSync(new URL('../scripts/bench-city.js', import.meta.url), 'utf8');
  assert.match(bench, /await applyProfile\(p, PROFILE\)/);
  assert.match(bench, /await settledPreset\(p\)/);
});

test('refresh drops an Undo notice even when the settings were and stay custom', async (t) => {
  const f = await fixture(t);
  await f.call('displaySet', { effects: 'balanced' });
  const part = await f.open(), said = () => part.querySelector('[role="status"]').textContent;
  await f.press(part, 'Use Gaming computer');
  await f.press(part, 'Undo the last profile change');
  assert.match(part.textContent, /Your settings are custom/);
  assert.match(said(), /undone/);
  await f.call('displaySet', { effects: 'low' });
  await part.refresh(); await idle();
  assert.equal(said(), '');
});

test('a profile that safe mode held in part is not called set', async (t) => {
  const { open, press } = await fixture(t, { safe: true });
  const part = await open();
  await press(part, 'Use Gaming computer');
  const said = part.querySelector('#profile-status').textContent;
  assert.match(said, /^Gaming computer is set, except for the city’s graphics\. .*City graphics: not changed/);
});
