-- 25: what starts a workflow from outside a run: a changed file, a new commit or a call. One row
-- per workflow (watch.js says what each column means). Of a webhook's secret only the sha256 is here.
    CREATE TABLE workflow_watch(
      workflow_id TEXT PRIMARY KEY REFERENCES workflows(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('file','commit','webhook')),
      state TEXT, candidate TEXT, pending_at INTEGER, pending_note TEXT, secret_sha TEXT, checked_at INTEGER, problem TEXT);
