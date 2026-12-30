import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
const require = createRequire(import.meta.url);
const { Colony } = require('../../src/core/colony.js');
const { CrewLife } = require('../../src/core/crew-life.js');
const { Casebook, caseActions, LEADS } = require('../../src/core/casebook.js');
const T = 1_767_000_000_000, DB = 'colony.db', H = 'harness.db', uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const act = (at, pick) => ['step', [{ do: 'act', at, ...(pick ? { pick } : {}) }]];
const lead = (id) => LEADS.find((l) => l.id === id).steps.map((s) => act(s.at, s.answer));
const begin = [act('hypernet'), act('nexus')];
const file = (...rest) => rest.map((x) => ['caseStep', [typeof x === 'string' ? { do: 'bureau-' + x } : x]]);
const done = (id, task, data = '{"status":"done"}', at = T) => `INSERT INTO events VALUES(${id},${at},'task.state','a1','${uuid(task)}','${data}');`;
const task = (n, status = 'done', finished = 5, agent = 'a1') => `INSERT INTO tasks VALUES('${uuid(n)}','${agent}','${status}',${finished});`;
const work = (sql) => ['@sql', [H, sql]];
export default {
  open(dir, now) {
    const colony = new Colony(dir, { now }), life = new CrewLife(colony.db, { now }), book = new Casebook(colony.db);
    // The few columns of the harness that the case reads.
    const db = new DatabaseSync(path.join(dir, H));
    db.exec('CREATE TABLE IF NOT EXISTS agents(id TEXT, name TEXT); CREATE TABLE IF NOT EXISTS tasks(id TEXT, agent_id TEXT, status TEXT, finished_at INTEGER); CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER, type TEXT, agent_id TEXT, task_id TEXT, data TEXT)');
    const harness = { get: (sql, ...a) => db.prepare(sql).get(...a) ?? null, agents: () => db.prepare('SELECT id,name FROM agents ORDER BY rowid').all() };
    return { book, life, actions: caseActions(harness, book, life), close() { db.close(); colony.close(); } };
  },
  call({ book, life, actions }, op, a) {
    if (op === 'view' || op === 'step') return book[op](...a);
    if (op === 'offer') return life[op](...a);
    if (op === 'caseBook' || op === 'caseStep') return actions[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'before the ticket', now: T, steps: [['view'], act('nexus'), act('residential'), act('basement'), act(5), ['step', [null]], ['step', [[]]], ['step', ['act']], ['step', [{}]], ['step', [{ do: 'dance' }]], ['step', [{ do: 'end', choice: 'market' }]], ['step', [{ do: 'act' }]], act('hypernet'), act('hypernet'), act('nexus'), act('botanical'), ['@db', [DB]]] },
    { name: 'the whole case, once', now: T, steps: [...begin, ...lead('where'), act('residential'), ...lead('how'), act('botanical'), act('mall'), act('industrial'), act('industrial', 'gap'), act('industrial', 'fast'), act('industrial', 'mirror'), act('observatory', '0013'), ['step', [{ do: 'end', choice: 'market' }]], act('botanical'), ['step', [{ do: 'end' }]], ['step', [{ do: 'end', choice: 'toString' }]], ['step', [{ do: 'end', choice: 'market' }]], ['step', [{ do: 'end', choice: 'garden' }]], act('botanical'), ['@reopen'],
      ['view', [{ voice: '  Ada  ', miniature: ['Bo', ' Cy '] }]], ['view', [{ voice: ' ', miniature: ['Bo', ''] }]], ['view', [{ voice: 'x'.repeat(70), miniature: ['Bo'] }]], ['step', [{ do: 'shelve' }]], act('botanical'), ['step', [{ do: 'end', choice: 'market' }]], ['step', [{ do: 'reopen' }]], ['step', [{ do: 'reset' }]], ['@db', [DB]]] },
    { name: 'names from the crew', now: T, steps: [['caseBook'], work("INSERT INTO agents VALUES('a1','Ada'),('b2','Bo'),('c3','Cy'),('d4','Di')"), ['caseBook'], ...[['a1', 'b2'], ['a1', 'c3'], ['a1', 'd4'], ['b2', 'c3'], ['b2', 'd4'], ['c3', 'd4']].map(([a, b]) => ['offer', [{ a, b }]]), ['caseBook'], ['caseStep', [{ do: 'act', at: 'hypernet' }]], ['caseStep', [{ do: 'act', at: 'hypernet' }]], ['caseStep', [null]]] },
    { name: 'the folio of the Midnight Bureau', now: T, steps: [...file('file', 'enable', 'file', 'examine'), work(task(1, 'running') + done(1, 1)), ...file('file'), work(task(2, 'done', 'NULL') + done(2, 2) + task(3) + done(3, 3, '{"status":"running"}') + task(4) + done(4, 4, 'not json') + task(5, 'done', 5, 'zz') + done(5, 5)), ...file('file'), work(`INSERT INTO tasks VALUES('odd','a1','done',5); INSERT INTO events VALUES(6,1,'task.state','a1','odd','{"status":"done"}')`), ...file('file'), work(task(7) + done(7, 7) + task(8) + done(8, 8)),
      ...file('file', 'file', 'nothing', { do: 'bureau-decide', choice: 'seal' }, { do: 'bureau-file', more: 1 }, { do: 'bureau-decide' }, { do: 'bureau-examine', choice: 'seal' }, 'examine', 'examine', { do: 'bureau-decide', choice: 'burn' }, { do: 'bureau-decide', choice: 'constructor' }, { do: 'bureau-decide', choice: 'seal' }, 'file'), ['@reopen'], ...file('disable', 'examine', 'enable'), work(task(9) + done(9, 9)), ...file('file'), work("UPDATE tasks SET status='failed' WHERE id LIKE '%9'"), ['caseBook'], ...file('examine', 'file', 'examine', { do: 'bureau-decide', choice: 'archive' }), work(task(10) + done(10, 10) + 'DELETE FROM events WHERE id<10'), ...file('file'), ['@db', [DB]]] },
  ],
};
