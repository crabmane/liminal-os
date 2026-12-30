-- 3: management. Departments group agents; a queued task's priority orders the queue.
    CREATE TABLE departments(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_at INTEGER NOT NULL);
    ALTER TABLE agents ADD COLUMN department_id TEXT REFERENCES departments(id);
    ALTER TABLE tasks ADD COLUMN priority INTEGER NOT NULL DEFAULT 1;
    CREATE INDEX tasks_queue ON tasks(status, priority, created_at);
