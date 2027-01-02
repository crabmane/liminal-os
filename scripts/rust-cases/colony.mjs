import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Colony, TICK_MS } = require('../../src/core/colony.js');
export const DB = 'colony.db', T = 1_767_000_000_000, P = 'p1';
export const people = [{ id: 'a1', label: 'Ada', role: 'Builder' }, { id: 'b2', label: 'Bo', role: 'Reviewer' }, { id: 'c3', label: 'Cy', role: 'Researcher' }];
export const team = (sessions = [], profiles = people) => ({ profiles, sessions, receipts: [] });
export const job = (status, id = 's1', more = {}) => ({ id, staff: 'a1', title: 'Ship the dock', status, history: [], ...more });
export const none = team();
export const after = (ticks) => ['@clock', [T + ticks * TICK_MS]];
// Ids are counted here, so every new faction starts out with the same one; it is renamed to make room.
const rename = (id) => ['@sql', [DB, `UPDATE factions SET id='${id}' WHERE id='f-00000000'; UPDATE faction_relations SET a='${id}' WHERE a='f-00000000'; UPDATE faction_relations SET b='${id}' WHERE b='f-00000000'`]];
export const relations = (value) => ['@sql', [DB, `UPDATE faction_relations SET value=${value}`]];
export default {
  open: (dir, now) => new Colony(dir, { now }),
  call(c, op, a) {
    if (['sync', 'assignJob', 'createFaction', 'assignFaction', 'truce', 'chatLog', 'chatSave'].includes(op)) return c[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a new colony', now: T, steps: [['sync', [null, none]], ['@db', [DB]], ['sync', [P, none]], ['sync', [P, none]], ['sync', ['p2', team([], [])]], ['@reopen'], ['sync', [P, none]], ['@db', [DB]]] },
    { name: 'real sessions move the game once', now: T, steps: [['sync', [P, team([job('done')])]], ['sync', [P, team([job('active', 's2')])]], after(3), ['sync', [P, team([job('active', 's2')])]],
      ['sync', [P, team([job('done', 's2', { history: [{ kind: 'handoff', staff: 'a1', prior: 'b2' }, { kind: 'handoff', staff: 'a1', prior: null }, { kind: 'handoff', staff: 'a1', prior: 'a1' }, { kind: 'handoff', staff: 'c3', prior: 'gone' }, { kind: 'status', staff: 'c3', prior: 'b2' }] })])]], ['sync', [P, team([job('done', 's2')])]],
      ['sync', [P, team([job('active', 's3')])]], ['sync', [P, team([job('blocked', 's3')])]], ['sync', [P, team([job('queued', 's3', { staff: 'gone' })])]], ['sync', [P, team([job('done', 's3', { staff: 'gone', title: 'x'.repeat(72) })])]], ['@db', [DB]]] },
    { name: 'people who leave and arrive', now: T, steps: [['sync', [P, none]], ['chatSave', [P, none, 'b2', 'hello', { route: 'local', model: 'm', text: 'hi' }]], ['sync', [P, team([], people.slice(0, 1))]], ['chatLog', [P, none, 'b2']], ['sync', [P, team([], [...people, { id: 'z9', label: 'Zed', role: 'Stranger' }])]],
      ['@sql', [DB, "DELETE FROM factions WHERE id='lantern'"]], ['sync', [P, team([], [...people, { id: 'y8', label: 'Yo', role: 'Builder' }])]], ['@sql', [DB, 'DELETE FROM factions; DELETE FROM faction_members']], ['sync', [P, none]], after(2), ['sync', [P, none]]] },
    { name: 'factions', now: T, steps: [...[{ name: 'Rust', color: 'red' }, { name: 'lantern guild', color: '#112233' }, { name: 'Bad\u0007', color: '#112233' }, { name: '', color: '#112233' }, { name: 'x'.repeat(41), color: '#112233' }, { name: 'Rust', color: '#11223' }, { name: 'Rust', color: '#11223g' }, { name: 'Rust', color: 5 }, { name: 'Rust', color: '#112233', motto: 'x'.repeat(81) },
      { name: 'Rust', color: '#112233', motto: null }, { name: 'Rust', color: '#112233', motto: ' ' }, { name: 'Rust', color: '#112233', id: 'x' }, { color: '#112233' }, null, [], 'x'].map((x) => ['createFaction', [P, none, x]]),
      ['createFaction', [P, none, { name: ' Rust Weavers ', color: '#AA3311', motto: 'Mend it twice.' }]], ['createFaction', [P, none, { name: 'Four', color: '#000000' }]], rename('f-aaaa'), ['createFaction', [P, none, { name: 'Four', color: '#000000', motto: '' }]], rename('f-0aaa'), ['createFaction', [P, none, { name: 'Five', color: '#abcdef' }]], ['createFaction', [P, none, { name: 'Seven', color: '#000000' }]],
      ['assignFaction', [P, none, { staff: 'c3', faction: 'f-0aaa' }]], ['assignFaction', [P, none, { staff: 'c3', faction: 'nope' }]], ['assignFaction', [P, none, { staff: 'nope', faction: 'f-0aaa' }]], ['assignFaction', [P, none, { staff: 5, faction: 'f-0aaa' }]], ['assignFaction', [P, none, { staff: 'c3' }]], ['assignFaction', [P, none, { staff: 'c3', faction: 'f-0aaa', x: 1 }]], ['createFaction', ['p2', none, { name: 'Four', color: '#000000' }]], ['@db', [DB]]] },
    { name: 'jobs that are refused', now: T, steps: [{ staff: 'a1', job: 'shell' }, { staff: 'a1', job: 'toString' }, { staff: 'a1' }, { staff: 'zz', job: 'generator' }, { job: 'generator' }, { staff: 'a1', job: 'generator', run: 'x' }, null, []].map((x) => ['assignJob', [P, none, x]]) },
    { name: 'truces cost rations', now: T, steps: [...[{ a: 'choir', b: 'choir' }, { a: 'choir', b: 'nope' }, { a: 5, b: 'choir' }, { a: 'choir' }, { a: 'choir', b: 'lantern', c: 1 }, null].map((x) => ['truce', [P, none, x]]), ['truce', [P, none, { a: 'lantern', b: 'choir' }]], relations(95), ['truce', [P, none, { a: 'choir', b: 'lantern' }]], ['@sql', [DB, 'DELETE FROM faction_relations']], ['truce', [P, none, { a: 'tidewater', b: 'lantern' }]],
      ['truce', [P, none, { a: 'lantern', b: 'choir' }]], ['truce', [P, none, { a: 'lantern', b: 'choir' }]], ['sync', [P, none]]] },
    { name: 'talking with the crew', now: T, steps: [['chatLog', [null, none, 'a1']], ['chatLog', [P, none, 'zz']], ['chatLog', [P, none, null]], ['chatLog', [P, none, 'a1']], ['chatSave', [P, none, 'zz', 'x', { route: 'local', model: 'm', text: 'y' }]], ['chatSave', [P, none, 'a1', 'How is it going?', { route: 'local', model: 'llama', text: 'Slowly. 🌃' }]], ['@clock', [T + 9]], ['chatSave', [P, none, 'a1', 'And now?', { route: 'cloud', model: 'm', text: 'Fine.' }]], ['sync', [P, none]],
      ['@sql', [DB, "WITH RECURSIVE n(i) AS (SELECT 5 UNION ALL SELECT i+1 FROM n WHERE i<40) INSERT INTO crew_chat SELECT i,'p1','a1',1,'you','local','m','line '||i FROM n; INSERT INTO crew_chat VALUES(41,'p1','b2',1,'you','local','m','other')"]], ['chatSave', [P, none, 'a1', 'last', { route: 'local', model: 'm', text: 'one' }]], ['chatLog', [P, none, 'b2']], ['@db', [DB]]] },
    { name: 'sixty events are kept', now: T, steps: [['sync', [P, none]], ['@sql', [DB, "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<60) INSERT INTO colony_events SELECT i,'p1',0,0,'sim','e' FROM n; INSERT INTO colony_events VALUES(61,'p2',0,0,'sim','other')"]], ['truce', [P, none, { a: 'lantern', b: 'choir' }]], ['@db', [DB]]] },
  ],
};
