-- 15: the Treasury's spending limits (Enterprise District), in tokens, for an agent, a department
-- or the organization, over a day, a month or in total. The index serves the count of recorded use.
    CREATE TABLE spend_limits(
      id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('agent','department','organization')), owner_id TEXT,
      period TEXT NOT NULL CHECK(period IN ('day','month','total')), tokens INTEGER NOT NULL CHECK(tokens>=0),
      revision INTEGER NOT NULL DEFAULT 1, paused_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX events_type ON events(type, at);
