-- 5: automation. Workflow definitions, their runs (each keeps the definition it started with),
-- one row per step of a run, and every task a workflow made (so its tasks never trigger one).
    CREATE TABLE workflows(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, project_id TEXT NOT NULL REFERENCES projects(id),
      definition TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, schedule TEXT, trigger TEXT,
      enabled INTEGER NOT NULL DEFAULT 1, next_run_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX workflows_due ON workflows(enabled, next_run_at);
    CREATE TABLE workflow_runs(
      id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES workflows(id), version INTEGER NOT NULL, definition TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running','waiting','done','failed','cancelled')),
      trigger TEXT NOT NULL CHECK(trigger IN ('manual','schedule','event')), input TEXT NOT NULL DEFAULT '', error TEXT,
      started_at INTEGER NOT NULL, finished_at INTEGER);
    CREATE INDEX workflow_runs_by ON workflow_runs(workflow_id, status, started_at);
    CREATE TABLE workflow_steps(
      run_id TEXT NOT NULL REFERENCES workflow_runs(id), step_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','running','waiting','done','failed','skipped','cancelled')),
      attempt INTEGER NOT NULL DEFAULT 0, task_id TEXT REFERENCES tasks(id), output TEXT, error TEXT, retry_at INTEGER,
      started_at INTEGER, finished_at INTEGER, PRIMARY KEY(run_id, step_id));
    CREATE INDEX workflow_steps_due ON workflow_steps(status, retry_at);
    CREATE TABLE workflow_tasks(
      task_id TEXT PRIMARY KEY REFERENCES tasks(id), run_id TEXT NOT NULL, step_id TEXT NOT NULL);
