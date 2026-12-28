import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createArrival } from '../src/ui/cinematic.mjs';
import { framing, BOARD } from '../src/ui/departure-scene.mjs';

const idle = async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
const MARKUP = '<html><body><section id="cinematic-overlay" hidden><h1 data-cinematic-title></h1><p data-cinematic-copy></p><p data-cinematic-status></p><div data-cinematic-actions></div></section><header class="mast"></header><main class="station"><button id="end">End</button><div id="mall-map"></div></main><footer class="hud"></footer></body></html>';

// The page with a clock the test moves by hand, and a main process that only records what it is asked.
async function page(t, { prefs = {}, dataset = {}, lines = ['Tasks running in this app: 1. They stop when it closes.'], answers = {} } = {}) {
  const { document, window } = parseHTML(MARKUP);
  const kept = ['document', 'innerWidth', 'innerHeight', 'matchMedia'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  Object.assign(globalThis, { document, innerWidth: 1280, innerHeight: 720, matchMedia: () => ({ matches: false }) });
  t.after(() => { for (const [name, was] of kept) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  Object.assign(document.documentElement.dataset, dataset);
  for (const el of document.querySelectorAll('.mast, .station, .hud')) el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 200 });
  const calls = [], said = [];
  const arrival = createArrival({
    call: async (name) => {
      calls.push(name);
      if (answers[name]) return answers[name]();
      if (name === 'cinematicGet') return { closing: true, ...prefs };
      if (name === 'departureStart') return { playing: true, lines };
      if (name === 'departureSummary') return { lines };
      return { quitting: true };
    },
    summary: () => ({}), openPanel: () => {}, say: (line) => said.push(line),
  });
  const overlay = document.querySelector('#cinematic-overlay');
  return {
    arrival, calls, said, overlay, document,
    phase: () => overlay.querySelector('.departure-stage')?.dataset.phase,
    press: (name) => [...overlay.querySelectorAll('button')].find((b) => b.textContent === name).click(),
    key: (key) => { const e = new window.Event('keydown', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'key', { value: key }); overlay.dispatchEvent(e); },
    pass: async (ms) => { t.mock.timers.tick(ms); await idle(); },
  };
}

test('ending a shift plays four seconds over the real workspace, then asks the main process to quit', async (t) => {
  const p = await page(t);
  p.arrival.endShift(); await idle();
  assert.equal(p.phase(), 'back');
  assert.equal(p.overlay.dataset.mode, 'departure');
  assert.ok(p.document.querySelector('main').hasAttribute('inert'));
  assert.match(p.document.querySelector('main').style.transform, /scale\(0\.\d+\)/, 'the live view itself draws back');
  const status = p.overlay.querySelector('[data-cinematic-status]').textContent;
  assert.match(status, /^REAL STATUS · Tasks running in this app: 1\. They stop when it closes\. Text you typed but did not save is not kept\.$/);
  assert.match(p.overlay.querySelector('[data-cinematic-copy]').textContent, /Fictional atmosphere\.$/);
  p.arrival.endShift(); await idle();
  assert.equal(p.calls.filter((name) => name === 'departureStart').length, 1, 'a second press starts nothing');
  await p.pass(2000);
  assert.equal(p.phase(), 'dark');
  assert.equal(p.calls.includes('departureQuit'), false);
  await p.pass(2000);
  assert.equal(p.calls.at(-1), 'departureQuit');
  assert.equal(p.arrival.active(), true, 'the last frame stays until the window goes');
});

test('quit now and Escape leave at once', async (t) => {
  for (const act of [(p) => p.press('Quit now'), (p) => p.key('Escape')]) {
    const p = await page(t);
    p.arrival.endShift(); await idle();
    act(p); await idle();
    assert.equal(p.calls.at(-1), 'departureQuit');
    t.mock.timers.reset();
  }
});

test('a replay never asks to quit, and gives the workspace and the focus back once', async (t) => {
  const p = await page(t);
  const main = p.document.querySelector('main');
  main.style.transform = 'none';
  p.arrival.replayDeparture(); await idle();
  assert.match(p.overlay.querySelector('[data-cinematic-status]').textContent, /This is a replay\. Nothing will close\.$/);
  await p.pass(2000); await p.pass(2000);
  assert.equal(p.arrival.active(), false);
  assert.equal(main.style.transform, 'none');
  assert.equal(main.hasAttribute('inert'), false);
  assert.equal(p.overlay.querySelector('.departure-stage'), null);
  assert.deepEqual(p.said, ['Departure replay finished. Nothing was closed.']);
  // Closed half way, then played again: the first run's timers do not reach the second.
  p.arrival.replayDeparture(); await idle();
  await p.pass(1500); p.key('Escape'); await idle();
  assert.equal(p.arrival.active(), false);
  p.arrival.replayDeparture(); await idle();
  await p.pass(1500);
  assert.equal(p.phase(), 'back');
  p.press('Close replay'); await idle(); await p.pass(5000);
  assert.equal(p.arrival.active(), false);
  assert.equal(p.said.length, 1);
  assert.equal(p.calls.some((name) => ['departureStart', 'departureQuit', 'cinematicSet'].includes(name)), false);
});

test('one still picture is shown when movement is unwanted', async (t) => {
  for (const options of [{ prefs: { shortened: true } }, { prefs: { reducedMotion: true } }, { dataset: { motion: 'reduce' } }, { dataset: { effects: 'low' } }]) {
    const p = await page(t, options);
    p.arrival.endShift(); await idle();
    assert.equal(p.phase(), 'still', JSON.stringify(options));
    assert.ok(!p.document.querySelector('main').style.transform, 'nothing moves');
    await p.pass(3000);
    assert.equal(p.calls.at(-1), 'departureQuit');
    t.mock.timers.reset();
  }
});

test('a scene that cannot be drawn, or choices that cannot be read, do not hold the app open', async (t) => {
  const broken = await page(t);
  broken.document.querySelector('main').getBoundingClientRect = () => { throw Error('no layout'); };
  broken.arrival.endShift(); await idle();
  assert.equal(broken.calls.at(-1), 'departureQuit');
  t.mock.timers.reset();
  const unread = await page(t, { answers: { cinematicGet: () => { throw Error('unreadable'); } } });
  unread.arrival.endShift(); await idle(); await unread.pass(2000); await unread.pass(2000);
  assert.equal(unread.calls.at(-1), 'departureQuit');
});

test('with the scene off nothing is drawn, and a refused start says how to leave', async (t) => {
  const off = await page(t, { answers: { departureStart: () => ({ playing: false, lines: [] }) } });
  off.arrival.endShift(); await idle();
  assert.equal(off.arrival.active(), false);
  assert.deepEqual(off.calls, ['departureStart']);
  t.mock.timers.reset();
  const refused = await page(t, { answers: { departureStart: () => { throw Error('busy'); } } });
  refused.arrival.endShift(); await idle();
  assert.equal(refused.arrival.active(), false);
  assert.match(refused.said[0], /Close the window to leave now\./);
});

test('the first frame is the workspace itself: the board covers the window at every size', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080], [900, 900], [600, 1100], [2560, 1080]]) {
    const at = framing(w, h), unit = Math.max(w / 320, h / 180);
    assert.ok(BOARD.w * unit * at.zoom >= w - 1e-6 && BOARD.h * unit * at.zoom >= h - 1e-6, `${w}x${h}`);
    assert.ok(at.x > 0 && at.x < w && at.y > 0 && at.y < h);
  }
});
