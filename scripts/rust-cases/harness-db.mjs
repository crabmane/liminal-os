// harness.db: opening, upgrading every saved schema, refusals, and the event log.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
const require = createRequire(import.meta.url);
const { openHarnessDb, migrate, MIGRATIONS, SCHEMA } = require('../../src/harness/db.js');
const { EventLog, TYPES, check } = require('../../src/harness/events.js');
const fixtures = new URL('../../test/fixtures/harness-upgrade/', import.meta.url);
const sha = (s) => createHash('sha256').update(s).digest('hex');

class Subject {
  constructor(dir, now) { this.dir = dir; this.now = now; this.file = path.join(dir, 'harness.db'); this.heard = []; }
  close() { this.db?.close(); this.db = null; }
  open() { this.db = openHarnessDb(this.file); this.log = new EventLog(this.db, { now: this.now }); this.log.on((e) => this.heard.push(e.id)); return this.db.prepare('PRAGMA user_version').get().user_version; }
  // The saved world as test/harness-upgrade.test.js rebuilds it: the schema of its day and its rows.
  rebuild(n) {
    const fx = JSON.parse(fs.readFileSync(new URL(`schema-${n}.json`, fixtures), 'utf8')), db = new DatabaseSync(this.file);
    try {
      db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=OFF;'); migrate(db, MIGRATIONS.slice(0, n));
      for (const [t, rows] of Object.entries(fx.rows)) for (const row of rows) {
        const c = Object.keys(row);
        db.prepare(`INSERT INTO "${t}"(${c.map((x) => `"${x}"`).join(',')}) VALUES(${c.map(() => '?').join(',')})`).run(...c.map((x) => (Number.isInteger(row[x]) ? BigInt(row[x]) : row[x])));
      }
    } finally { db.close(); }
  }
  // Every object of the schema as one digest, and each table that holds rows as a count and a digest.
  digest() {
    const own = (n) => !/^sqlite_/.test(n) && !/^memory_fts_/.test(n), rows = {};
    const all = this.db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name').all().filter((o) => own(o.name));
    for (const o of all) if (o.type === 'table') { const r = this.db.prepare(`SELECT * FROM "${o.name}" ORDER BY rowid`).all(); if (r.length) rows[o.name] = r.length + ' ' + sha(JSON.stringify(r)); }
    return { schema: sha(JSON.stringify(all)), objects: all.length, rows };
  }
}
const X = '00000000-0000-4000-8000-00000000000a';
const bad = (type, data) => ['append', [type, data, {}]];
export default {
  open: (dir, now) => new Subject(dir, now),
  call(s, op, a) {
    switch (op) {
      case 'open': return s.open();
      case 'rebuild': return s.rebuild(...a);
      case 'digest': return s.digest();
      case 'rows': return s.db.prepare(a[0]).all();
      case 'fts': return s.db.prepare('SELECT rowid FROM memory_fts WHERE memory_fts MATCH ? ORDER BY rowid').all(a[0]).map((r) => r.rowid);
      case 'types': return Object.entries(TYPES).map(([t, f]) => [t, Object.entries(f).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => x ?? '?') : v])]);
      case 'check': return check(a[0], a[1]);
      case 'append': return s.log.append(...a);
      case 'list': return s.log.list(a[0] ?? {});
      case 'heard': return s.heard.splice(0);
      // Several events in one transaction, one of them perhaps taken back, the whole perhaps failing.
      case 'batch': return s.log.transaction(() => {
        for (const [type, data, how] of a[0]) {
          if (how === 'attempt') { try { s.log.attempt(() => { s.log.append(type, data); throw Error('no'); }); } catch {} } else if (how === 'nested') s.log.transaction(() => s.log.append(type, data));
          else s.log.append(type, data);
        }
        return s.heard.length;
      });
      default: throw Error('No such call ' + op);
    }
  },
  cases: [
    { name: 'a fresh database', steps: [['open'], ['@reopen'], ['open'], ['digest'], ['types']] },
    ...Array.from({ length: SCHEMA }, (_, i) => ({ name: 'upgrade from schema ' + (i + 1), steps: [['rebuild', [i + 1]], ['open'], ['digest'], ['fts', ['moon']], ['rows', ['PRAGMA foreign_key_check']],
      ['rows', ["SELECT id,name,state,autonomy,fallbacks,rank,class_id FROM agents ORDER BY rowid LIMIT 2"]], ['@reopen'], ['open']] })),
    { name: 'a newer file is left alone', steps: [['open'], ['@reopen'], ['@sql', ['harness.db', 'PRAGMA user_version=' + (SCHEMA + 1)]], ['open'], ['@sql', ['harness.db', 'PRAGMA user_version=' + SCHEMA]], ['open'], ['digest']] },
    { name: 'a damaged file', steps: [['@write', ['harness.db', 'this is not a database, but it is long enough to be looked at as one. '.repeat(20)]], ['open'], ['@remove', ['harness.db']], ['open']] },
    { name: 'the event log', steps: [['open'], ['append', ['harness.stop', { stopped: true }, {}]], ['append', ['agent.state', { state: 'idle', reason: 'Because “x”\n' }, { agentId: X, taskId: 't1' }]], ['heard'],
      ['batch', [[['project.created', { name: 'A' }], ['project.created', { name: 'B' }, 'attempt'], ['project.created', { name: 'C' }, 'nested']]]], ['heard'],
      ['batch', [[['project.created', { name: 'D' }], ['project.created', { name: '' }]]]], ['heard'], ['append', ['project.created', { name: 'E' }]], ['heard'],
      ['list'], ['list', [{ after: 2, limit: 1 }]], ['list', [{ limit: 0 }]], ['list', [{ taskId: 't1' }]], ['list', [{ taskId: 'none' }]], ['list', [{ after: -1 }]]] },
    { name: 'events that are refused', steps: [['open'], bad('no.such', {}), bad('harness.stop', null), bad('harness.stop', []), bad('harness.stop', 'x'), bad('harness.stop', {}), bad('harness.stop', { stopped: 1 }), bad('harness.stop', { stopped: true, why: 'x' }),
      bad('harness.recovered', { tasks: -1 }), bad('harness.recovered', { tasks: 1.5 }), bad('harness.recovered', { tasks: '1' }), bad('agent.state', { state: 'thinking' }), bad('agent.state', { state: 'idle', reason: 4 }), bad('agent.state', { state: 'idle', reason: null }),
      bad('agent.created', { name: 'a', profession: 'b', provider: 'c', origin: 'x' }), bad('agent.created', { name: 'a', profession: 'b', provider: 'c', origin: null }), bad('agent.created', { name: 'a', profession: 'b', provider: 'c', origin: 'godot' }),
      bad('agent.updated', { fields: [] }), bad('agent.updated', { fields: { n: 1.0, m: 0.1 } }), bad('check.run', { runId: 'r', check: 'c', project: 'p', status: 'failed', by: 'user', exitCode: -9 }), bad('check.run', { runId: 'r', check: 'c', project: 'p', status: 'failed', by: 'user', exitCode: null }),
      bad('check.run', { runId: 'r', check: 'c', project: 'p', status: 'failed', by: 'user', ms: -1 }), ['check', ['project.created', { name: '🌃'.repeat(4100) }]], ['check', ['project.created', { name: 'é'.repeat(8181) }]], ['check', ['project.created', { name: 'x'.repeat(8182) }]], ['list']]
      .map((s) => (s[1]?.[1]?.name?.length > 8000 && s[1][1].name[0] === 'é' ? ['append', ['project.created', s[1][1]]] : s)) },
  ],
};
