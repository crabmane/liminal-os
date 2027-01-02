import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { LayoutStore } = require('../../src/core/layout.js');
const { ConstructionStore } = require('../../src/core/construction.js');
const S = 'after-hours', DB = 'housing.db';
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const D1 = 'aaaaaaaa-0000-4000-8000-000000000001', D2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const T = 1_767_000_000_007, at = new Date(T).toISOString();
const claim = (departmentId, expectedRevision, expectedBuiltAt = at) => ({ departmentId, expectedRevision, expectedBuiltAt });
// The last argument of build is the list of projects that exist; of claimProperty, the departments.
export default {
  open(dir, now) { const layout = new LayoutStore(dir); return { layout, build: new ConstructionStore(layout), now, close: () => layout.close() }; },
  call({ layout, build, now }, op, a) {
    if (op === 'build') return build.build(a[0], a[1], a[2], { projectExists: (p) => (a[3] ?? []).includes(p), now: () => new Date(now()).toISOString() });
    if (op === 'claimProperty') return build.claimProperty(a[0], a[1], a[2], { departmentExists: (d) => (a[3] ?? []).includes(d) });
    if (op === 'seed') return layout.seed(a[0]);
    if (['catalog', 'list', 'demolish'].includes(op)) return build[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'what can be built', now: T, steps: [['catalog'], ['list', [S]], ['@db', [DB]]] },
    { name: 'one building in a wing, saved per seed', now: T, steps: [['build', [S, [1, 0], { kind: 'server_room' }]], ['build', [S, [1, 0], { kind: 'commons' }]], ['@clock', [T + 86_400_000]], ['build', [S, [1, 1], { kind: 'project_lab', projectId: 'p1' }, ['p1']]], ['build', [S, [2, 0], { kind: 'commons', projectId: 'ignored' }]],
      ['build', [S, [-3, 1], { kind: 'hr_department' }]], ['build', [S, [4096, -4096], { kind: 'relay_tower' }]], ['demolish', [S, [2, 0]]], ['demolish', [S, [2, 0]]], ['demolish', [S, [5, 5]]], ['@reopen'], ['list', [S]],
      ['seed', ['moonbean']], ['list', ['moonbean']], ['list', [S]], ['build', ['moonbean', [1, 0], { kind: 'plugin_store' }]], ['seed', [S]], ['list', [S]], ['@db', [DB]]] },
    { name: 'places and orders that are refused', now: T, steps: [...[[0, 0], [-1, 1], [-2, 2], [-1, 0], [-5, 0], [-5, -5], [4097, 0], [1.5, 1], [1], [1, 2, 3], ['1', 1], [null, 1], null, 'x', {}].flatMap((p) => [['build', [S, p, { kind: 'commons' }]], ['demolish', [S, p]]]),
      ...[{ kind: 'casino' }, { kind: 'toString' }, { kind: 7 }, {}, null, 'commons', ['commons'], { kind: 'project_lab' }, { kind: 'project_lab', projectId: 5 }, { kind: 'project_lab', projectId: 'p2' }].map((o) => ['build', [S, [1, 1], o, ['p1']]]),
      ['build', ['other-seed', [3, 0], { kind: 'commons' }]], ['build', [null, [3, 0], { kind: 'commons' }]], ['list', ['other-seed']], ['list', ['']], ['demolish', ['other-seed', [3, 0]]], ['claimProperty', ['other-seed', [3, 0], claim(null, null)]], ['list', [S]]] },
    { name: 'sixty-four buildings and no more', now: T, steps: [['@sql', [DB, `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<63) INSERT INTO building SELECT 'old seed',i,3,'commons',NULL,'${at}' FROM n`]], ['build', [S, [1, 0], { kind: 'commons' }]], ['build', [S, [9, 9], { kind: 'commons' }]], ['build', [S, [1, 0], { kind: 'hr_department' }]], ['demolish', [S, [1, 0]]], ['build', [S, [9, 9], { kind: 'commons' }]]] },
    { name: 'whose property it is', now: T, steps: [['build', [S, [1, 0], { kind: 'server_room' }], 'b'], ['claimProperty', [S, [1, 0], claim(null, { $: 'b.claim.revision' })]], ['claimProperty', [S, [1, 0], claim(D1, { $: 'b.claim.revision' }), [D1]], 'c'], ['claimProperty', [S, [1, 0], claim(D2, { $: 'b.claim.revision' }), [D1, D2]]],
      ['claimProperty', [S, [1, 0], claim(D2, { $: 'c.claim.revision' }), [D1]]], ['claimProperty', [S, [1, 0], claim(D1, { $: 'c.claim.revision' }), []]], ['claimProperty', [S, [1, 0], claim(D1, { $: 'c.claim.revision' }), [D1]]], ['@reopen'], ['list', [S]], ['claimProperty', [S, [1, 0], claim(D2, { $: 'c.claim.revision' }), [D2]], 'd'],
      ['claimProperty', [S, [1, 0], claim(null, { $: 'd.claim.revision' })]], ['claimProperty', [S, [2, 0], claim(null, null)]], ['claimProperty', [S, [0, 0], claim(null, null)]], ['demolish', [S, [1, 0]]], ['build', [S, [1, 0], { kind: 'commons' }]], ['claimProperty', [S, [1, 0], claim(D1, { $: 'b.claim.revision' }), [D1]]], ['@db', [DB]]] },
    { name: 'labels that are refused', now: T, steps: [['build', [S, [1, 0], { kind: 'server_room' }]], ...[null, 'x', [], {}, { ...claim(D1, id(1)), more: 1 }, { departmentId: null, expectedRevision: null }, { departmentId: null, expectedRevision: null, other: at }, claim('me', id(1)), claim(5, id(1)), claim(D1.toUpperCase(), id(1)), claim(D1, 'x'), claim(D1, 3),
      claim(D1, id(1), 5), claim(D1, id(1), 'x'.repeat(65)), claim(D1, id(1), 'é'.repeat(64)), claim(D1, id(1), 'x'.repeat(64)), claim(D1, null), claim(D1, id(2))].map((c) => ['claimProperty', [S, [1, 0], c, [D1]]]), ['list', [S]]] },
    { name: 'a profile from before labels, and damaged rows', now: T, steps: [['build', [S, [1, 0], { kind: 'server_room' }]], ['build', [S, [2, 0], { kind: 'commons' }]], ['build', [S, [3, 0], { kind: 'commons' }]], ['build', [S, [4, 0], { kind: 'commons' }]], ['@sql', [DB, 'DROP TABLE building_claim']], ['@reopen'], ['list', [S]], ['claimProperty', [S, [1, 0], claim(null, null)]], ['claimProperty', [S, [1, 0], claim(D1, null), [D1]]],
      ['@sql', [DB, `INSERT INTO building_claim VALUES('${S}',2,0,'not a department','${id(1)}'),('${S}',3,0,'${D1}','short'),('${S}',4,0,'${D1}','${'g'.repeat(36)}'),('${S}',6,0,'${D1}','${id(9)}')`]], ['list', [S]], ['build', [S, [6, 0], { kind: 'commons' }]], ['claimProperty', [S, [2, 0], claim(D1, null), [D1]]],
      ['@sql', [DB, "UPDATE building SET kind='casino' WHERE x=3; UPDATE building SET kind='constructor' WHERE x=4"]], ['list', [S]], ['build', [S, [3, 0], { kind: 'commons' }]], ['build', [S, [4, 0], { kind: 'commons' }]], ['claimProperty', [S, [3, 0], claim(null, null)]], ['demolish', [S, [3, 0]]], ['@db', [DB]]] },
  ],
};
