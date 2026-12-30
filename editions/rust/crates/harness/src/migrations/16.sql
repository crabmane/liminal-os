-- 16: the Knowledge Library (Enterprise District). A document is a record with a type, a shelf
-- (the same four layers as memory), its text and its earlier wordings; its parts are memories
-- that point back at it. memory_uses records which memories each task was really given. An
-- upgrade rewrites no saved row: documents taken in earlier are filed when the owner asks.
      CREATE TABLE library_documents(
        id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('agent','department','project','colony')), owner_id TEXT,
        name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('reference','policy','procedure','report','research','contract','brand','note')),
        body TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes>=0), parts INTEGER NOT NULL CHECK(parts>=0),
        revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE INDEX library_documents_shelf ON library_documents(scope, owner_id, updated_at);
      CREATE TABLE library_revisions(
        document_id TEXT NOT NULL, revision INTEGER NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL, sha256 TEXT NOT NULL,
        bytes INTEGER NOT NULL, changed_at INTEGER NOT NULL, PRIMARY KEY(document_id, revision));
      ALTER TABLE memories ADD COLUMN document_id TEXT;
      CREATE INDEX memories_document ON memories(document_id) WHERE document_id IS NOT NULL;
      CREATE TABLE memory_uses(
        n INTEGER PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), agent_id TEXT NOT NULL,
        memory_id TEXT NOT NULL, version INTEGER NOT NULL, document_id TEXT, revision INTEGER,
        via TEXT NOT NULL CHECK(via IN ('context','recall','summary')), at INTEGER NOT NULL);
      CREATE INDEX memory_uses_task ON memory_uses(task_id, n);
      CREATE INDEX memory_uses_document ON memory_uses(document_id) WHERE document_id IS NOT NULL;
