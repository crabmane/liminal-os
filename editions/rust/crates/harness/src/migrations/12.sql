-- 12: the personnel file (Enterprise District). A job title and a rank are names on the file and
-- grant nothing; reviews are the owner's own words. Experience is counted from the record and is
-- never stored, so there is no column for it. The index serves that count.
    ALTER TABLE agents ADD COLUMN title TEXT;
    ALTER TABLE agents ADD COLUMN rank INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE agents ADD COLUMN file_revision INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE agent_reviews(
      id TEXT PRIMARY KEY, agent_id TEXT NOT NULL REFERENCES agents(id), task_id TEXT REFERENCES tasks(id),
      rating INTEGER NOT NULL CHECK(rating IN (-1,0,1)), note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
    CREATE INDEX agent_reviews_by ON agent_reviews(agent_id, created_at);
    CREATE INDEX events_agent ON events(agent_id, type, id);
