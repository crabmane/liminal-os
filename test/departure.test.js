'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Departure, DEADLINE_MS } = require('../src/desktop/departure');

function desk(over = {}) {
  const log = [], timers = [];
  const departure = new Departure({
    enabled: () => true,
    read: { running: () => 1, approvals: () => 2, night: () => 0 },
    quit: () => log.push('quit'), force: () => log.push('force'),
    setTimer: (fn, ms) => { timers.push({ fn, ms, set: true }); return timers.length - 1; },
    clearTimer: (id) => { timers[id].set = false; },
    ...over,
  });
  return { departure, log, timers };
}

test('ending a shift with the scene off closes the app at once', () => {
  const { departure, log, timers } = desk({ enabled: () => false });
  assert.deepEqual(departure.start(), { playing: false, lines: [] });
  assert.deepEqual(log, ['quit']);
  assert.equal(timers.length, 0);
  assert.equal(departure.pending, false);
});

test('one departure is pending at a time, with one five second deadline', () => {
  const { departure, log, timers } = desk();
  const first = departure.start();
  assert.equal(departure.start(), first, 'a second press joins the first');
  assert.deepEqual(timers.map((t) => t.ms), [5000]);
  assert.equal(DEADLINE_MS, 5000);
  assert.deepEqual(log, [], 'nothing has quit yet');
  timers[0].fn();
  assert.deepEqual(log, ['force'], 'the deadline does not ask the window');
});

test('quit now needs a departure that was started and keeps the deadline until the app is leaving', () => {
  const { departure, log, timers } = desk();
  assert.throws(() => departure.now(), /No departure is under way/);
  departure.summary();
  assert.throws(() => departure.now(), /No departure is under way/, 'a replay only reads the summary');
  departure.start();
  assert.deepEqual(departure.now(), { quitting: true });
  assert.deepEqual(log, ['quit']);
  assert.equal(timers[0].set, true, 'a quit that hangs still meets the deadline');
  departure.leaving();
  assert.equal(timers[0].set, false);
  assert.equal(departure.pending, false);
  departure.leaving();
});

test('counts say what they are, and one that cannot be read is left out', () => {
  assert.deepEqual(desk().departure.summary().lines, [
    'Tasks running in this app: 1. They stop when it closes.',
    'Approvals waiting in this world: 2.',
    'Night shifts queued: 0.',
  ]);
  const { departure, timers } = desk({ read: { running: () => { throw Error('database is locked'); }, approvals: () => undefined, night: () => 3 } });
  assert.deepEqual(departure.start().lines, ['Night shifts queued: 3. They run only while LIMINAL OS is open.']);
  assert.equal(timers[0].set, true);
  assert.deepEqual(desk({ read: { running: () => -1, approvals: () => 1.5, night: () => NaN } }).departure.summary().lines, []);
});

test('the deadline is already set while the counts are being read', () => {
  let during = null;
  const kit = desk({ read: { night: () => { during = kit.timers.length; return 0; } } });
  kit.departure.start();
  assert.equal(during, 1);
});
