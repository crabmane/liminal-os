-- 6: development tools. Where a project's repository started (or was imported from), the
-- checks a person defined for it, and each run of one (kept per check, newest 30).
    ALTER TABLE projects ADD COLUMN git_base TEXT;
    ALTER TABLE projects ADD COLUMN git_source TEXT;
    CREATE TABLE checks(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL, program TEXT NOT NULL,
      args TEXT NOT NULL, timeout_sec INTEGER NOT NULL, ask INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(project_id, name));
    CREATE TABLE check_runs(
      id TEXT PRIMARY KEY, check_id TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
      command TEXT NOT NULL, by TEXT NOT NULL CHECK(by IN ('user','agent','workflow')), task_id TEXT, run_id TEXT, step_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('running','passed','failed','timeout','cancelled','error','interrupted')),
      pid INTEGER, exit_code INTEGER, output TEXT, started_at INTEGER NOT NULL, finished_at INTEGER);
    CREATE INDEX check_runs_by ON check_runs(check_id, started_at);
    CREATE INDEX check_runs_step ON check_runs(run_id, step_id);
