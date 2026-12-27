'use strict';
// Owner-selected world only; SQLite read-only connection, not a Harness startup.
// No identifiers, names, private prose, task content, provider configuration or authority.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { SCHEMA } = require('./db');
const { readAssignment } = require('./office');
const LIMIT = 1000000;

function snapshotCivilization(dir) {
  const file = path.join(dir, 'harness.db');
  if (!fs.lstatSync(file).isFile()) throw Error('Choose an existing world database.');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=2000; BEGIN;');
    if (db.prepare('PRAGMA user_version').get().user_version !== SCHEMA)
      throw Error('Open this world in a matching edition before exporting.');
    const get = (sql, ...params) => db.prepare(sql).get(...params);
    const counts = get(`SELECT COUNT(*) total,
      COUNT(CASE WHEN fired_at IS NULL THEN 1 END) active,
      COUNT(CASE WHEN fired_at IS NULL AND department_id IS NOT NULL THEN 1 END) assigned
      FROM agents`);
    const departments = get('SELECT COUNT(*) n FROM departments').n;
    const orphan = get('SELECT COUNT(*) n FROM agents a LEFT JOIN departments d ON a.department_id=d.id WHERE a.department_id IS NOT NULL AND d.id IS NULL').n;
    if (orphan || ![counts.total, counts.active, counts.assigned, departments].every(n => Number.isSafeInteger(n) && n >= 0 && n <= LIMIT))
      throw Error('World counts are outside the reviewed report limits.');
    const desk = readAssignment({ get });
    const occupant = desk?.agentId ? get('SELECT fired_at FROM agents WHERE id=?',desk.agentId) : null;
    if (desk?.agentId && !occupant) throw Error('Office record is invalid.');
    const result = { format:'liminal-civilization/1', edition:'electron',
      active:counts.active, former:counts.total-counts.active, departments,
      assigned:counts.assigned, unassigned:counts.active-counts.assigned,
      office: occupant ? (occupant.fired_at == null ? 'active' : 'former') : 'vacant' };
    db.exec('COMMIT');
    return result;
  } finally { db.close(); }
}

function exportCivilization(dir, out) {
  const report = snapshotCivilization(dir);
  fs.writeFileSync(out, JSON.stringify(report,null,2), { encoding:'utf8', flag:'wx', mode:0o600 });
  return report;
}
module.exports = { snapshotCivilization, exportCivilization };
