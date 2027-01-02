import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
const seals = createRequire(import.meta.url)('../../src/core/record-seal.js');
const T = 1_767_000_000_000, DB = 'record.db', z = (c) => c.repeat(64), sql = (s) => ['@sql', [DB, s]];
const whole = (v) => ({ version: 1, begunAt: 5, begunWith: 3, points: [], head: null, sealedAt: null, breaks: [], ...v });
const sealed = (points, head, more) => whole({ points, head, sealedAt: 9, ...more });
const seal = [['extend', [T]], ['code']], compare = ['verify'];
// Runs a walk to its end and says how often it paused.
function end(walk) { let pauses = 0; for (;;) { const s = walk.next(); if (s.done) return { pauses, value: s.value }; pauses++; } }
export default {
  open(dir) {
    const db = new DatabaseSync(path.join(dir, DB));
    db.exec('CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, type TEXT NOT NULL, agent_id TEXT, task_id TEXT, data TEXT NOT NULL)');
    return { db, h: { all: (q, ...a) => db.prepare(q).all(...a) }, seal: seals.begin(T, 0), close: () => db.close() };
  },
  call(at, op, a) {
    if (op === 'record') { for (let i = a[0]; i <= a[1]; i++) at.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?)').run(i, T + i, 'check.run', i % 3 ? 'agent-' + i % 3 : null, i % 2 ? 'task "' + i + '"' : null, JSON.stringify({ n: i, text: 'é\u2028\n' })); return null; }
    if (op === 'begin') return (at.seal = seals.begin(...a));
    if (op === 'read') return (at.seal = seals.read(a[0]));
    if (op === 'code') return seals.code(at.seal.head);
    if (op === 'parse') return seals.parse(a[0]);
    if (op === 'verify') return end(seals.verify(at.h, at.seal));
    if (op === 'extend') { const r = end(seals.extend(at.h, at.seal, a[0])); at.seal = r.value; return r; }
    if (op === 'matches') return end(seals.matches(at.h, seals.parse(a[0])));
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'an empty record', steps: [...seal, compare, ['begin', [T, 7]], ...seal] },
    { name: 'a record that grows', steps: [['record', [1, 1]], ...seal, ['record', [2, 99]], ...seal, ['record', [100, 101]], ...seal, compare, ...seal, ['record', [102, 1230]], ...seal, ['code', [], 'code'], compare, ['matches', [{ $: 'code' }]], ['record', [1231, 1233]], ...seal, ['matches', [{ $: 'code' }]], ['matches', ['999999.' + z('0')]], ['matches', ['5.' + z('0')]]] },
    { name: 'pauses fall between whole pages', steps: [['record', [1, 500]], ...seal, compare, ['record', [501, 1000]], ...seal, compare] },
    ...[['a changed word', "UPDATE events SET data=replace(data,'text','test') WHERE id=250"], ['a changed time', 'UPDATE events SET at=at+1 WHERE id=250'], ['a removed event', 'DELETE FROM events WHERE id=250'], ['a sealed point removed', 'DELETE FROM events WHERE id=300'],
      ['another kind', "UPDATE events SET type='check.edited' WHERE id=250"], ['another agent', "UPDATE events SET agent_id=NULL WHERE id=250"], ['the newest removed', 'DELETE FROM events WHERE id>420'], ['the last one changed', "UPDATE events SET data='{}' WHERE id=450"], ['everything removed', 'DELETE FROM events'],
      ['one below the first', "INSERT INTO events VALUES(-5,1,'check.run',NULL,NULL,'{}')"], ['newer ones added', "INSERT INTO events VALUES(451,1,'check.run',NULL,NULL,'{}')"]].map(([name, s]) => ({ name, steps: [['record', [1, 450]], ...seal, sql(s), compare] })),
    { name: 'gaps in the numbers', steps: [['record', [-3, 0]], ['record', [40, 40]], ['record', [139, 141]], ['record', [900, 903]], ...seal, compare, sql("INSERT INTO events VALUES(50,1,'x',NULL,NULL,'')"), compare, sql('DELETE FROM events WHERE id=50'), compare] },
    { name: 'a seal that disagrees with its record', steps: [['record', [1, 5]], ['read', [sealed([[2, z('a')]], [5, z('b')])]], compare, ['read', [sealed([], [9, z('b')])]], compare] },
    { name: 'breaks that are kept', steps: [['begin', [T, 3, Array.from({ length: 25 }, (_, i) => ({ foundAt: i, after: null, upTo: null }))]], ['begin', [T, 3, [{ foundAt: 1, after: 0, upTo: 100, note: 'kept' }]]]] },
    { name: 'seal files', steps: [whole(), whole({ more: 1 }), sealed([[1, z('a')], [2, z('b')]], [2, z('b')]), sealed([[1, z('a')]], [2, z('b')], { breaks: [{ foundAt: 1, after: 0, upTo: 0 }, { foundAt: 1, after: null, upTo: null }] }),
      null, [], 5, {}, whole({ version: 2 }), whole({ version: '1' }), whole({ begunAt: -1 }), whole({ begunAt: null }), whole({ begunWith: 1.5 }), whole({ points: null }), whole({ points: [[1, z('a')]] }), whole({ sealedAt: 5 }), whole({ head: [1, z('a')] }), whole({ head: undefined }), whole({ breaks: {} }),
      sealed([[2, z('a')], [1, z('b')]], [3, z('c')]), sealed([[2, z('a')], [2, z('a')]], [3, z('c')]), sealed([[4, z('a')]], [3, z('c')]), sealed([[3, z('a')]], [3, z('c')]), sealed([[1, z('g')]], [3, z('c')]), sealed([[1, z('A')]], [3, z('c')]), sealed([[1]], [3, z('c')]), sealed([[1, z('a'), 1]], [3, z('c')]), sealed([], [-3, z('c')]), sealed([], [3, 5]), sealed([], [3, z('c')], { sealedAt: null }), sealed([], [3, z('c')], { sealedAt: 1.5 }),
      ...[null, 5, {}, { foundAt: 'now' }, { foundAt: 1 }, { foundAt: 1, after: null }, { foundAt: 1, after: null, upTo: 5 }, { foundAt: 1, after: 5, upTo: null }, { foundAt: 1, after: 5 }].map((b) => whole({ breaks: [b] })), whole({ breaks: Array(21).fill({ foundAt: 1, after: 1, upTo: 2 }) })].map((s) => ['read', [s]]) },
    { name: 'codes', steps: ['', 'hello', '12', 'x.' + z('0'), '12.' + '0'.repeat(63), '12.' + z('0') + '0', '.' + z('0'), '-1.' + z('0'), '1234567890123456.' + z('0'), '12.' + z('A'), '012.' + z('0'), ' 1 2\n.\u00a0' + z('f') + '\t', '123456789012345.' + z('9'), '1.' + z('0') + '.1'].map((c) => ['parse', [c]]) },
  ],
};
