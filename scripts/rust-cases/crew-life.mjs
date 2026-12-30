import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Colony } = require('../../src/core/colony.js');
const { CrewLife, scene } = require('../../src/core/crew-life.js');
const DB = 'colony.db', T = 1_767_000_000_000, AB = { a: 'a', b: 'b' };
const one = (id, name) => ({ id, name });
const ada = one('a4', 'Ada'), bo = one('a5', 'Bo'), june = one('a2', ' JUNE '), kit = one('a1', 'Kit'), moss = one('a3', 'Moss');
const agent = (id, name, more) => ({ id, name, profession: 'Engineer', state: 'idle', scripted: false, ...more });
const agents = [agent('a2', 'June', { scripted: 1 }), agent('a1', 'Kit', { state: 'working' }), agent('a3', 'Moss'), agent('a4', 'Ada')];
const tasks = [['a2', 'done'], ['a1', 'running'], ['a2', 'queued'], ['a1', 'blocked'], ['a3', 'failed'], ['a3', 'cancelled'], ['zz', 'queued'], [null, 'done']].map(([agentId, status], i) => ({ agentId, status, title: 'task ' + i }));
const review = (a, b, count) => ({ a, b, author: { name: 'June' }, reviewer: { name: 'Moss' }, work: { title: 'File the directories' }, via: 'workflow “Review finished work”', count });
export default {
  open(dir, now) { const colony = new Colony(dir, { now }), life = new CrewLife(colony.db, { now }); return { life, close: () => colony.close() }; },
  call({ life }, op, a) {
    if (op === 'scene') return scene(...a);
    if (['pair', 'bonds', 'offer', 'choose', 'forget', 'view'].includes(op)) return life[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'the story of a pair', steps: [[june, kit], [kit, june], [moss, kit], [june, moss], [moss, one('a0', 'Moss')], [ada, bo], [bo, ada], ...['0', '1', '2', '3', 'é', '🌃'].map((x) => [ada, one(x, 'N' + x)]), [ada, ada], [one('p', '$& and $$'), one('q', "$1 $` $' $")], [one('p', '{b}'), one('q', '{a}')], [one('p', '{b}'), one('r', '$&')], [one('p', '{b}'), one('t', '$&')]].map((a) => ['scene', a]) },
    { name: 'friendships and the choices in them', now: T, steps: [['bonds'], ['@db', [DB]], ['offer', [{ a: 'b', b: 'a' }]], ['choose', [{ ...AB, part: 'scene', to: 'watched' }]], ['@clock', [T + 5]], ['offer', [AB]], ['choose', [{ a: 'b', b: 'a', part: 'decoration', to: 'placed' }]], ['choose', [{ ...AB, part: 'decoration', to: 'stored' }]], ['choose', [{ ...AB, part: 'scene', to: 'skipped' }]], ['choose', [{ ...AB, part: 'bench', to: 'held' }]],
      ['offer', [{ a: 'Z', b: 'a', more: 1 }]], ['@reopen'], ['bonds'], ['forget', [{ a: 'b', b: 'a' }]], ['forget', [AB]], ['bonds']] },
    { name: 'choices that are refused', now: T, steps: [['offer', [AB]], ...[{ part: 'scene', to: 'offered' }, { part: 'made_at', to: '1' }, { part: 'toString', to: 'x' }, { part: 'scene', to: 'placed' }, { part: 'scene' }, { to: 'watched' }, { part: 'scene', to: 'watched', extra: 1 }, { b: 'a', part: 'scene', to: 'watched' }, { b: null, part: 'scene', to: 'watched' }, { b: 'z', part: 'scene', to: 'watched' }].map((x) => ['choose', [{ ...AB, ...x }]]), ...[null, [], ['a'], 'x', {}].map((x) => ['choose', [x]]), ['bonds']] },
    { name: 'pairs that are refused', steps: [null, [], 'x', {}, { a: 'a' }, { a: 'a', b: 'a' }, { a: '', b: 'a' }, { a: 5, b: 'a' }, { a: 'x'.repeat(81), b: 'a' }, { a: '🌃'.repeat(41), b: 'a' }, { a: 'x'.repeat(80), b: 'a' }, { a: '\uffff', b: '🌃' }].flatMap((x) => [['pair', [x]], ['offer', [x]], ['forget', [x]]]) },
    { name: 'sixty friendships and no more', now: T, steps: [['@sql', [DB, "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<59) INSERT INTO crew_bonds(a,b,made_at) SELECT 'x','y'||i,1 FROM n"]], ['offer', [AB]], ['offer', [{ a: 'x', b: 'z' }]], ['offer', [{ a: 'y1', b: 'x' }]], ['forget', [AB]], ['offer', [{ a: 'x', b: 'z' }]]] },
    { name: 'Crew Quarters', now: T, steps: [['view', [{}]], ...[['a1', 'a2'], ['a3', 'a2'], ['a2', 'zz'], ['a4', 'a1']].map(([a, b]) => ['offer', [{ a, b }]]), ['choose', [{ a: 'a1', b: 'a2', part: 'bench', to: 'held' }]],
      ['view', [{ agents, tasks, reviews: [review('a3', 'a2', 2), review('a2', 'zz', 1), review('a2', 'a3', 5)], pairings: [{ a: 'a4', b: 'a3' }, { a: 'a2', b: 'a3' }, { a: 'yy', b: 'a3' }] }]], ['view', [{ agents: [...agents, agent('a1', 'Kit the second')] }]], ['@db', [DB]]] },
  ],
};
