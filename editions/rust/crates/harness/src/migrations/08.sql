-- 8: distributed workers (M10). Link keys are never stored: each is derived from worker-secret.
-- A job row records who ran what and how it ended; its prompt and reply are not kept here.
    CREATE TABLE workers(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, key_gen INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK(status IN ('active','revoked')), platform TEXT NOT NULL, capabilities TEXT NOT NULL,
      concurrency INTEGER NOT NULL DEFAULT 1, enrolled_at INTEGER NOT NULL, last_seen_at INTEGER, last_address TEXT, revoked_at INTEGER);
    CREATE TABLE worker_jobs(
      id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('model')), need TEXT NOT NULL, target TEXT,
      task_id TEXT, agent_id TEXT, worker_id TEXT, attempts INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('queued','leased','done','failed','cancelled','abandoned')),
      error TEXT, created_at INTEGER NOT NULL, leased_at INTEGER, finished_at INTEGER, ms INTEGER);
    CREATE INDEX worker_jobs_recent ON worker_jobs(created_at);
