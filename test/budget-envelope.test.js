'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createEnvelope, fromJSON } = require('../src/core/budget-envelope');

test('creation validates id, limitCents, and warnAt', () => {
  assert.throws(() => createEnvelope({ id: '', limitCents: 100 }), TypeError);
  assert.throws(() => createEnvelope({ id: 'a', limitCents: -1 }), TypeError);
  assert.throws(() => createEnvelope({ id: 'a', limitCents: 10.5 }), TypeError);
  assert.throws(() => createEnvelope({ id: 'a', limitCents: '100' }), TypeError);
  assert.throws(() => createEnvelope({ id: 'a', limitCents: 100, warnAt: 1.5 }), TypeError);
  assert.throws(() => createEnvelope({ id: 'a', limitCents: 100, warnAt: NaN }), TypeError);
  const env = createEnvelope({ id: 'a', limitCents: 100 });
  assert.equal(env.id, 'a');
  assert.equal(env.limitCents, 100);
  assert.equal(env.warnAt, 0.8);
  assert.equal(env.spentCents, 0);
  assert.equal(env.remainingCents, 100);
});

test('authorize allows estimates that fit and refuses those exceeding remaining, before spend', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000 });
  const ok = env.authorize({ estimatedCents: 400, label: 'model call' });
  assert.equal(ok.allowed, true);
  assert.equal(ok.reasonCode, 'within-limit');
  assert.equal(ok.remainingCents, 1000);
  assert.equal(ok.projectedRemainingCents, 600);
  assert.equal(ok.warning, false);

  const no = env.authorize({ estimatedCents: 1001, label: 'too big' });
  assert.equal(no.allowed, false);
  assert.equal(no.reasonCode, 'insufficient-remaining');
  assert.match(no.reason, /exceeds remaining/);
  assert.equal(no.warning, true);

  // Exactly at the limit fits.
  assert.equal(env.authorize({ estimatedCents: 1000, label: 'all of it' }).allowed, true);
});

test('authorize is a check, not a reservation: it never mutates state', () => {
  const env = createEnvelope({ id: 'run', limitCents: 500 });
  assert.equal(env.authorize({ estimatedCents: 500, label: 'one' }).allowed, true);
  assert.equal(env.authorize({ estimatedCents: 500, label: 'two' }).allowed, true);
  assert.equal(env.spentCents, 0);
  assert.equal(env.receipt().lineCount, 0);
});

test('authorize accounts for recorded spend', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000 });
  env.record({ label: 'first', actualCents: 700, kind: 'model' });
  const decision = env.authorize({ estimatedCents: 301, label: 'second' });
  assert.equal(decision.allowed, false);
  assert.equal(decision.remainingCents, 300);
  assert.equal(decision.spentCents, 700);
  assert.equal(env.authorize({ estimatedCents: 300, label: 'second' }).allowed, true);
});

test('limit 0 is a kill switch: everything refused, including zero estimates', () => {
  const env = createEnvelope({ id: 'frozen', limitCents: 0 });
  for (const estimatedCents of [0, 1, 100]) {
    const decision = env.authorize({ estimatedCents, label: 'anything' });
    assert.equal(decision.allowed, false);
    assert.equal(decision.reasonCode, 'kill-switch');
    assert.equal(decision.warning, true);
    assert.equal(decision.remainingCents, 0);
  }
  const r = env.receipt();
  assert.equal(r.utilization, null); // undefined against a zero limit, not 0/Infinity
  assert.equal(r.totalCents, 0);
});

test('warning fires at warnAt of projected spend', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000, warnAt: 0.8 });
  assert.equal(env.authorize({ estimatedCents: 799, label: 'x' }).warning, false);
  assert.equal(env.authorize({ estimatedCents: 800, label: 'x' }).warning, true);

  const strict = createEnvelope({ id: 'run', limitCents: 1000, warnAt: 0.5 });
  assert.equal(strict.authorize({ estimatedCents: 500, label: 'x' }).warning, true);
  assert.equal(strict.authorize({ estimatedCents: 499, label: 'x' }).warning, false);
});

test('money validation: floats, negatives, strings, booleans rejected everywhere', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000 });
  for (const bad of [1.5, -1, '10', true, NaN, Infinity, undefined]) {
    assert.throws(() => env.authorize({ estimatedCents: bad, label: 'x' }), TypeError);
    assert.throws(() => env.record({ label: 'x', actualCents: bad }), TypeError);
  }
  assert.throws(() => env.authorize({ estimatedCents: 1, label: '' }), TypeError);
  assert.throws(() => env.record({ label: '', actualCents: 1 }), TypeError);
  assert.throws(() => env.record({ label: 'x', actualCents: 1, kind: '' }), TypeError);
  assert.equal(env.spentCents, 0); // rejected records appended nothing
});

test('record appends receipt lines and returns totals', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000 });
  const first = env.record({ label: 'model call', actualCents: 250, kind: 'model' });
  assert.equal(first.line.seq, 1);
  assert.equal(first.line.kind, 'model');
  assert.equal(first.line.at, null); // no clock injected: no fabricated timestamp
  assert.equal(first.totalCents, 250);
  assert.equal(first.remainingCents, 750);
  assert.equal(first.overByCents, 0);
  assert.equal(first.lineCount, 1);

  const second = env.record({ label: 'tool call', actualCents: 50 });
  assert.equal(second.line.seq, 2);
  assert.equal(second.line.kind, 'unspecified');
  assert.equal(second.totalCents, 300);
  assert.equal(env.spentCents, 300);
  assert.equal(env.remainingCents, 700);
});

test('record past the limit is shown honestly as overBy, not hidden or refused', () => {
  const env = createEnvelope({ id: 'run', limitCents: 100 });
  const totals = env.record({ label: 'actual exceeded estimate', actualCents: 130, kind: 'model' });
  assert.equal(totals.totalCents, 130);
  assert.equal(totals.remainingCents, -30);
  assert.equal(totals.overByCents, 30);
  assert.equal(totals.overLimit, true);
  assert.equal(totals.warning, true);
  // And further spend is now refused up front.
  assert.equal(env.authorize({ estimatedCents: 1, label: 'more' }).allowed, false);
});

test('receipt itemizes lines with totals; lines are copies', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000 });
  env.record({ label: 'a', actualCents: 100, kind: 'model' });
  env.record({ label: 'b', actualCents: 200, kind: 'tool' });

  const r = env.receipt();
  assert.equal(r.id, 'run');
  assert.equal(r.totalCents, 300);
  assert.equal(r.remainingCents, 700);
  assert.deepEqual(r.lines.map((l) => [l.seq, l.label, l.actualCents]), [[1, 'a', 100], [2, 'b', 200]]);
  assert.equal(r.completedOutcomes, null);
  assert.equal(r.costPerOutcomeCents, null); // unknown outcomes: not shown as 0

  r.lines[0].actualCents = 9999;
  assert.equal(env.receipt().totalCents, 300);
});

test('costPerOutcome divides total by completed outcomes; zero outcomes is null', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000 });
  env.record({ label: 'a', actualCents: 300, kind: 'model' });
  assert.equal(env.costPerOutcome(3), 100);
  assert.equal(env.costPerOutcome(0), null);
  assert.equal(env.receipt({ completedOutcomes: 3 }).costPerOutcomeCents, 100);
  assert.equal(env.receipt(3).costPerOutcomeCents, 100);
  assert.equal(env.receipt().costPerOutcome(3), 100);
  assert.throws(() => env.costPerOutcome(-1), TypeError);
  assert.throws(() => env.costPerOutcome(1.5), TypeError);
});

test('injected clock stamps receipt lines deterministically', () => {
  let tick = 0;
  const env = createEnvelope({ id: 'run', limitCents: 1000, now: () => (tick += 1000) });
  assert.equal(env.record({ label: 'a', actualCents: 1 }).line.at, '1970-01-01T00:00:01.000Z');
  assert.equal(env.record({ label: 'b', actualCents: 1 }).line.at, '1970-01-01T00:00:02.000Z');
  // Per-record clock overrides the envelope clock.
  assert.equal(
    env.record({ label: 'c', actualCents: 1, now: '2026-12-26T00:00:00.000Z' }).line.at,
    '2026-12-26T00:00:00.000Z'
  );
});

test('toJSON/fromJSON round-trips state and keeps enforcing the limit', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000, warnAt: 0.5 });
  env.record({ label: 'a', actualCents: 400, kind: 'model' });
  env.record({ label: 'b', actualCents: 100, kind: 'tool' });

  const json = JSON.stringify(env); // exercises toJSON
  const restored = createEnvelope.fromJSON(json);
  assert.equal(restored.id, 'run');
  assert.equal(restored.limitCents, 1000);
  assert.equal(restored.warnAt, 0.5);
  assert.equal(restored.spentCents, 500);
  assert.equal(restored.remainingCents, 500);
  assert.deepEqual(restored.receipt().lines, env.receipt().lines);
  assert.equal(restored.authorize({ estimatedCents: 501, label: 'x' }).allowed, false);

  // Sequence numbers continue after restore.
  assert.equal(restored.record({ label: 'c', actualCents: 1 }).line.seq, 3);

  // Object form and the standalone export work too.
  assert.equal(fromJSON(env.toJSON()).spentCents, 500);
});

test('fromJSON rejects corrupt or inconsistent state', () => {
  const env = createEnvelope({ id: 'run', limitCents: 1000 });
  env.record({ label: 'a', actualCents: 400, kind: 'model' });
  const state = env.toJSON();

  assert.throws(() => fromJSON('not json'), TypeError);
  assert.throws(() => fromJSON(null), TypeError);
  assert.throws(() => fromJSON({ ...state, version: 99 }), /unsupported state version/);
  assert.throws(() => fromJSON({ ...state, spentCents: 1 }), /does not match lines total/);
  assert.throws(
    () => fromJSON({ ...state, lines: [{ seq: 7, label: 'a', actualCents: 400 }] }),
    /expected 1/
  );
  assert.throws(
    () => fromJSON({ ...state, spentCents: 401, lines: [{ seq: 1, label: 'a', actualCents: 40.1 }] }),
    TypeError
  );
  assert.throws(() => fromJSON({ ...state, limitCents: -5 }), TypeError);
});

test('aggregate cents at the numeric boundary are exact; overflow refuses before mutation or clock', () => {
  const max = Number.MAX_SAFE_INTEGER;
  let clocks = 0;
  const env = createEnvelope({ id: 'exact', limitCents: max, now: () => { clocks += 1; return 0; } });
  env.record({ label: 'first', actualCents: max - 1 });
  assert.equal(env.record({ label: 'last', actualCents: 1 }).totalCents, max);
  const before = env.toJSON();
  for (const amount of [1, 2, max]) {
    assert.throws(() => env.record({ label: 'overflow', actualCents: amount }), /aggregate cents exceed safe integer/);
    assert.deepEqual(env.toJSON(), before);
  }
  assert.equal(clocks, 2);
  assert.equal(env.record({ label: 'free', actualCents: 0 }).line.seq, 3);
  assert.equal(fromJSON(JSON.stringify(env)).spentCents, max);
});

test('restore refuses overflowing aggregates even without a stored total and sparse receipts', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const state = { version: 1, id: 'restore', limitCents: max, lines: [
    { label: 'a', actualCents: max }, { label: 'b', actualCents: 2 },
  ] };
  for (const spentCents of [undefined, max, 9007199254740992]) {
    assert.throws(() => fromJSON({ ...state, spentCents }), /aggregate cents exceed safe integer/);
  }
  assert.throws(() => fromJSON({ ...state, lines: Array(2) }), /sparse receipt lines/);
});

test('unsafe denied projection is null, not rounded; zero-limit and ordinary over-budget behavior remains', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const env = createEnvelope({ id: 'frozen', limitCents: 0 });
  env.record({ label: 'actual', actualCents: max });
  const denied = env.authorize({ label: 'overflow projection', estimatedCents: 2 });
  assert.equal(denied.allowed, false);
  assert.equal(denied.reasonCode, 'kill-switch');
  assert.equal(denied.projectedRemainingCents, null);
  assert.equal(denied.remainingCents, -max);
  assert.equal(env.authorize({ label: 'zero', estimatedCents: 0 }).projectedRemainingCents, -max);
  const tiny = createEnvelope({ id: 'over', limitCents: 1 });
  tiny.record({ label: 'actual', actualCents: max });
  const over = tiny.authorize({ label: 'denied', estimatedCents: 3 });
  assert.equal(over.allowed, false);
  assert.equal(over.projectedRemainingCents, null);
  assert.equal(tiny.spentCents, max);
});

test('invalid clock and reentrant clock leave aggregate and line counters unchanged', () => {
  const env = createEnvelope({ id: 'clock', limitCents: Number.MAX_SAFE_INTEGER });
  env.record({ label: 'initial', actualCents: 1 });
  const before = env.toJSON();
  assert.throws(() => env.record({ label: 'bad', actualCents: 1, now: () => NaN }), /finite/);
  assert.throws(() => env.record({ label: 'outer', actualCents: 2, now: () => env.record({ label: 'nested', actualCents: 2 }) }), /reentrant/);
  assert.deepEqual(env.toJSON(), before);
  assert.equal(env.record({ label: 'valid', actualCents: 2 }).line.seq, 2);
});
