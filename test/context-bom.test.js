'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createContextBom, estimateTokens, KINDS } = require('../src/core/context-bom');

test('estimateTokens uses the chars/4 heuristic, rounding up', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('abcd'), 1);
  assert.equal(estimateTokens('abcde'), 2);
  assert.throws(() => estimateTokens(42), TypeError);
});

test('windowTokens must be a positive integer', () => {
  for (const bad of [0, -1, 1.5, '1000', NaN, undefined]) {
    assert.throws(() => createContextBom({ windowTokens: bad }), TypeError);
  }
  assert.throws(() => createContextBom(), TypeError);
});

test('report accounts used/free/overBy and per-kind totals', () => {
  const bom = createContextBom({ windowTokens: 1000 });
  bom.addBlock({ kind: 'system', label: 'sys', tokens: 200, visibleToUser: false });
  bom.addBlock({ kind: 'tool-schema', label: 'tools', tokens: 300, visibleToUser: false });
  bom.addBlock({ kind: 'user', label: 'prompt', tokens: 100, visibleToUser: true });

  const r = bom.report();
  assert.equal(r.windowTokens, 1000);
  assert.equal(r.usedTokens, 600);
  assert.equal(r.freeTokens, 400);
  assert.equal(r.overBy, 0);
  assert.equal(r.overCapacity, false);
  assert.equal(r.utilization, 0.6);
  assert.equal(r.byKind.system.tokens, 200);
  assert.equal(r.byKind['tool-schema'].blocks, 1);
  assert.equal(r.byKind.history.tokens, 0);
  assert.equal(r.byKind.history.blocks, 0);
  assert.equal(r.hasEstimates, false);
  assert.equal(r.estimatedTokens, 0);
  assert.equal(r.exactTokens, 600);
});

test('invisible overhead counts blocks the user cannot see', () => {
  const bom = createContextBom({ windowTokens: 1000 });
  bom.addBlock({ kind: 'system', label: 'sys', tokens: 200, visibleToUser: false });
  bom.addBlock({ kind: 'memory', label: 'mem', tokens: 50 }); // defaults to invisible
  bom.addBlock({ kind: 'user', label: 'prompt', tokens: 100, visibleToUser: true });

  const r = bom.report();
  assert.equal(r.invisibleOverheadTokens, 250);
  assert.equal(r.visibleTokens, 100);
  assert.equal(r.invisibleShare, 250 / 350);
});

test('text blocks are estimated and flagged; explicit tokens are exact', () => {
  const bom = createContextBom({ windowTokens: 100 });
  const estimated = bom.addBlock({ kind: 'knowledge', label: 'doc', text: 'a'.repeat(40), visibleToUser: true });
  assert.equal(estimated.tokens, 10);
  assert.equal(estimated.estimated, true);

  const exact = bom.addBlock({ kind: 'knowledge', label: 'doc2', text: 'a'.repeat(40), tokens: 7, visibleToUser: true });
  assert.equal(exact.tokens, 7);
  assert.equal(exact.estimated, false);

  const r = bom.report();
  assert.equal(r.hasEstimates, true);
  assert.equal(r.estimatedTokens, 10);
  assert.equal(r.exactTokens, 7);
  assert.equal(r.byKind.knowledge.estimatedTokens, 10);
});

test('block share is of used tokens; shareOfWindow is of the window', () => {
  const bom = createContextBom({ windowTokens: 1000 });
  bom.addBlock({ kind: 'system', label: 'sys', tokens: 250, visibleToUser: false });
  bom.addBlock({ kind: 'user', label: 'prompt', tokens: 250, visibleToUser: true });

  const r = bom.report();
  assert.equal(r.blocks[0].share, 0.5);
  assert.equal(r.blocks[0].shareOfWindow, 0.25);
  assert.equal(r.blocks.reduce((s, b) => s + b.share, 0), 1);
});

test('over-capacity is reported honestly: freeTokens floors at 0, overBy shows excess', () => {
  const bom = createContextBom({ windowTokens: 100 });
  bom.addBlock({ kind: 'history', label: 'chat', tokens: 130, visibleToUser: true });
  const r = bom.report();
  assert.equal(r.usedTokens, 130);
  assert.equal(r.freeTokens, 0);
  assert.equal(r.overBy, 30);
  assert.equal(r.overCapacity, true);
  assert.equal(r.utilization, 1.3);
});

test('empty bom: shares are null (unknown), not 0 or NaN', () => {
  const r = createContextBom({ windowTokens: 100 }).report();
  assert.equal(r.usedTokens, 0);
  assert.equal(r.freeTokens, 100);
  assert.equal(r.invisibleShare, null);
  assert.deepEqual(r.blocks, []);
  for (const kind of KINDS) assert.equal(r.byKind[kind].share, null);
});

test('validation: unknown kind, negative/float tokens, missing size, duplicate label', () => {
  const bom = createContextBom({ windowTokens: 100 });
  assert.throws(() => bom.addBlock({ kind: 'plugin', label: 'x', tokens: 1 }), /unknown kind/);
  assert.throws(() => bom.addBlock({ kind: 'user', label: 'x', tokens: -1 }), TypeError);
  assert.throws(() => bom.addBlock({ kind: 'user', label: 'x', tokens: 1.5 }), TypeError);
  assert.throws(() => bom.addBlock({ kind: 'user', label: 'x', tokens: '10' }), TypeError);
  // Neither text nor tokens: unknown size must not become zero.
  assert.throws(() => bom.addBlock({ kind: 'user', label: 'x' }), /either tokens or text/);
  assert.throws(() => bom.addBlock({ kind: 'user', label: '', tokens: 1 }), TypeError);
  assert.throws(() => bom.addBlock({ kind: 'user', label: 'x', tokens: 1, visibleToUser: 'yes' }), TypeError);

  bom.addBlock({ kind: 'user', label: 'x', tokens: 1 });
  assert.throws(() => bom.addBlock({ kind: 'user', label: 'x', tokens: 2 }), /duplicate label/);
});

test('all documented kinds are accepted', () => {
  const bom = createContextBom({ windowTokens: 1000 });
  for (const kind of KINDS) bom.addBlock({ kind, label: kind, tokens: 10, visibleToUser: true });
  assert.equal(bom.report().usedTokens, 10 * KINDS.length);
});

test('diff reports added/removed/changed/unchanged by label vs a baseline report', () => {
  const before = createContextBom({ windowTokens: 1000 });
  before.addBlock({ kind: 'system', label: 'sys', tokens: 200, visibleToUser: false });
  before.addBlock({ kind: 'history', label: 'old-chat', tokens: 100, visibleToUser: true });
  before.addBlock({ kind: 'user', label: 'prompt', tokens: 50, visibleToUser: true });

  const after = createContextBom({ windowTokens: 1000 });
  after.addBlock({ kind: 'system', label: 'sys', tokens: 260, visibleToUser: false }); // changed
  after.addBlock({ kind: 'user', label: 'prompt', tokens: 50, visibleToUser: true }); // unchanged
  after.addBlock({ kind: 'tool-schema', label: 'tools', tokens: 300, visibleToUser: false }); // added

  const d = after.diff(before.report());
  assert.deepEqual(d.added.map((b) => b.label), ['tools']);
  assert.deepEqual(d.removed.map((b) => b.label), ['old-chat']);
  assert.equal(d.changed.length, 1);
  assert.equal(d.changed[0].label, 'sys');
  assert.equal(d.changed[0].from.tokens, 200);
  assert.equal(d.changed[0].to.tokens, 260);
  assert.equal(d.changed[0].deltaTokens, 60);
  assert.deepEqual(d.unchanged, ['prompt']);
  assert.equal(d.deltaUsedTokens, 610 - 350);
});

test('diff detects kind/visibility/estimated changes, and validates its input', () => {
  const a = createContextBom({ windowTokens: 100 });
  a.addBlock({ kind: 'memory', label: 'm', text: 'abcd', visibleToUser: false });
  const b = createContextBom({ windowTokens: 100 });
  b.addBlock({ kind: 'knowledge', label: 'm', tokens: 1, visibleToUser: true });

  const d = b.diff(a.report());
  assert.equal(d.changed.length, 1);
  assert.equal(d.changed[0].deltaTokens, 0);
  assert.throws(() => b.diff(null), TypeError);
  assert.throws(() => b.diff({}), TypeError);
  assert.throws(() => b.diff({ blocks: [{ label: 'x' }, { label: 'x' }] }), /duplicate label/);
});

test('report output is a copy; mutating it does not corrupt the builder', () => {
  const bom = createContextBom({ windowTokens: 100 });
  bom.addBlock({ kind: 'user', label: 'p', tokens: 10, visibleToUser: true });
  const r = bom.report();
  r.blocks[0].tokens = 9999;
  r.byKind.user.tokens = 9999;
  assert.equal(bom.report().usedTokens, 10);
});

test('generatedAt is null without a clock and uses the injected clock when given', () => {
  assert.equal(createContextBom({ windowTokens: 10 }).report().generatedAt, null);
  const bom = createContextBom({ windowTokens: 10, now: () => 0 });
  assert.equal(bom.report().generatedAt, '1970-01-01T00:00:00.000Z');
});

test('aggregate context at the numeric boundary is exact; overflowing blocks leave no labels or records', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const bom = createContextBom({ windowTokens: max });
  bom.addBlock({ kind: 'system', label: 'sys', tokens: max - 1 });
  bom.addBlock({ kind: 'user', label: 'last', text: 'text', visibleToUser: true });
  const before = bom.report();
  assert.equal(before.usedTokens, max);
  assert.equal(before.estimatedTokens, 1);
  assert.equal(before.invisibleOverheadTokens, max - 1);
  assert.equal(before.byKind.system.tokens, max - 1);
  for (const tokens of [1, 2, max]) {
    assert.throws(() => bom.addBlock({ kind: 'system', label: 'retry', tokens }), /aggregate tokens exceed safe integer/);
    assert.deepEqual(bom.report(), before);
  }
  assert.equal(bom.addBlock({ kind: 'system', label: 'retry', tokens: 0 }).tokens, 0);
  assert.equal(bom.report().usedTokens, max);
});

test('diff independently verifies baseline counts and aggregate, including absent stored sum', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const bom = createContextBom({ windowTokens: 100 });
  const current = bom.addBlock({ kind: 'user', label: 'x', tokens: 1 });
  const blocks = [{ ...current, tokens: max }, { ...current, label: 'y', tokens: 2 }];
  for (const usedTokens of [undefined, max, 9007199254740992]) {
    assert.throws(() => bom.diff({ blocks, usedTokens }), /aggregate tokens exceed safe integer/);
  }
  for (const bad of [-1, 1.5, undefined, '1', Infinity, max + 1]) {
    assert.throws(() => bom.diff({ blocks: [{ ...current, tokens: bad }] }), /non-negative integer/);
  }
  assert.throws(() => bom.diff({ blocks: [current], usedTokens: 0 }), /does not match blocks total/);
  assert.equal(bom.diff({ blocks: [{ ...current, tokens: max }] }).deltaUsedTokens, 1 - max);
  assert.equal(bom.report().usedTokens, 1);
});

test('passive context input envelopes reject accessors/proxies without invoking active JavaScript or mutating', () => {
  const bom = createContextBom({ windowTokens: 100 });
  const base = bom.addBlock({ kind: 'user', label: 'base', tokens: 1 });
  let entered = 0;
  const active = () => { entered += 1; bom.addBlock({ kind: 'user', label: 'injected', tokens: 1 }); return 1; };
  const before = bom.report();
  const getter = { kind: 'user', label: 'outer', get tokens() { return active(); } };
  const proxy = new Proxy(getter, { ownKeys: active });
  for (const bad of [getter, proxy, { ...base, get unknown() { return active(); } }]) {
    assert.throws(() => bom.addBlock(bad), /data/);
    assert.throws(() => bom.diff({ blocks: [bad] }), /data/);
  }
  const arrayWithGetter = []; Object.defineProperty(arrayWithGetter, '0', { get: active, enumerable: true });
  for (const baseline of [
    { get blocks() { return active(); } }, { blocks: arrayWithGetter },
    { blocks: new Proxy([base], { get: active }) }, { blocks: [base], get usedTokens() { return active(); } },
    new Proxy({ blocks: [base] }, { ownKeys: active }),
  ]) {
    assert.throws(() => bom.diff(baseline), /data/);
  }
  assert.throws(() => createContextBom({ get windowTokens() { return active(); } }), /data/);
  assert.throws(() => bom.addBlock({ kind: { toJSON: active }, label: 'bad', tokens: 2 }), /unknown kind/);
  assert.throws(() => bom.addBlock({ kind: new Proxy({}, { get: active }), label: 'bad', tokens: 2 }), /unknown kind/);
  assert.throws(() => createContextBom({ windowTokens: 100, now: new Proxy(new Date(0), { getPrototypeOf: active }) }), /now/);
  assert.equal(entered, 0);
  assert.deepEqual(bom.report(), before);
});

test('removed baseline projection contains only accounting fields and recomputed shares, never arbitrary metadata', () => {
  const bom = createContextBom({ windowTokens: 10 });
  const d = bom.diff({ windowTokens: 100, usedTokens: 40, blocks: [
    { label: 'old', kind: 'history', tokens: 40, estimated: false, visibleToUser: true,
      share: 999, shareOfWindow: 999, text: 'private text', privateMetadata: { token: 'private' } },
  ] });
  assert.deepEqual(d.removed, [{ label: 'old', kind: 'history', tokens: 40, estimated: false,
    visibleToUser: true, share: 1, shareOfWindow: 0.4 }]);
  assert.doesNotMatch(JSON.stringify(d), /private/);
});

test('trusted optional clock cannot mutate or recursively report during report', () => {
  let mode = 'ordinary', bom;
  bom = createContextBom({ windowTokens: 10, now: () => {
    if (mode === 'mutate') return bom.addBlock({ kind: 'user', label: 'injected', tokens: 2 });
    if (mode === 'reenter') return bom.report();
    return 0;
  } });
  bom.addBlock({ kind: 'user', label: 'base', tokens: 1 });
  const before = bom.report();
  mode = 'mutate'; assert.throws(() => bom.report(), /cannot mutate during report clock/);
  mode = 'reenter'; assert.throws(() => bom.report(), /reentrant clock/);
  mode = 'ordinary'; assert.deepEqual(bom.report(), before);
});
