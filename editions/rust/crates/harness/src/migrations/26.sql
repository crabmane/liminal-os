-- 26: the Communications Tower. What the owner lets another program on this computer read. A
-- project_id of NULL is all projects, which the owner chose as such. Of a secret only its SHA-256
-- is kept. A call is recorded without what was asked or answered, the newest 2000 of them. A
-- request is work another program proposed: it waits for the owner's decision.
    CREATE TABLE mcp_grants(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, capabilities TEXT NOT NULL, project_id TEXT REFERENCES projects(id), secret_hash TEXT,
      status TEXT NOT NULL CHECK(status IN ('active','revoked')), expires_at INTEGER, revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
      created_at INTEGER NOT NULL, last_used_at INTEGER, revoked_at INTEGER);
    CREATE TABLE mcp_calls(
      n INTEGER PRIMARY KEY AUTOINCREMENT, grant_id TEXT NOT NULL, tool TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('ok','refused','error')),
      project_id TEXT, bytes INTEGER NOT NULL DEFAULT 0 CHECK(bytes>=0), at INTEGER NOT NULL);
    CREATE TABLE mcp_requests(
      id TEXT PRIMARY KEY, grant_id TEXT NOT NULL, tool TEXT NOT NULL, args TEXT NOT NULL, digest TEXT NOT NULL, summary TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','approved','denied','done','failed','void')), result_ref TEXT, error TEXT,
      created_at INTEGER NOT NULL, decided_at INTEGER);
    CREATE INDEX mcp_requests_open ON mcp_requests(grant_id, status);
