'use strict';
// The harness database: one harness.db per world. Forward-only migrations numbered by
// PRAGMA user_version, each in its own transaction. A file newer than this code is refused
// and left untouched, so an older app never guesses at a newer schema.
const { DatabaseSync } = require('node:sqlite');

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

const MIGRATIONS = Object.freeze([
  // 1: the record of everything the harness does.
  (db) => db.exec(`
    CREATE TABLE events(
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, type TEXT NOT NULL,
      agent_id TEXT, task_id TEXT, data TEXT NOT NULL);
    CREATE INDEX events_task ON events(task_id, id);
    CREATE TABLE agents(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, profession TEXT NOT NULL, provider TEXT NOT NULL,
      avatar TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE projects(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, folder TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
    CREATE TABLE tasks(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
      agent_id TEXT NOT NULL REFERENCES agents(id), parent_id TEXT REFERENCES tasks(id),
      depth INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, goal TEXT NOT NULL, status TEXT NOT NULL,
      budget TEXT NOT NULL, usage TEXT NOT NULL, result TEXT, error TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER);
    CREATE INDEX tasks_status ON tasks(status);
    CREATE TABLE messages(
      task_id TEXT NOT NULL REFERENCES tasks(id), seq INTEGER NOT NULL, role TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(task_id, seq));
    CREATE TABLE tool_calls(
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), seq INTEGER NOT NULL,
      tool TEXT NOT NULL, args TEXT NOT NULL, digest TEXT NOT NULL, risk TEXT NOT NULL, state TEXT NOT NULL,
      output TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX tool_calls_task ON tool_calls(task_id, seq);
    CREATE TABLE approvals(
      id TEXT PRIMARY KEY, call_id TEXT NOT NULL UNIQUE REFERENCES tool_calls(id), task_id TEXT NOT NULL,
      digest TEXT NOT NULL, summary TEXT NOT NULL, status TEXT NOT NULL,
      created_at INTEGER NOT NULL, decided_at INTEGER);
    CREATE INDEX approvals_status ON approvals(status);
  `),
  // 2: a tool call keeps the provider's own call id, and a delegation its sub-task.
  (db) => db.exec(`
    ALTER TABLE tool_calls ADD COLUMN ref TEXT;
    ALTER TABLE tool_calls ADD COLUMN child_id TEXT REFERENCES tasks(id);
  `),
  // 3: management. Departments group agents; a queued task's priority orders the queue.
  (db) => db.exec(`
    CREATE TABLE departments(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_at INTEGER NOT NULL);
    ALTER TABLE agents ADD COLUMN department_id TEXT REFERENCES departments(id);
    ALTER TABLE tasks ADD COLUMN priority INTEGER NOT NULL DEFAULT 1;
    CREATE INDEX tasks_queue ON tasks(status, priority, created_at);
  `),
]);

function refuseNewer(db, known) {
  const have = db.prepare('PRAGMA user_version').get().user_version;
  if (have > known) throw Error(`This harness.db uses schema ${have}, newer than this app understands (${known}). Update LIMINAL OS; the file was left unchanged.`);
  return have;
}

function migrate(db, migrations = MIGRATIONS) {
  const have = refuseNewer(db, migrations.length);
  for (let v = have; v < migrations.length; v++) {
    tx(db, () => { migrations[v](db); db.exec(`PRAGMA user_version=${v + 1}`); });
  }
  return migrations.length;
}

function openHarnessDb(file, { migrations = MIGRATIONS } = {}) {
  const db = new DatabaseSync(file);
  try {
    refuseNewer(db, migrations.length); // before any pragma that would rewrite the file header
    db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF;');
    migrate(db, migrations);
    return db;
  } catch (e) { db.close(); throw e; }
}

module.exports = { openHarnessDb, migrate, tx, MIGRATIONS, SCHEMA: MIGRATIONS.length };
