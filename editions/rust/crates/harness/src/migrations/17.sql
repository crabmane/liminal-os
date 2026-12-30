-- 17: the Memory Bank (Enterprise District). A memory says what kind it is; the owner's retention
-- rules say how long memories of one source are kept; a summary is a real task, recorded here.
    ALTER TABLE memories ADD COLUMN kind TEXT NOT NULL DEFAULT 'note' CHECK(kind IN ('note','preference','decision','outcome','correction','summary'));
    CREATE TABLE memory_retention(
      id TEXT PRIMARY KEY, scope TEXT CHECK(scope IS NULL OR scope IN ('agent','department','project','colony')),
      source TEXT NOT NULL CHECK(source IN ('user','agent','task','import')), days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 3650),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE UNIQUE INDEX memory_retention_rule ON memory_retention(ifnull(scope,''), source);
    CREATE TABLE memory_summaries(
      task_id TEXT PRIMARY KEY REFERENCES tasks(id), scope TEXT NOT NULL CHECK(scope IN ('agent','department','project','colony')),
      owner_id TEXT, count INTEGER NOT NULL CHECK(count>=1), created_at INTEGER NOT NULL);
