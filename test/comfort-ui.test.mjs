import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { applyDisplay, playCue, cueFor, CUE_NAMES, lightAt } from '../src/ui/comfort.mjs';

const require = createRequire(import.meta.url);
const display = require('../src/core/display.js');
const { tempDir } = require('./tempdir.js');

// A pretend AudioContext that records the tones asked of it. The page keeps the first one it makes,
// so both tests share one list.
const played = [];
function fakeAudio() {
  return class {
    constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    createGain() { const ramp = () => {}; return { gain: { setValueAtTime: ramp, exponentialRampToValueAtTime: ramp }, connect: (to) => to }; }
    createOscillator() {
      const osc = { type: '', frequency: { value: 0 }, connect: (to) => to, start: () => played.push([osc.type, osc.frequency.value]), stop: () => {} };
      return osc;
    }
  };
}

test('sound cues: which events call for one, and nothing plays unless sound is on', (t) => {
  keepGlobals(t, 'AudioContext');
  assert.equal(cueFor({ type: 'approval.requested' }), 'approval');
  assert.equal(cueFor({ type: 'task.state', data: { status: 'done' } }), 'done');
  assert.equal(cueFor({ type: 'task.state', data: { status: 'failed' } }), 'failed');
  assert.equal(cueFor({ type: 'task.state', data: { status: 'running' } }), null);
  assert.equal(cueFor({ type: 'tool.call' }), null);
  assert.equal(cueFor(null), null);
  assert.deepEqual([...CUE_NAMES].sort(), [...display.CUES].sort(), 'the window and the saved choices name the same cues');

  delete globalThis.AudioContext;
  applyDisplay(display.normalize({ sound: { on: true, volume: 60 } }));
  assert.equal(playCue('done', { now: 1e6 }), false, 'no audio output: nothing, and no error');

  globalThis.AudioContext = fakeAudio();
  applyDisplay(display.normalize({ sound: { on: false, volume: 60 } }));
  assert.equal(playCue('approval', { now: 2e6 }), false, 'sound off');
  assert.equal(played.length, 0);
  assert.equal(playCue('done', { force: true, now: 2e6 }), true, 'the test button plays even with sound off');
  assert.deepEqual(played.map(([w]) => w), ['sine', 'sine', 'sine']);

  played.length = 0;
  applyDisplay(display.normalize({ sound: { on: true, volume: 60, failed: false } }));
  assert.equal(playCue('failed', { now: 3e6 }), false, 'a cue turned off stays quiet');
  assert.equal(playCue('approval', { now: 3e6 }), true);
  assert.deepEqual(played, [['triangle', 659.3], ['triangle', 880]]);
  assert.equal(playCue('done', { now: 3e6 + 300 }), false, 'a burst of events makes one sound');
  assert.equal(playCue('done', { now: 3e6 + 1300 }), true);
  applyDisplay(display.normalize({ sound: { on: true, volume: 0 } }));
  assert.equal(playCue('done', { now: 4e6 }), false, 'volume 0 plays nothing');
  applyDisplay(display.normalize());
});

test('a fresh profile makes no sound until it is chosen, and each kind of cue can be silenced alone', (t) => {
  keepGlobals(t, 'AudioContext');
  globalThis.AudioContext = fakeAudio();
  const fresh = display.load(tempDir('liminal-sound-'));
  assert.equal(fresh.sound.on, false);
  applyDisplay(fresh);
  CUE_NAMES.forEach((cue, i) => assert.equal(playCue(cue, { now: 1e7 + i * 5000 }), false, cue + ' before anything was chosen'));
  CUE_NAMES.forEach((silenced, i) => {
    applyDisplay(display.merge(fresh, { sound: { on: true, [silenced]: false } }));
    CUE_NAMES.forEach((cue, j) => assert.equal(playCue(cue, { now: 2e7 + i * 50000 + j * 5000 }), cue !== silenced, cue + ' with ' + silenced + ' silenced'));
  });
  applyDisplay(display.normalize());
});

test('lighting uses local wall-clock phase boundaries', () => {
  for (const [hour, minute, expected] of [[0,0,'night'],[5,59,'night'],[6,0,'dawn'],[6,59,'dawn'],
    [7,0,'day'],[17,59,'day'],[18,0,'dusk'],[19,59,'dusk'],[20,0,'night']]) {
    assert.equal(lightAt(new Date(2026, 11, 16, hour, minute)), expected);
  }
});

// The panel from the window: open it from Station tools, change choices, see the page follow them and
// each change saved; then the keys: ? opens the keyboard list, Escape closes the panel, F6 moves on.
test('Comfort and display: choices apply at once and are saved; ? Escape and F6 work', async (t) => {
  keepGlobals(t, 'window', 'document', 'AudioContext', 'Date');
  const RealDate = Date;
  let now = new RealDate(2026, 11, 16, 5, 59, 59);
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now.getTime()])); }
    static now() { return now.getTime(); }
  };
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let focused = null;
  window.Element.prototype.focus = function () { focused = this; };
  Object.defineProperty(window.document, 'activeElement', { configurable: true, get: () => focused });
  globalThis.AudioContext = fakeAudio();

  let prefs = display.normalize({ motion: 'reduce', lighting: 'dusk' });
  const sets = [];
  let listener = () => {};
  const view = () => ({ prefs, gpu: { drawing: true, byEnv: false, restart: prefs.gpu === 'off' } });
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (name === 'displayGet') return view();
      if (name === 'presenceGet') return { prefs: { on: false, world: false }, available: false, state: 'off', code: 0, preview: { plain: ['a'], world: ['b'] } };
      if (name === 'displaySet') { sets.push(args[0]); prefs = display.merge(prefs, args[0]); return view(); }
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  const originalInterval = globalThis.setInterval;
  let clockTick;
  globalThis.setInterval = (fn, ms, ...args) => {
    if (ms === 1000) { clockTick = fn; return { unref() {} }; }
    return originalInterval(fn, ms, ...args);
  };
  try { await import('../src/ui/app.mjs?comfort'); }
  finally { globalThis.setInterval = originalInterval; }
  const root = window.document.documentElement.dataset;
  const panel = window.document.getElementById('panel');
  const until = async (ok, label) => { for (let i = 0; i < 400; i++) { const v = ok(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const btn = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text);
  const press = (key, shiftKey = false) => {
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'key', { value: key }); Object.defineProperty(e, 'shiftKey', { value: shiftKey });
    window.dispatchEvent(e);
  };
  const pick = async (id, on = true) => {
    const input = panel.querySelector('#' + id);
    input.checked = on;
    const before = sets.length;
    input.dispatchEvent(new window.Event('change'));
    await until(() => sets.length > before, id);
    await new Promise((r) => setTimeout(r, 0)); // the saved answer is applied a moment later
  };

  await until(() => btn('Comfort and display'), 'station tools');
  assert.equal(root.motion, 'reduce', 'saved choices are applied before the first draw');
  assert.equal(root.lighting, 'dusk');
  assert.equal(root.effects, 'full');

  btn('Comfort and display').click();
  await until(() => panel.querySelector('.settings'), 'panel opened');
  assert.match(panel.textContent, /^Comfort and display/);
  assert.ok(panel.querySelector('#display-motion-reduce').hasAttribute('checked'), 'the saved choice is marked');
  assert.ok(panel.querySelector('#display-lighting-dusk').hasAttribute('checked'));
  assert.equal(panel.querySelector('#display-motion-full').hasAttribute('checked'), false);
  const shown = panel.querySelector('.settings');

  assert.ok(panel.querySelector('#display-idleMinutes-5').hasAttribute('checked'));
  assert.ok(btn('Preview Palm Court'));
  assert.ok(btn('Preview black screen'));
  assert.ok(panel.querySelector('#display-oledMinutes-0').hasAttribute('checked'));
  await pick('display-oledMinutes-1');
  assert.deepEqual(sets.at(-1), { oledMinutes: 1 });
  assert.equal(root.oled, 'on');
  await pick('display-oledMinutes-0');
  assert.equal(root.oled, undefined);
  await pick('display-idleMinutes-3');
  assert.deepEqual(sets.at(-1), { idleMinutes: 3 });
  await pick('display-effects-low');
  assert.deepEqual(sets.at(-1), { effects: 'low' });
  assert.equal(root.effects, 'low', 'the page follows the choice at once');
  await pick('display-lighting-day');
  assert.equal(root.lighting, 'day');
  await pick('display-scale-125');
  assert.deepEqual(sets.at(-1), { scale: 125 });
  await pick('display-sound-on');
  assert.deepEqual(sets.at(-1), { sound: { on: true } });
  await pick('display-sound-failed', false);
  assert.deepEqual(sets.at(-1), { sound: { failed: false } });
  await pick('display-map-3d');
  assert.deepEqual(sets.at(-1), { map: '3d' });
  await pick('display-gpu-off');
  assert.deepEqual(sets.at(-1), { gpu: 'off' });
  assert.match(panel.textContent, /takes effect the next time the app starts/);
  assert.equal(panel.querySelector('.settings'), shown, 'the panel is not redrawn, so focus stays put');
  assert.deepEqual({ ...prefs, sound: undefined }, { motion: 'reduce', effects: 'low', lighting: 'day', scale: 125, gpu: 'off', map: '3d', sound: undefined, desktopPins: [], idleMinutes: 3, oledMinutes: 0 });

  // The seconds, lighting and resume path share the same live local clock.
  const face = window.document.getElementById('station-clock-value');
  const local = () => now.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'});
  assert.equal(face.textContent, local());
  now = new RealDate(2026, 11, 16, 6, 0, 0);
  clockTick();
  assert.equal(face.textContent, local());
  assert.equal(root.lighting, 'day', 'the override keeps the map bright');
  await pick('display-lighting-local');
  assert.equal(prefs.lighting, 'local');
  assert.equal(root.lighting, 'dawn');
  now = new RealDate(2026, 11, 16, 20, 15, 38);
  window.dispatchEvent(new window.Event('focus'));
  assert.equal(face.textContent, local(), 'focus catches up immediately after time jumps');
  assert.equal(root.lighting, 'night', 'resume also catches up map lighting');
  now = new RealDate(2026, 11, 17, 12, 8, 9);
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(face.textContent, local());
  assert.equal(root.lighting, 'day');
  assert.equal(panel.querySelector('.settings'), shown, 'clock ticks do not rebuild the panel');

  // Harness events make the cues the user left on.
  played.length = 0;
  listener({ worldId: 'w1', event: { id: 1, at: Date.now(), type: 'approval.requested', data: {} } });
  assert.deepEqual(played.map(([w]) => w), ['triangle', 'triangle'], 'approval cue');
  played.length = 0;
  listener({ worldId: 'w1', event: { id: 2, at: Date.now() + 5000, type: 'task.state', data: { status: 'failed' } } });
  listener({ worldId: 'other', event: { id: 3, at: Date.now(), type: 'approval.requested', data: {} } });
  assert.equal(played.length, 0, 'a cue turned off, and another world, stay quiet');

  // Escape closes the panel; ? opens it again at the keyboard list.
  press('Escape');
  await until(() => !panel.querySelector('.settings'), 'Escape closed the panel');
  press('?');
  await until(() => panel.querySelector('.settings') && focused?.id === 'keyboard-help', '? opened the keyboard list');
  assert.match(panel.querySelector('dl.keys').textContent, /F6.*Escape/s);
  assert.match(panel.querySelector('dl.keys').textContent, /colony map and the local view.*1 to 4.*show or hide a layer/s, 'the colony map keys are listed');
  assert.match(panel.querySelector('dl.keys').textContent, /T.*ride picker of the selected district/s, 'and the transit key');

  // F6 walks the regions: map, colonists (none here, so skipped), directory, console; Shift+F6 goes back.
  // On the colony map the directory is the district quick reference; on the local floor it is the station directory.
  focused = null;
  press('F6');
  assert.equal(focused?.id, 'mall-map', 'F6 starts at the map');
  assert.equal(focused.getAttribute('tabindex'), '0', 'the map can take focus');
  press('F6');
  assert.ok(window.document.getElementById('district-strip').contains(focused), 'then the district directory');
  press('F6');
  assert.ok(window.document.getElementById('desk').contains(focused), 'then the console');
  press('F6', true);
  assert.ok(window.document.getElementById('district-strip').contains(focused), 'Shift+F6 goes back');
  press('c');
  assert.equal(window.document.getElementById('mall-map').dataset.mode, 'local', 'C switches to the local floor');
  focused = null;
  press('F6'); press('F6');
  assert.ok(window.document.getElementById('directory').contains(focused), 'where the directory is the station directory');
  press('c');
  assert.equal(window.document.getElementById('mall-map').dataset.mode, 'colony', 'and C switches back');
  applyDisplay(display.normalize());
});
