import { createRequire } from 'node:module';
const { createContextBom, estimateTokens } = createRequire(import.meta.url)('../../src/core/context-bom.js');
const T = 1_767_000_000_000, big = Number.MAX_SAFE_INTEGER, w = (n) => ['create', [{ windowTokens: n }]];
const add = (kind, label, more) => ['addBlock', [{ kind, label, ...more }]];
const three = [add('system', 'sys', { tokens: 200, visibleToUser: false }), add('memory', 'mem', { text: 'a'.repeat(199) }), add('user', 'prompt', { tokens: 100, visibleToUser: true })];
export default {
  open: () => ({ b: null }),
  call(at, op, a) {
    if (op === 'create') { at.b = createContextBom(...a); return null; }
    return op === 'estimate' ? estimateTokens(...a) : at.b[op](...a);
  },
  cases: [
    { name: 'an estimate is a quarter of the length', steps: ['', 'a', 'abcd', 'abcde', '🌃🌃🌃', 42, null].map((t) => ['estimate', [t]]) },
    { name: 'windows that are taken or refused', steps: [null, 5, 'x', [], {}, { windowTokens: 0 }, { windowTokens: -1 }, { windowTokens: 1.5 }, { windowTokens: '1000' }, { windowTokens: null }, { windowTokens: 2 ** 53 }, { windowTokens: big },
      { windowTokens: 1, now: null }, { windowTokens: 1, now: true }, { windowTokens: 1, now: {} }, { windowTokens: 1, now: '' }].map((o) => ['create', [o]]).concat([['report']]) },
    { name: 'the account of a window', steps: [w(1000), ['report'], ...three, ['report'], add('knowledge', 'doc', { text: 'a'.repeat(400), tokens: 7 }), add('history', 'talk', { text: '' }), add('tool-schema', 'tools', { tokens: 300 }), ['report'], add('user', 'more', { tokens: 900, visibleToUser: true }), ['report']] },
    { name: 'blocks of nothing', steps: [w(3), add('system', 'none', { tokens: 0 }), ['report'], add('system', 'one', { tokens: 1 }), ['report']] },
    { name: 'blocks that are refused', steps: [w(10), ...[null, 5, 'x', [], {}, { kind: 'other', label: 'a', tokens: 1 }, { kind: null, label: 'a' }, { kind: { a: 1 }, label: 'a' }, { kind: 'constructor', label: 'a' }, { kind: 'user' }, { kind: 'user', label: ' \u00a0' }, { kind: 'user', label: 5 },
      { kind: 'user', label: 'a' }, { kind: 'user', label: 'a', visibleToUser: 1, tokens: 1 }, { kind: 'user', label: 'a', visibleToUser: null, tokens: 1 }, { kind: 'user', label: 'a', text: 5 }, { kind: 'user', label: 'a', text: null, tokens: 1 }, { kind: 'user', label: 'a', tokens: -1 },
      { kind: 'user', label: 'a', tokens: 1.5 }, { kind: 'user', label: 'a', tokens: null, text: 'x' }, { kind: 'user', label: 'a', tokens: '5' }, { kind: 'user', label: 'a"\n', tokens: 5 }, { kind: 'system', label: 'a"\n', tokens: 6 }].map((b) => ['addBlock', [b]]), ['report']] },
    { name: 'when it was counted', steps: [T, T + 0.9, -1.5, '2026-01-01', ' ', 9e15, null].flatMap((now) => [['create', [{ windowTokens: 5, now }]], ['report']]) },
    { name: 'very large counts', steps: [w(big), add('user', 'a', { tokens: big }), add('user', 'b', { tokens: big }), ['report']] },
    { name: 'against an earlier report', steps: [w(1000), ...three, ['report', [], 'was'], ['diff', [{ $: 'was' }]], w(1000), three[0], add('memory', 'mem', { tokens: 50 }), add('knowledge', 'new', { tokens: 9 }), ['diff', [{ $: 'was' }]],
      ...[null, 5, [], {}, { blocks: {} }, { blocks: [null] }, { blocks: [5] }, { blocks: [{}] }, { blocks: [{ label: 5 }] }, { blocks: [{ label: 'a' }, { label: 'a' }] }, { blocks: [] }, { blocks: [], usedTokens: '7' }, { blocks: [], usedTokens: 7.5 },
        { blocks: [{ label: 'sys' }] }, { blocks: [{ label: 'sys', tokens: null, kind: null }] }, { blocks: [{ label: 'sys', kind: 'system', tokens: 200, estimated: 0, visibleToUser: '' }, { label: 'gone', other: [1] }] }, { blocks: [{ label: 'mem', tokens: 49.5, kind: 'memory', estimated: 'yes' }] },
        { blocks: [{ label: 'mem', tokens: true }] }].map((r) => ['diff', [r]])] },
  ],
};
