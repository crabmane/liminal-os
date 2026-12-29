import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals, useDocument } from './dom.mjs';
import display from '../src/core/display.js';
import { applyDisplay } from '../src/ui/comfort.mjs';
import { drawMap, ROOMS, still } from '../src/ui/map.mjs';
import { drawColony } from '../src/ui/colony-map.mjs';

test('low power is a launch choice, even across saves and full display updates', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-pi-display-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const saved = display.save(dir, { motion: 'full', effects: 'balanced', lighting: 'day', scale: 125, gpu: 'off', map: '3d' });
  const active = display.forSession(saved, true);
  assert.deepEqual(active, { ...saved, motion: 'reduce', effects: 'low', lighting: 'night', map: 'flat', lowPower: true });
  assert.equal(saved.effects, 'balanced');
  const update = { ...active, idleMinutes: 10, desktopPins: ['hr'] };
  display.save(dir, display.merge(saved, update, true));
  const next = display.load(dir);
  assert.deepEqual(display.forSession(next, false), { ...saved, idleMinutes: 10, desktopPins: ['hr'] });
  assert.equal(display.forSession(next, true).lighting, 'night');
  assert.deepEqual([display.forSession(next, true).map, display.forSession(next, false).map], ['flat', '3d'], 'the 3D map waits for a normal launch');
  assert.equal(display.merge(next, { lowPower: true }).lowPower, undefined);
});

test('low power avoids building hidden SVG layers without dropping map controls', t => {
  const { document, Event } = parseHTML('<html><body></body></html>');
  useDocument(t, document);
  t.after(() => applyDisplay(display.normalize()));
  function draw(power) {
    applyDisplay(display.forSession(display.normalize({ motion: 'full' }), power));
    const colony = document.createElement('svg'), local = document.createElement('svg'), clicks = [];
    drawColony(colony, { onDistrict: id => clicks.push(id) });
    drawMap(local, ROOMS.atrium.at, 'atrium', {}, (_, room) => clicks.push(room));
    assert.equal(colony.querySelectorAll('.district').length, 12);
    assert.equal(local.querySelectorAll('[data-tile]').length, 144);
    colony.querySelector('.district[data-district="archive"]').dispatchEvent(new Event('click'));
    local.querySelector('[data-tile="11:8"]').dispatchEvent(new Event('click'));
    assert.deepEqual(clicks, ['archive', 'passage']);
    for (const name of ['night-light','dust-motes','floor-glint']) {
      assert.equal(!!local.querySelector('[data-scenery="' + name + '"]'), !power);
    }
    for (const name of ['stars','clouds']) {
      assert.equal(!!colony.querySelector('[data-colony="' + name + '"]'), !power);
    }
    assert.equal(still(), power);
    return [colony, local].map(map => map.querySelectorAll('*').length);
  }
  const normal = draw(false), reduced = draw(true);
  t.diagnostic(JSON.stringify({ normal, reduced }));
  assert.ok(reduced.every((count, i) => count < normal[i]));
});

async function station(t, label) {
  keepGlobals(t, 'window', 'document', 'setInterval');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  t.after(() => applyDisplay(display.normalize()));
  const timers = new Map(), calls = [];
  globalThis.setInterval = (fn, delay) => {
    timers.set(delay, fn);
    return { unref() {} };
  };
  window.mall = { call: async name => {
    calls.push(name);
    if (name === 'displayGet') return { prefs: display.forSession(display.normalize(), true) };
    if (name === 'summary') return { worldId: 'w', worldLabel: 'Test', projects: [{ id: 'p', label: 'Project' }],
      receipts: [], events: [], jobs: [], paused: false };
    if (name === 'staffSummary') return { profiles: [], sessions: [] };
    if (name === 'colonySummary') return null;
    throw Error('Unavailable in this fixture: ' + name);
  }};
  await import('../src/ui/app.mjs?pi-' + label);
  await new Promise(resolve => setImmediate(resolve));
  calls.length = 0;
  return { window, timers, calls, get: id => document.getElementById(id) };
}

test('low power defers periodic colony reads and clock updates until the map is visible again', async t => {
  const { window, timers, calls, get } = await station(t, 'covered');
  const clock = get('station-clock-value'), court = get('idle-court');
  const poll = timers.get(15000), tick = timers.get(1000);
  const visibility = hidden => {
    document.hidden = hidden;
    document.dispatchEvent(new window.Event('visibilitychange'));
  };
  for (const cover of ['hidden', 'court']) {
    if (cover === 'hidden') visibility(true);
    else court.open = true;
    clock.textContent = 'covered';
    tick();
    for (let i = 0; i < 20; i++) poll();
    assert.equal(clock.textContent, 'covered');
    assert.deepEqual(calls, []);
    if (cover === 'hidden') visibility(false);
    else {
      court.open = false;
      court.dispatchEvent(new window.Event('close'));
    }
    visibility(false);
    await new Promise(resolve => setImmediate(resolve));
    assert.notEqual(clock.textContent, 'covered');
    assert.deepEqual(calls.splice(0), ['colonySummary', 'harnessState', 'staffSummary']);
  }
  applyDisplay(display.normalize());
  visibility(true);
  poll();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(calls.includes('colonySummary'), 'normal mode keeps its existing cadence');
});

test('still transit wakes at stops, catches up after a delay and cancels on early arrival', async t => {
  const { window, timers, get } = await station(t, 'ride');
  keepGlobals(t, 'performance', 'setTimeout', 'clearTimeout');
  let now = 0, alarm;
  const timeout = globalThis.setTimeout, cancel = globalThis.clearTimeout;
  globalThis.performance = { now: () => now };
  globalThis.setTimeout = (fn, ms, ...args) => {
    if (fn.name !== 'tickRide') return timeout(fn, ms, ...args);
    assert.equal(alarm, undefined);
    return alarm = { fn, ms };
  };
  globalThis.clearTimeout = id => { if (id === alarm) alarm = undefined; else cancel(id); };
  const board = () => [...get('panel').querySelectorAll('button')].find(b => b.textContent === 'Board').click();
  get('district-strip').querySelector('[data-district="hypernet"]').click();
  const pick = get('ride-to');
  for (const option of pick.querySelectorAll('option')) {
    if (option.getAttribute('value') === 'observatory') option.setAttribute('selected', '');
    else option.removeAttribute('selected');
  }
  pick.dispatchEvent(new window.Event('change', { bubbles: true }));
  board();
  assert.ok(!timers.has(40));
  assert.equal(alarm.ms, 700);
  const fire = alarm.fn;
  alarm = undefined;
  now = 1500;
  fire();
  assert.equal(alarm.ms, 600);
  assert.match(get('ride-status').textContent, /Engineering District to 05 The Observatory/);
  get('ride-arrive').click();
  assert.equal(alarm, undefined);
  assert.match(get('notice').textContent, /Arrived at 05 The Observatory/);
});
