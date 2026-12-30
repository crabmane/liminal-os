import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Mall } = require('../../src/core/shift.js');
const { WorkflowGraphs, normalize, DEMO } = require('../../src/core/workflow-graph.js');
const DB = 'mall.db', P = { $: 'p.id' }, Q = { $: 'q.id' }, nobody = '00000000-0000-4000-8000-0000000000ff';
const README = '00000000-0000-4000-8000-000000000001/README.md';
const demo = (change) => { const d = structuredClone(DEMO); change?.(d); return d; };
const step = (i, more) => demo((d) => Object.assign(d.steps[i], more));
const wide = (name = 'Wide') => ({ name, steps: [{ id: 'z', kind: 'collect', after: ['d2', 'd1', 'i'] }, { id: 'd1', kind: 'draft', after: ['r'] }, { id: 'd2', kind: 'draft', after: ['r', 'v2'] }, { id: 'r', kind: 'review', after: ['v1'] }, { id: 'v1', kind: 'verify', after: ['c'] }, { id: 'v2', kind: 'verify', after: ['c'] }, { id: 'i', kind: 'inspect', after: ['r'] }, { id: 'c', kind: 'check', after: [] }] });
const start = [['claim', ['single'], 'p'], ['claim', ['two'], 'q'], ['save', [{ definition: demo() }], 'v']];
const go = (p, save) => ['start', [p, { version: { $: 'v.id' }, sha: { $: 'v.sha' }, approved: true }], save];
const decide = (run, approved, more) => ['decide', [P, { run, step: 'owner-review', approved, ...more }]];
const many = (table, row, n) => ['@sql', [DB, `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<${n}) INSERT INTO ${table} SELECT ${row} FROM n`]];
export default {
  open(dir, now) { const mall = new Mall(dir, { now }); const graphs = new WorkflowGraphs(mall); return { mall, graphs, close: () => mall.close() }; },
  call({ mall, graphs }, op, a) {
    if (['claim', 'pause', 'receipt', 'events'].includes(op)) return mall[op](...a);
    if (op === 'normalize') return normalize(a[0]);
    if (['version', 'save', 'preview', 'list', 'get', 'replay', 'artifact', 'start', 'decide'].includes(op)) return graphs[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'recipes that are read or refused', steps: [demo(), demo((d) => d.steps.reverse()), wide(), wide(' trimmed '), JSON.stringify(demo()), '{', '', 'null', ' '.repeat(8193), JSON.stringify(demo()) + ' '.repeat(100), null, [], 5, {}, { ...demo(), more: 1 }, { ...demo(), name: 5 }, { ...demo(), name: ' ' }, { ...demo(), name: 'x'.repeat(91) }, { ...demo(), name: 'a\u200bb' }, { ...demo(), name: 'a\tb' }, { ...demo(), steps: {} },
      demo((d) => d.steps.length = 4), demo((d) => d.steps.push(...Array.from({ length: 7 }, (_, i) => ({ id: 'x' + i, kind: 'inspect', after: ['check-links'] })))),
      step(1, { more: 1 }), step(1, { id: 'Bad' }), step(1, { id: '9a' }), step(1, { id: 'a'.repeat(37) }), step(1, { id: 5 }), step(1, { id: 'check-links' }), step(1, { kind: 'shell' }), step(1, { kind: ['check'] }), step(1, { after: 'check-links' }), step(1, { after: ['check-links', 'check-links'] }), step(1, { after: ['verify-patch'] }), step(1, { after: [5] }), step(1, { after: Array.from({ length: 9 }, (_, i) => 'a' + i) }),
      step(1, { after: ['missing'] }), step(1, { after: ['owner-review'] }), step(1, { after: [] }), step(0, { kind: 'inspect' }), step(3, { after: ['verify-patch'] }), step(3, { kind: 'inspect' }), step(1, { kind: 'inspect' }), step(4, { kind: 'inspect' }), step(2, { kind: 'check' }), demo((d) => { d.steps[3].after = ['review-scope']; d.steps[4].after.push('verify-patch'); }),
      demo((d) => { d.steps[4].after = ['verify-patch']; d.steps[5].after.push('owner-review'); }), demo((d) => { d.steps[5].kind = 'inspect'; })].map((v) => ['normalize', [v]]) },
    { name: 'versions that never change', steps: [...start, ['save', [{ definition: wide(), previous: 1 }]], ['save', [{ definition: JSON.stringify(demo()), previous: null }]], ['save', [{ definition: demo(), previous: 9 }]], ['save', [{ definition: demo(), previous: 0 }]], ['save', [{ definition: {}, previous: 9 }]], ['save', [{}]], ...[1, 2, 0, '1', null, 8].map((v) => ['version', [v]]), ['preview', [P, 2]], ['preview', [nobody, 2]], ['preview', [P, 7]], ['list', [P]], ['list', ['x']],
      ['@sql', [DB, "INSERT INTO graph_versions VALUES(9,NULL,1,'{}','no',5)"]], ['version', [9]], ['list', [P]], ['@reopen'], ['@sql', [DB, "INSERT INTO graph_versions VALUES(10,NULL,1,'{}','44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a',5)"]], ['version', [10]], ['@db', [DB]]] },
    { name: 'a hundred versions', steps: [...start, many('graph_versions', "NULL,NULL,1,'{}','x',5", 98), ['save', [{ definition: demo() }]], ['save', [{ definition: demo() }]]] },
    { name: 'a run that is approved', steps: [...start, ['start', [P, { version: 1, sha: 'x', approved: true }]], ['start', [P, { version: 1, sha: { $: 'v.sha' } }]], ['start', [P, { version: 5, approved: true }]], ['start', [nobody, { version: 1, sha: { $: 'v.sha' }, approved: true }]], go(P, 'r'), ['artifact', [P, { run: 1, step: 'handoff-draft' }]], ['replay', [Q, 1]], ['replay', [P, 0]], ['get', [P, 1]],
      ['decide', [P, {}]], decide(1, 'yes'), decide(1, true, { step: 'BAD' }), decide(1, true, { step: 'verify-patch' }), decide(1, true, { step: 'gone' }), decide(7, true), decide(0, true), ['decide', [Q, { run: 1, step: 'owner-review', approved: true }]], ['@reopen'], ['pause', [true]], decide(1, true), ['pause', [false]], decide(1, true), decide(1, true), ['replay', [P, 1]],
      ['artifact', [P, { run: 1, step: 'handoff-draft' }]], ['artifact', [P, { run: 1, step: 'outbox' }]], ['artifact', [P, { run: 1 }]], ['artifact', [P, { run: 1, step: 'Bad' }]], ['artifact', [Q, { run: 1, step: 'handoff-draft' }]], ['receipt', [1]], ['events'], ['@sql', [DB, "UPDATE graph_steps SET evidence=replace(evidence,'Draft for','Draft of') WHERE step='handoff-draft'"]], ['artifact', [P, { run: 1, step: 'handoff-draft' }]], ['list', [P]], ['@db', [DB]]] },
    { name: 'runs that end early', steps: [...start, go(P), ['pause', [true]], decide(1, false), ['pause', [false]], go(Q), go(P), ['@write', [README, 'changed\n']], decide(3, true), go(P), ['@remove', [README]], decide(4, true), ['list', [P]], ['events']] },
    { name: 'a sample that is lost before the review', steps: [...start, go(P), ['@remove', [README]], decide(1, true)] },
    { name: 'branches that wait for a review of their own', steps: [['claim', ['varied'], 'p'], ['save', [{ definition: wide() }], 'v'], go(P), ['decide', [P, { run: 1, step: 'r', approved: true }]], go(P), ['decide', [P, { run: 2, step: 'r', approved: false }]], ['artifact', [P, { run: 1, step: 'd2' }]], ['@db', [DB]]] },
    { name: 'eighty runs of one project', steps: [...start, many('graph_runs', "NULL,1,(SELECT id FROM projects WHERE mode='single'),'x',NULL,'waiting',5", 79), go(P), go(P), go(Q)] },
  ],
};
