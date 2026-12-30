-- 1: the record of everything the harness does.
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
