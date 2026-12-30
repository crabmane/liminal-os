import { createRequire } from 'node:module';
const { createEnvelope, fromJSON } = createRequire(import.meta.url)('../../src/core/budget-envelope.js');
const T = 1_767_000_000_000, big = Number.MAX_SAFE_INTEGER, ok = { id: 'week', limitCents: 100 };
const line = (more) => ({ label: 'a', actualCents: 5, ...more }), state = (more) => ({ version: 1, id: 'week', limitCents: 100, warnAt: 0.5, spentCents: 5, lines: [line()], ...more });
export default {
  open: () => ({ e: null }),
  call(at, op, a) {
    if (op === 'create') { at.e = createEnvelope(...a); return at.e.toJSON(); }
    if (op === 'fromJSON') { at.e = fromJSON(...a); return at.e.toJSON(); }
    return at.e[op](...a);
  },
  cases: [
    { name: 'limits that are taken or refused', steps: [ok, { ...ok, warnAt: 0 }, { ...ok, warnAt: 1 }, { ...ok, warnAt: 1.01 }, { ...ok, warnAt: null }, { ...ok, warnAt: '0.5' }, null, 5, 'x', [], {}, { id: ' ', limitCents: 1 }, { id: 'a' }, { id: 'a', limitCents: 1.5 }, { id: 'a', limitCents: -1 }, { id: 'a', limitCents: '5' }, { id: 'a', limitCents: true }, { id: 'a', limitCents: big + 1 }, { ...ok, now: true }, { ...ok, now: {} }, { ...ok, now: ' ' }].map((o) => ['create', [o]]).concat([['record', [line()]]]) },
    { name: 'spending up to the limit and past it', steps: [['create', [ok]], ['authorize', [{ estimatedCents: 79, label: 'a' }]], ['authorize', [{ estimatedCents: 80, label: 'a' }]], ['authorize', [{ estimatedCents: 101, label: 'a' }]], ...[null, 5, [], { label: ' ', estimatedCents: 1 }, { label: 'a' }, { label: 'a', estimatedCents: 0.1 }, { label: 'a', estimatedCents: 0 }].map((r) => ['authorize', [r]]), ['record', [{ label: 'x', actualCents: 60, kind: 'model' }]], ['receipt', []], ['record', [{ label: 'y', actualCents: 70 }]], ['authorize', [{ estimatedCents: 0, label: 'a' }]], ...[null, 'x', { label: '' }, { label: 'a', actualCents: -1 }, line({ kind: ' ' }), line({ kind: null }), line({ now: true })].map((r) => ['record', [r]]),
      ['receipt', [3]], ['receipt', [{ completedOutcomes: 0 }]], ['receipt', [{}]], ['receipt', [null]], ['receipt', ['3']], ['receipt', [{ completedOutcomes: '3' }]], ['receipt', [{ completedOutcomes: null }]], ['costPerOutcome', [7]], ['costPerOutcome', [0]], ['costPerOutcome', [-1]], ['costPerOutcome', [null]], ['toJSON', []]] },
    { name: 'a limit of nothing', steps: [['create', [{ id: 'stop', limitCents: 0 }]], ['authorize', [{ estimatedCents: 0, label: 'a' }]], ['record', [line()]], ['receipt', []]] },
    { name: 'when it was spent', steps: [['create', [{ ...ok, now: T }]], ['record', [line()]], ['record', [line({ now: '2026-01-01' })]], ['record', [line({ now: T + 0.9 })]], ['record', [line({ now: -1.5 })]], ['record', [line({ now: null })]], ['record', [line({ now: ' ' })]], ['record', [line({ now: 9e15 })]], ['toJSON', []]] },
    { name: 'very large sums', steps: [['create', [{ id: 'big', limitCents: big }]], ['record', [line({ actualCents: big })]], ['record', [line({ actualCents: big })]], ['authorize', [{ estimatedCents: 5, label: 'a' }]], ['receipt', [2]]] },
    { name: 'an envelope read back', steps: [state(), JSON.stringify(state()), '{', 'null', null, [], state({ version: 2 }), state({ version: '1' }), state({ version: undefined }), state({ lines: {} }), state({ lines: [5] }), state({ lines: [line(), null] }), state({ lines: [line({ label: '' })] }), state({ lines: [line({ actualCents: 1.5 })] }), state({ lines: [line({ kind: '' })] }), state({ lines: [line({ seq: 1, kind: 'k', at: 'then' })] }), state({ lines: [line({ seq: 2 })] }), state({ lines: [line({ seq: null })] }), state({ lines: [line({ at: 5 })] }), state({ spentCents: 6 }), state({ spentCents: -6 }), state({ spentCents: undefined, warnAt: undefined }), state({ warnAt: 5 }), state({ id: '' }), state({ limitCents: null })].map((s) => ['fromJSON', [JSON.parse(JSON.stringify(s))]])
      .concat([['fromJSON', [state(), { now: T }]], ['record', [line()]], ['fromJSON', [state(), { now: false }]]]) },
  ],
};
