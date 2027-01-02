-- 4: memory. Layered, attributed memories with their earlier versions and an FTS5 index kept
-- in step by triggers. n is an explicit integer key so VACUUM cannot renumber the index's rows.
    CREATE TABLE memories(
      n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE,
      scope TEXT NOT NULL CHECK(scope IN ('agent','department','project','colony')), owner_id TEXT,
      title TEXT NOT NULL, body TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('user','agent','document','task','import')), source_ref TEXT,
      agent_id TEXT, task_id TEXT, version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX memories_layer ON memories(scope, owner_id, updated_at);
    CREATE TABLE memory_versions(
      memory_id TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, changed_at INTEGER NOT NULL,
      PRIMARY KEY(memory_id, version));
    CREATE VIRTUAL TABLE memory_fts USING fts5(title, body, content='memories', content_rowid='n', tokenize='porter unicode61');
    CREATE TRIGGER memories_ai AFTER INSERT ON memories BEGIN
      INSERT INTO memory_fts(rowid, title, body) VALUES(new.n, new.title, new.body); END;
    CREATE TRIGGER memories_ad AFTER DELETE ON memories BEGIN
      INSERT INTO memory_fts(memory_fts, rowid, title, body) VALUES('delete', old.n, old.title, old.body); END;
    CREATE TRIGGER memories_au AFTER UPDATE OF title, body ON memories BEGIN
      INSERT INTO memory_fts(memory_fts, rowid, title, body) VALUES('delete', old.n, old.title, old.body);
      INSERT INTO memory_fts(rowid, title, body) VALUES(new.n, new.title, new.body); END;
