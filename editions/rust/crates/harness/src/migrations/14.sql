-- 14: the Training Academy (Enterprise District). Standing instructions with their earlier
-- wordings, and which wording each task was given. Reading, not model training.
    CREATE TABLE instructions(
      id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('colony','department','project','agent')), owner_id TEXT,
      kind TEXT NOT NULL CHECK(kind IN ('instruction','procedure','correction')),
      title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','retired')),
      version INTEGER NOT NULL DEFAULT 1, review_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX instructions_scope ON instructions(status, scope, owner_id, updated_at);
    CREATE TABLE instruction_versions(
      instruction_id TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, changed_at INTEGER NOT NULL,
      PRIMARY KEY(instruction_id, version));
    CREATE TABLE instruction_uses(
      task_id TEXT NOT NULL REFERENCES tasks(id), instruction_id TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(task_id, instruction_id));
