import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { examine, STATES, LABELS } = require('../../src/core/health.js'), { holdOf } = require('../../src/core/hold.mjs'), { leakWatch } = require('../../src/core/leak-watch.js');
const T = 1_767_000_000_000, GB = 1024 ** 3, DAY = 86400000;
const every = {
  databases: [[], [{ name: 'liminal.db', result: 'ok' }], [{ name: 'a', result: 'ok' }, { name: 'b', result: 'row 3 missing' }], [{ name: 'a', result: 'bad' }, { name: 'b', result: 'bad' }, { skipped: 'too large', name: 'c' }], [{ name: 'a', skipped: 'it is over 2 GB' }], [{ name: 'a', skipped: 'x' }, { name: 'b', skipped: 'y', result: 'ok' }], [{ name: 'a' }], [{}], 'x', {}, null, [null], 5],
  settings: [[], [{ name: 'a.json', state: 'ok' }], [{ name: 'a', state: 'ok' }, { name: 'b', state: 'absent' }, { name: 'c', state: 'ok' }], [{ name: 'a', state: 'damaged' }], [{ name: 'a', state: 'damaged', settable: true }, { name: 'b', state: 'damaged' }], [{ state: 'damaged' }, { name: 'b', state: 'damaged' }], null],
  catalogue: [{ worlds: 1 }, { worlds: 0 }, { worlds: 12 }, {}, null],
  runner: [{}, { safe: true, active: true }, { owner: 412 }, { active: true }, { active: true, paused: true }],
  'worker-link': [{}, { safe: true, listening: true }, { listening: true }, { wanted: true }, { wanted: true, retrying: true }],
  schedules: [{}, { enabled: 0 }, { enabled: 1, elsewhere: true }, { enabled: 2, safe: true }, { enabled: 2, safe: true, stopped: true }, { enabled: 1 }, { enabled: 1, dispatch: true }, { enabled: 3, dispatch: true, late: 1 }, { enabled: 3, dispatch: true, late: 2 }, { enabled: 3, dispatch: true, stopped: true }, { enabled: 3, stopped: false }, { enabled: 3, stopped: null }],
  failures: [{}, { count: 0 }, { count: 1 }, { count: 7 }],
  disk: [{ freeBytes: 100 * 1024 ** 2 }, { freeBytes: 2 * GB }, { freeBytes: 5 * GB }, { freeBytes: 5 * GB - 1 }, { freeBytes: 500 * 1024 ** 2 }, { freeBytes: 6.25 * GB }, { freeBytes: 6.35 * GB }, { freeBytes: 7.75 * GB }, { freeBytes: 0 }, { freeBytes: null }, {}, { freeBytes: 1234567890123 }],
  backup: [{ none: true }, {}, { at: T, verified: true }, { at: T - DAY, verified: true }, { at: T - 3.9 * DAY, verified: true }, { at: T + 5 * DAY, verified: true }, { at: T - DAY, verified: false }, { verified: true }],
  record: [{}, { damaged: true }, { broken: { foundAt: 1 } }, { trouble: 'x' }, { checkedAt: 0 }, { checkedAt: null }],
  'memory-growth': [{ state: 'rising', line: 'Up.' }, { state: 'collecting', line: 'Not yet.' }, { state: 'steady', line: 'Flat.' }, {}],
  tools: [[], [{ name: 'git', found: true }], [{ name: 'git', found: false, needed: false }, { name: 'claude', found: false }], [{ name: 'git', found: false, needed: true }, { name: 'claude', found: true }], [{ name: 'git', needed: true }, { name: 'npm', needed: true }, { name: 'x' }], null],
};
const grow = (n, from, by) => ['fill', [n, from, by]];
export default {
  open: () => ({ watch: leakWatch() }),
  call(at, op, a) {
    if (op === 'examine') return examine(...a);
    if (op === 'one') { const { overall, checks } = examine(...a), id = Object.keys(a[0])[0]; return [overall, checks.find((c) => c.id === id)]; } // one check at a time keeps the file short
    if (op === 'words') return [STATES, LABELS];
    if (op === 'hold') return holdOf(a[0]);
    if (op === 'fill') { for (let i = 0; i < a[0]; i++) at.watch.add({ at: i, appMB: a[1] + i * a[2], processes: 3, openHandles: i }); return at.watch.samples().length; }
    if (op === 'verdict') return at.watch.verdict();
    if (op === 'ends') { const s = at.watch.samples(); return [s[0], s.at(-1)]; }
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'why agents are held', steps: [['words'], ...[{}, { safe: true }, { stopped: true }, { safe: true, stopped: true }].map((x) => ['hold', [x]])] },
    { name: 'nothing was read', steps: [['examine', [{}, T]], ['examine', [{ disk: { failed: 'it could not be read (EIO)' }, tools: { failed: '' }, other: 1 }, T]]] },
    ...Object.entries(every).map(([id, list]) => ({ name: 'the check of ' + id, steps: list.map((v) => ['one', [{ [id]: v }, T]]) })),
    { name: 'the worst finding decides', steps: [{ catalogue: { worlds: 1 }, disk: { freeBytes: 9 * GB } }, Object.fromEntries(Object.keys(every).map((k) => [k, { databases: every.databases[1], settings: [], catalogue: { worlds: 2 }, runner: { active: true }, 'worker-link': {}, schedules: {}, failures: {}, disk: { freeBytes: 9 * GB }, backup: { at: T, verified: true }, record: { checkedAt: 1 }, 'memory-growth': { state: 'steady', line: 'Flat.' }, tools: [] }[k]]))].flatMap((x) => [['examine', [x, T]], ['examine', [{ ...x, failures: { count: 2 } }, T]], ['examine', [{ ...x, failures: { count: 2 }, record: { damaged: true } }, T]]]) },
    ...[['steady memory', [grow(59, 400, 0), ['verdict'], grow(1, 400, 0), ['verdict'], ['ends'], grow(150, 401.5, 0), ['ends'], ['verdict']]], ['rising memory', [grow(70, 500, 0), grow(20, 900, 0), ['verdict']]], ['over the ratio but not by enough', [grow(40, 100, 0), grow(40, 350, 0), ['verdict']]], ['by enough but not over the ratio', [grow(40, 2000, 0), grow(40, 2500, 0), ['verdict']]],
      ['exactly at both lines', [grow(40, 600, 0), grow(40, 900, 0), ['verdict'], grow(200, 1, 7.25), ['verdict'], ['ends']]]].map(([name, steps]) => ({ name, steps })),
  ],
};
