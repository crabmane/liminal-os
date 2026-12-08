// SQLite storage (Node's built-in node:sqlite) with versioned, append-only migrations.
const { DatabaseSync } = require('node:sqlite');

// Never edit a shipped migration; add a new one. Index = version - 1.
const MIGRATIONS = [
  `
  CREATE TABLE system_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE projects (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE,
    added_at INTEGER NOT NULL, last_inspected_at INTEGER
  );
  CREATE TABLE agents (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, role TEXT NOT NULL, description TEXT NOT NULL,
    provider TEXT NOT NULL, model TEXT, tools TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'idle',
    last_activity_at INTEGER
  );
  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL,
    project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
    agent_id INTEGER REFERENCES agents(id), options TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL, result TEXT, error TEXT,
    created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER
  );
  CREATE INDEX tasks_status ON tasks(status);
  CREATE TABLE approvals (
    id INTEGER PRIMARY KEY, task_id INTEGER REFERENCES tasks(id), project_id INTEGER, agent_id INTEGER, tool TEXT NOT NULL, args TEXT NOT NULL,
    preview TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, decided_at INTEGER
  );
  CREATE INDEX approvals_status ON approvals(status);
  CREATE TABLE execution_logs (
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, agent_id INTEGER, task_id INTEGER, tool TEXT NOT NULL,
    category TEXT NOT NULL, args TEXT NOT NULL, decision TEXT NOT NULL, outcome TEXT, detail TEXT, duration_ms INTEGER
  );
  CREATE INDEX execution_logs_task ON execution_logs(task_id);
  CREATE TABLE events (
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, type TEXT NOT NULL,
    project_id INTEGER, task_id INTEGER, agent_id INTEGER, data TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX events_type ON events(type);
  `,
  // 2: goals (spec §7) and dependencies between tasks.
  `
  CREATE TABLE goals (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, outcome TEXT NOT NULL DEFAULT '', criteria TEXT NOT NULL DEFAULT '',
    priority INTEGER NOT NULL DEFAULT 3, deadline INTEGER,
    project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
    status TEXT NOT NULL, plan TEXT, history TEXT NOT NULL DEFAULT '[]', evidence TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  ALTER TABLE tasks ADD COLUMN goal_id INTEGER REFERENCES goals(id);
  ALTER TABLE tasks ADD COLUMN depends_on TEXT NOT NULL DEFAULT '[]';
  CREATE INDEX tasks_goal ON tasks(goal_id);
  `,
  // 3: goals part 2 — recurring schedule (JSON, IANA zone kept), next run (UTC ms), deadline reminder stage.
  `
  ALTER TABLE goals ADD COLUMN schedule TEXT;
  ALTER TABLE goals ADD COLUMN next_run_at INTEGER;
  ALTER TABLE goals ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;
  `,
  // 4: Claude chat (conversations in the console); each turn runs as an agent task.
  `
  CREATE TABLE chats (
    id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, title TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE chat_messages (
    id INTEGER PRIMARY KEY, chat_id INTEGER NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, task_id INTEGER, at INTEGER NOT NULL
  );
  CREATE INDEX chat_messages_chat ON chat_messages(chat_id);
  `,
  // 5: agent swarms; members and the coordinator are ordinary agent tasks.
  `
  CREATE TABLE swarms (
    id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, request TEXT NOT NULL, members TEXT NOT NULL DEFAULT '[]',
    coordinator_task_id INTEGER, status TEXT NOT NULL, answer TEXT, error TEXT, created_at INTEGER NOT NULL, finished_at INTEGER
  );
  `,
];

function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  migrate(db);
  return db;
}

function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const current = db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations').get().v;
  if (current > MIGRATIONS.length) throw new Error(`Database is from a newer version (schema ${current}); refusing to open.`);
  for (let v = current + 1; v <= MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v - 1]);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(v, Date.now());
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

function schemaVersion(db) {
  return db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v;
}

module.exports = { openDb, schemaVersion, SCHEMA_VERSION: MIGRATIONS.length };
