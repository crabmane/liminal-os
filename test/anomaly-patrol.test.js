'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createPatrol } = require('../src/core/anomaly-patrol');

const BASELINE = {
  'config.theme': 'classic',
  'cron.daily-song.lastFired': '2026-12-26T08:00:00Z',
  'service.radio': 'up',
  'service.mall': 'up',
};

test('observe: identical snapshot and baseline produce no anomalies', () => {
  const patrol = createPatrol();
  assert.deepEqual(patrol.observe({ ...BASELINE }, BASELINE), []);
  assert.deepEqual(patrol.observe({}, {}), []);
});

test('observe: diffs changed, missing, and appeared keys, sorted by key', () => {
  const patrol = createPatrol();
  const snapshot = {
    'config.theme': 'neon', // changed
    'service.radio': 'up', // unchanged
    'service.mall': 'down', // changed
    'debug.flag': true, // appeared
    // cron.daily-song.lastFired absent -> missing
  };
  assert.deepEqual(patrol.observe(snapshot, BASELINE), [
    { key: 'config.theme', expected: 'classic', actual: 'neon', kind: 'changed' },
    {
      key: 'cron.daily-song.lastFired',
      expected: '2026-12-26T08:00:00Z',
      actual: undefined,
      kind: 'missing',
    },
    { key: 'debug.flag', expected: undefined, actual: true, kind: 'appeared' },
    { key: 'service.mall', expected: 'up', actual: 'down', kind: 'changed' },
  ]);
});

test('observe: a present-but-undefined value is changed/appeared, not missing', () => {
  const patrol = createPatrol();
  assert.deepEqual(patrol.observe({ a: undefined }, { a: 1 }), [
    { key: 'a', expected: 1, actual: undefined, kind: 'changed' },
  ]);
  assert.deepEqual(patrol.observe({ a: undefined }, {}), [
    { key: 'a', expected: undefined, actual: undefined, kind: 'appeared' },
  ]);
});

test('observe: does not mutate its inputs and compares nested values deeply', () => {
  const patrol = createPatrol();
  const snapshot = { limits: { max: 5 }, name: 'mall' };
  const baseline = { limits: { max: 5 }, name: 'mall' };
  assert.deepEqual(patrol.observe(snapshot, baseline), []);

  const changed = patrol.observe({ limits: { max: 6 } }, baseline);
  assert.equal(changed.length, 2); // limits changed, name missing
  changed[0].actual.max = 999; // mutating the anomaly must not reach the input
  assert.equal(snapshot.limits.max, 5);
  assert.deepEqual(baseline, { limits: { max: 5 }, name: 'mall' });
});

test('observe: rejects non-object state maps', () => {
  const patrol = createPatrol();
  for (const bad of [null, undefined, [], 'state', 42]) {
    assert.throws(() => patrol.observe(bad, {}), TypeError);
    assert.throws(() => patrol.observe({}, bad), TypeError);
  }
});

test('round: the four call/anomaly combinations judge correctly', () => {
  const patrol = createPatrol();
  const anomaly = [{ key: 'service.mall', expected: 'up', actual: 'down', kind: 'changed' }];

  let result = patrol.round({ anomalies: [], playerCall: 'proceed' });
  assert.equal(result.correct, true);
  assert.equal(result.outcome, 'correct');
  assert.equal(result.reason, 'clean-proceed');
  assert.equal(result.streak, 1);

  result = patrol.round({ anomalies: anomaly, playerCall: 'turn-back' });
  assert.equal(result.correct, true);
  assert.equal(result.reason, 'anomaly-caught');
  assert.deepEqual(result.anomalyKeys, ['service.mall']);
  assert.equal(result.streak, 2);

  result = patrol.round({ anomalies: anomaly, playerCall: 'proceed' });
  assert.equal(result.correct, false);
  assert.equal(result.outcome, 'incorrect');
  assert.equal(result.reason, 'missed-anomaly');
  assert.equal(result.streak, 0); // wrong call resets the streak

  result = patrol.round({ anomalies: [], playerCall: 'turn-back' });
  assert.equal(result.correct, false);
  assert.equal(result.reason, 'false-alarm');
  assert.equal(result.streak, 0);

  assert.deepEqual(patrol.state(), { streak: 0, rounds: 4, correct: 2, escaped: false });
});

test('round: escaping takes requiredStreak correct calls in a row (default 8)', () => {
  const patrol = createPatrol();
  assert.equal(patrol.requiredStreak, 8);
  for (let i = 1; i <= 7; i += 1) {
    const result = patrol.round({ anomalies: [], playerCall: 'proceed' });
    assert.equal(result.streak, i);
    assert.equal(result.escaped, false);
  }
  const eighth = patrol.round({
    anomalies: [{ key: 'x', expected: 1, actual: 2, kind: 'changed' }],
    playerCall: 'turn-back',
  });
  assert.equal(eighth.streak, 8);
  assert.equal(eighth.escaped, true);
  assert.deepEqual(patrol.state(), { streak: 8, rounds: 8, correct: 8, escaped: true });
});

test('round: a wrong call just before escape resets the streak to zero', () => {
  const patrol = createPatrol({ requiredStreak: 3 });
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  const blown = patrol.round({ anomalies: [], playerCall: 'turn-back' });
  assert.equal(blown.streak, 0);
  assert.equal(blown.escaped, false);
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  assert.equal(patrol.state().escaped, false);
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  assert.deepEqual(patrol.state(), { streak: 3, rounds: 6, correct: 5, escaped: true });
});

test('round: escaped latches; later wrong calls reset streak but not escape', () => {
  const patrol = createPatrol({ requiredStreak: 2 });
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  assert.equal(patrol.state().escaped, true);
  const after = patrol.round({
    anomalies: [{ key: 'x', expected: 1, actual: 2, kind: 'changed' }],
    playerCall: 'proceed',
  });
  assert.equal(after.correct, false);
  assert.equal(after.streak, 0);
  assert.equal(after.escaped, true);
});

test('history: every round is audited with its anomaly keys', () => {
  const patrol = createPatrol({ requiredStreak: 5 });
  const anomalies = patrol.observe({ a: 2 }, { a: 1, b: 'gone' });
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  patrol.round({ anomalies, playerCall: 'proceed' }); // missed both anomalies

  const history = patrol.history();
  assert.equal(history.length, 2);
  assert.deepEqual(history[0], {
    round: 1,
    playerCall: 'proceed',
    correct: true,
    reason: 'clean-proceed',
    anomalyKeys: [],
    anomalies: [],
    streakAfter: 1,
    escapedAfter: false,
  });
  assert.equal(history[1].round, 2);
  assert.equal(history[1].correct, false);
  assert.equal(history[1].reason, 'missed-anomaly');
  assert.deepEqual(history[1].anomalyKeys, ['a', 'b']);
  assert.equal(history[1].anomalies[1].kind, 'missing');
  assert.equal(history[1].streakAfter, 0);

  // History is returned as copies; tampering does not rewrite the audit.
  history[1].anomalyKeys.push('forged');
  history[1].anomalies[0].actual = 'forged';
  assert.deepEqual(patrol.history()[1].anomalyKeys, ['a', 'b']);
  assert.equal(patrol.history()[1].anomalies[0].actual, 2);
});

test('reset: clears streak, counters, escape, and history', () => {
  const patrol = createPatrol({ requiredStreak: 1 });
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  assert.equal(patrol.state().escaped, true);
  assert.deepEqual(patrol.reset(), { streak: 0, rounds: 0, correct: 0, escaped: false });
  assert.deepEqual(patrol.history(), []);
  // The patrol is reusable after reset.
  patrol.round({ anomalies: [], playerCall: 'proceed' });
  assert.equal(patrol.state().escaped, true);
});

test('validation: bad requiredStreak, playerCall, and anomalies are rejected', () => {
  for (const bad of [0, -1, 2.5, '8', NaN]) {
    assert.throws(() => createPatrol({ requiredStreak: bad }), RangeError);
  }
  const patrol = createPatrol();
  assert.throws(() => patrol.round({ anomalies: [], playerCall: 'run' }), RangeError);
  assert.throws(() => patrol.round({ anomalies: [], playerCall: undefined }), RangeError);
  assert.throws(() => patrol.round({ anomalies: 'none', playerCall: 'proceed' }), TypeError);
  assert.throws(() => patrol.round({ anomalies: [{}], playerCall: 'proceed' }), TypeError);
  assert.throws(() => patrol.round(null), TypeError);
  // Rejected rounds leave no trace.
  assert.deepEqual(patrol.state(), { streak: 0, rounds: 0, correct: 0, escaped: false });
  assert.deepEqual(patrol.history(), []);
});

test('end-to-end: observe feeds round across a full escape', () => {
  const patrol = createPatrol({ requiredStreak: 3 });
  const clean = patrol.observe({ ...BASELINE }, BASELINE);
  patrol.round({ anomalies: clean, playerCall: 'proceed' });

  const drifted = { ...BASELINE, 'service.radio': 'down' };
  patrol.round({ anomalies: patrol.observe(drifted, BASELINE), playerCall: 'turn-back' });

  patrol.round({ anomalies: patrol.observe({ ...BASELINE }, BASELINE), playerCall: 'proceed' });
  assert.deepEqual(patrol.state(), { streak: 3, rounds: 3, correct: 3, escaped: true });
});

test('observe refuses unsupported, cyclic, hidden and non-finite values without invoking accessors/traps', () => {
  const patrol = createPatrol();
  const cycle = {}; cycle.self = cycle;
  const accessor = { get probe() { assert.fail('accessor executed'); } };
  const proxy = new Proxy({}, { ownKeys() { assert.fail('trap executed'); } });
  const hidden = {}; Object.defineProperty(hidden, 'secret', { value: 1 });
  const symbol = { [Symbol('not data')]: 1 };
  const extraArray = [1]; extraArray.extra = 2;
  for (const bad of [
    new Date(0), new Map(), new Set(), /pattern/, new Uint8Array([1]), Object.create({ inherited: true }),
    cycle, { nested: cycle }, { nested: () => 1 }, accessor, proxy, hidden, symbol,
    [1, , 2], extraArray, NaN, Infinity, 1n, Symbol('not data'),
  ]) {
    assert.throws(() => patrol.observe({ x: bad }, { x: bad }), /bounded plain data/);
    assert.throws(() => patrol.observe({ x: 1 }, { x: bad }), TypeError);
  }
  for (const disguised of [new Date(0), new Map([['state', 1]]), new Set([1]), new Uint8Array([1]), Promise.resolve(1), Object(1)]) {
    Object.setPrototypeOf(disguised, Object.prototype);
    assert.throws(() => patrol.observe({ x: disguised }, { x: {} }), /bounded plain data/);
    assert.throws(() => patrol.round({ anomalies: [{ key: 'x', expected: {}, actual: disguised, kind: 'changed' }], playerCall: 'turn-back' }), TypeError);
  }
  assert.throws(() => patrol.observe(new Date(0), new Date(1)), /flat object/);
  assert.throws(() => patrol.observe({ x: new Date(0) }, { x: new Date(1) }), TypeError);
  assert.throws(() => patrol.observe({ '': 1 }, {}), /empty state key/);
  assert.deepEqual(patrol.state(), { streak: 0, rounds: 0, correct: 0, escaped: false });
});

test('bounded observe output round-trips owned data, preserves undefined and safe __proto__ data', () => {
  const patrol = createPatrol();
  const shared = { nested: [undefined, null, { x: 2 }] };
  const snapshot = Object.create(null);
  snapshot.__proto__ = shared;
  snapshot.other = shared;
  const anomalies = patrol.observe(snapshot, {});
  assert.deepEqual(anomalies.map(a => a.key), ['__proto__', 'other']);
  assert.equal(Object.hasOwn(anomalies[0].actual.nested, 0), true);
  shared.nested[2].x = 99;
  assert.equal(anomalies[0].actual.nested[2].x, 2);
  const result = patrol.round({ playerCall: 'turn-back', anomalies });
  assert.equal(result.correct, true);
  anomalies[0].actual.nested[2].x = 123;
  assert.equal(patrol.history()[0].anomalies[0].actual.nested[2].x, 2);
  const p = patrol.history(); p[0].anomalies[0].actual.nested[2].x = 456;
  assert.equal(patrol.history()[0].anomalies[0].actual.nested[2].x, 2);
});

test('round refusal does not advance counters, latch escape, or append history after an existing valid round', () => {
  const patrol = createPatrol({ requiredStreak: 2 });
  patrol.round({ playerCall: 'proceed', anomalies: [] });
  const before = patrol.state();
  const history = patrol.history();
  const cycle = {}; cycle.self = cycle;
  const valid = { key: 'x', kind: 'changed', expected: 1, actual: 2 };
  for (const anomalies of [
    [{ ...valid, actual: { nested: () => false } }],
    [{ ...valid, actual: cycle }],
    [{ ...valid, actual: new Date(0) }],
    [{ ...valid, actual: { get value() { assert.fail('getter ran'); } } }],
    [{ ...valid, actual: NaN }],
    [{ ...valid, actual: Infinity }],
    [{ ...valid, actual: 1 }],
    [{ ...valid, kind: 'missing' }],
    [{ ...valid, kind: 'appeared' }],
    [{ ...valid, kind: 'other' }],
    [{ ...valid, extra: true }],
    [valid, valid],
    [{ key: 'x' }],
    [ , valid],
  ]) {
    assert.throws(() => patrol.round({ playerCall: 'turn-back', anomalies }), TypeError);
    assert.deepEqual(patrol.state(), before);
    assert.deepEqual(patrol.history(), history);
  }
  assert.equal(patrol.round({ playerCall: 'turn-back', anomalies: [valid] }).escaped, true);
  assert.equal(patrol.history().length, 2);
});

test('depth, width, nodes and text budgets refuse oversized observations and rounds before state mutation', () => {
  const patrol = createPatrol();
  let deep = 0;
  for (let i = 0; i < 20; i++) deep = { nested: deep };
  const shared = { nodes: Array.from({ length: 511 }, () => 1) };
  const wideMap = Object.fromEntries(Array.from({ length: 513 }, (_, i) => ['k' + i, i]));
  for (const state of [wideMap, { deep }, { text: 'x'.repeat(262145) }, { many: Array(9).fill(shared) }]) {
    assert.throws(() => patrol.observe(state, {}), /bounded plain data/);
  }
  const oversized = Array.from({ length: 1025 }, (_, i) => ({ key: String(i), expected: 1, actual: 2, kind: 'changed' }));
  assert.throws(() => patrol.round({ anomalies: oversized, playerCall: 'turn-back' }), /bounded plain data/);
  assert.deepEqual(patrol.state(), { streak: 0, rounds: 0, correct: 0, escaped: false });
  assert.deepEqual(patrol.history(), []);
  const old = Object.fromEntries(Array.from({ length: 512 }, (_, i) => ['old' + i, i]));
  const current = Object.fromEntries(Array.from({ length: 512 }, (_, i) => ['new' + i, i]));
  const result = patrol.observe(current, old);
  assert.equal(result.length, 1024);
  assert.equal(patrol.round({ anomalies: result, playerCall: 'turn-back' }).correct, true);
});
