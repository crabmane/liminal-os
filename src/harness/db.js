'use strict';
// The harness database: one harness.db per world. Forward-only migrations numbered by
// PRAGMA user_version, each in its own transaction. A file newer than this code is refused
// and left untouched, so an older app never guesses at a newer schema.
const { DatabaseSync } = require('node:sqlite');

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

const MIGRATIONS = Object.freeze([
  // 1: the record of everything the harness does.
  (db) => db.exec(`
    CREATE TABLE events(
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, type TEXT NOT NULL,
      agent_id TEXT, task_id TEXT, data TEXT NOT NULL);
    CREATE INDEX events_task ON events(task_id, id);
    CREATE TABLE agents(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, profession TEXT NOT NULL, provider TEXT NOT NULL,
      avatar TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE projects(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, folder TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
    CREATE TABLE tasks(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
      agent_id TEXT NOT NULL REFERENCES agents(id), parent_id TEXT REFERENCES tasks(id),
      depth INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, goal TEXT NOT NULL, status TEXT NOT NULL,
      budget TEXT NOT NULL, usage TEXT NOT NULL, result TEXT, error TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER);
    CREATE INDEX tasks_status ON tasks(status);
    CREATE TABLE messages(
      task_id TEXT NOT NULL REFERENCES tasks(id), seq INTEGER NOT NULL, role TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(task_id, seq));
    CREATE TABLE tool_calls(
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), seq INTEGER NOT NULL,
      tool TEXT NOT NULL, args TEXT NOT NULL, digest TEXT NOT NULL, risk TEXT NOT NULL, state TEXT NOT NULL,
      output TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX tool_calls_task ON tool_calls(task_id, seq);
    CREATE TABLE approvals(
      id TEXT PRIMARY KEY, call_id TEXT NOT NULL UNIQUE REFERENCES tool_calls(id), task_id TEXT NOT NULL,
      digest TEXT NOT NULL, summary TEXT NOT NULL, status TEXT NOT NULL,
      created_at INTEGER NOT NULL, decided_at INTEGER);
    CREATE INDEX approvals_status ON approvals(status);
  `),
  // 2: a tool call keeps the provider's own call id, and a delegation its sub-task.
  (db) => db.exec(`
    ALTER TABLE tool_calls ADD COLUMN ref TEXT;
    ALTER TABLE tool_calls ADD COLUMN child_id TEXT REFERENCES tasks(id);
  `),
  // 3: management. Departments group agents; a queued task's priority orders the queue.
  (db) => db.exec(`
    CREATE TABLE departments(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_at INTEGER NOT NULL);
    ALTER TABLE agents ADD COLUMN department_id TEXT REFERENCES departments(id);
    ALTER TABLE tasks ADD COLUMN priority INTEGER NOT NULL DEFAULT 1;
    CREATE INDEX tasks_queue ON tasks(status, priority, created_at);
  `),
  // 4: memory. Layered, attributed memories with their earlier versions and an FTS5 index kept
  // in step by triggers. n is an explicit integer key so VACUUM cannot renumber the index's rows.
  (db) => db.exec(`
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
  `),
  // 5: automation. Workflow definitions, their runs (each keeps the definition it started with),
  // one row per step of a run, and every task a workflow made (so its tasks never trigger one).
  (db) => db.exec(`
    CREATE TABLE workflows(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, project_id TEXT NOT NULL REFERENCES projects(id),
      definition TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, schedule TEXT, trigger TEXT,
      enabled INTEGER NOT NULL DEFAULT 1, next_run_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX workflows_due ON workflows(enabled, next_run_at);
    CREATE TABLE workflow_runs(
      id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES workflows(id), version INTEGER NOT NULL, definition TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running','waiting','done','failed','cancelled')),
      trigger TEXT NOT NULL CHECK(trigger IN ('manual','schedule','event')), input TEXT NOT NULL DEFAULT '', error TEXT,
      started_at INTEGER NOT NULL, finished_at INTEGER);
    CREATE INDEX workflow_runs_by ON workflow_runs(workflow_id, status, started_at);
    CREATE TABLE workflow_steps(
      run_id TEXT NOT NULL REFERENCES workflow_runs(id), step_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','running','waiting','done','failed','skipped','cancelled')),
      attempt INTEGER NOT NULL DEFAULT 0, task_id TEXT REFERENCES tasks(id), output TEXT, error TEXT, retry_at INTEGER,
      started_at INTEGER, finished_at INTEGER, PRIMARY KEY(run_id, step_id));
    CREATE INDEX workflow_steps_due ON workflow_steps(status, retry_at);
    CREATE TABLE workflow_tasks(
      task_id TEXT PRIMARY KEY REFERENCES tasks(id), run_id TEXT NOT NULL, step_id TEXT NOT NULL);
  `),
  // 6: development tools. Where a project's repository started (or was imported from), the
  // checks a person defined for it, and each run of one (kept per check, newest 30).
  (db) => db.exec(`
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
  `),
  // 7: plugins (M9). Each kept version's manifest and file hashes; the files live under plugins/.
  (db) => db.exec(`
    CREATE TABLE plugins(
      id TEXT PRIMARY KEY, version TEXT NOT NULL, digest TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
      source TEXT NOT NULL CHECK(source IN ('catalog','folder')), note TEXT, installed_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE plugin_versions(
      plugin TEXT NOT NULL, version TEXT NOT NULL, digest TEXT NOT NULL, manifest TEXT NOT NULL, files TEXT NOT NULL,
      source TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY(plugin, version));
    CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `),
  // 8: distributed workers (M10). Link keys are never stored: each is derived from worker-secret.
  // A job row records who ran what and how it ended; its prompt and reply are not kept here.
  (db) => db.exec(`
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
  `),
  // 9: HR appointments are independent of the execution state. Keep the original
  // agent row so task history, usage, approvals and memories retain their owner.
  (db) => db.exec(`
    ALTER TABLE agents ADD COLUMN lead_id TEXT REFERENCES agents(id);
    ALTER TABLE agents ADD COLUMN fired_at INTEGER;
    ALTER TABLE agents ADD COLUMN employment_version INTEGER NOT NULL DEFAULT 0;
  `),
  // 10: the owner can choose an independent, descriptive professional class. Existing
  // professions (including custom and plugin roles) remain unchanged and unclassified.
  (db) => db.exec(`
    ALTER TABLE agents ADD COLUMN class_id TEXT;
    ALTER TABLE agents ADD COLUMN class_revision TEXT;
  `),
  // 11: the organization this world runs as (Enterprise District). A world is already one
  // organization's separate folder and database, so the profile is a single row, and its written
  // records (objectives, products, customers, brand, procedures, policies, KPIs, budgets) live
  // beside it. A removed department or project leaves the record and only clears its link.
  (db) => db.exec(`
    CREATE TABLE org_profile(
      one INTEGER PRIMARY KEY CHECK(one=1), id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, mission TEXT NOT NULL DEFAULT '',
      identity TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE org_records(
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK(kind IN ('objective','product','customer','brand','procedure','policy','kpi','budget')),
      title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', data TEXT NOT NULL DEFAULT '{}',
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL, project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX org_records_kind ON org_records(status, kind, created_at);
  `),
  // 12: the personnel file (Enterprise District). A job title and a rank are names on the file and
  // grant nothing; reviews are the owner's own words. Experience is counted from the record and is
  // never stored, so there is no column for it. The index serves that count.
  (db) => db.exec(`
    ALTER TABLE agents ADD COLUMN title TEXT;
    ALTER TABLE agents ADD COLUMN rank INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE agents ADD COLUMN file_revision INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE agent_reviews(
      id TEXT PRIMARY KEY, agent_id TEXT NOT NULL REFERENCES agents(id), task_id TEXT REFERENCES tasks(id),
      rating INTEGER NOT NULL CHECK(rating IN (-1,0,1)), note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
    CREATE INDEX agent_reviews_by ON agent_reviews(agent_id, created_at);
    CREATE INDEX events_agent ON events(agent_id, type, id);
  `),
  // 13: autonomy levels and suspension (Enterprise District). Level 5 is what every agent could
  // already do, so a world saved earlier behaves as it did; only the owner changes a level.
  (db) => db.exec(`
    ALTER TABLE agents ADD COLUMN autonomy INTEGER NOT NULL DEFAULT 5 CHECK(autonomy BETWEEN 0 AND 5);
    ALTER TABLE agents ADD COLUMN suspended_at INTEGER;
  `),
  // 14: the Training Academy (Enterprise District). Standing instructions with their earlier
  // wordings, and which wording each task was given. Reading, not model training.
  (db) => db.exec(`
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
  `),
  // 15: the Treasury's spending limits (Enterprise District), in tokens, for an agent, a department
  // or the organization, over a day, a month or in total. The index serves the count of recorded use.
  (db) => db.exec(`
    CREATE TABLE spend_limits(
      id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('agent','department','organization')), owner_id TEXT,
      period TEXT NOT NULL CHECK(period IN ('day','month','total')), tokens INTEGER NOT NULL CHECK(tokens>=0),
      revision INTEGER NOT NULL DEFAULT 1, paused_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX events_type ON events(type, at);
  `),
  // 16: the Knowledge Library (Enterprise District). A document is a record with a type, a shelf
  // (the same four layers as memory), its text and its earlier wordings; its parts are memories
  // that point back at it. memory_uses records which memories each task was really given. An
  // upgrade rewrites no saved row: documents taken in earlier are filed when the owner asks.
  (db) => {
    db.exec(`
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
    `);
  },
  // 17: the Memory Bank (Enterprise District). A memory says what kind it is; the owner's retention
  // rules say how long memories of one source are kept; a summary is a real task, recorded here.
  (db) => db.exec(`
    ALTER TABLE memories ADD COLUMN kind TEXT NOT NULL DEFAULT 'note' CHECK(kind IN ('note','preference','decision','outcome','correction','summary'));
    CREATE TABLE memory_retention(
      id TEXT PRIMARY KEY, scope TEXT CHECK(scope IS NULL OR scope IN ('agent','department','project','colony')),
      source TEXT NOT NULL CHECK(source IN ('user','agent','task','import')), days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 3650),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE UNIQUE INDEX memory_retention_rule ON memory_retention(ifnull(scope,''), source);
    CREATE TABLE memory_summaries(
      task_id TEXT PRIMARY KEY REFERENCES tasks(id), scope TEXT NOT NULL CHECK(scope IN ('agent','department','project','colony')),
      owner_id TEXT, count INTEGER NOT NULL CHECK(count>=1), created_at INTEGER NOT NULL);
  `),
  // 18: the Planning Room (Enterprise District). A plan is an objective broken into steps that
  // may wait for earlier steps; a started plan's steps become real tasks, one at a time as the
  // steps before them finish. `after` is a JSON list of earlier step numbers.
  (db) => db.exec(`
    CREATE TABLE plans(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), title TEXT NOT NULL, objective TEXT NOT NULL,
      risks TEXT NOT NULL DEFAULT '', budget_tokens INTEGER CHECK(budget_tokens IS NULL OR budget_tokens>=0), deadline INTEGER,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','done','stopped')), proposal_task_id TEXT REFERENCES tasks(id),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER);
    CREATE TABLE plan_steps(
      id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES plans(id), seq INTEGER NOT NULL CHECK(seq>=1),
      title TEXT NOT NULL, goal TEXT NOT NULL, agent_id TEXT NOT NULL REFERENCES agents(id), after TEXT NOT NULL DEFAULT '[]',
      estimate_tokens INTEGER CHECK(estimate_tokens IS NULL OR estimate_tokens>=0), deadline INTEGER,
      task_id TEXT REFERENCES tasks(id), UNIQUE(plan_id, seq));
    CREATE INDEX plan_steps_task ON plan_steps(task_id) WHERE task_id IS NOT NULL;
  `),
  // 19: the Model Lab (Enterprise District). The models an agent may fall back to, in order, when
  // its own cannot be reached: a JSON list of provider settings, as agents.provider holds one.
  (db) => db.exec(`ALTER TABLE agents ADD COLUMN fallbacks TEXT NOT NULL DEFAULT '[]';`),
  // 20: the Sales Floor (Enterprise District). The organization's contacts, each one's history,
  // and which tasks were handed a contact's record (so their reports stay out of shared memory).
  // crm_draft_tasks holds a task id and a flag only, and outlives a deleted contact.
  (db) => db.exec(`
    CREATE TABLE crm_contacts(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, company TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
      stage TEXT NOT NULL DEFAULT 'lead' CHECK(stage IN ('lead','contacted','qualified','proposal','won','lost')),
      consent TEXT NOT NULL DEFAULT 'unknown' CHECK(consent IN ('unknown','granted','refused')), consent_at INTEGER, consent_note TEXT NOT NULL DEFAULT '',
      value INTEGER CHECK(value IS NULL OR value>=0), currency TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]',
      follow_up_at INTEGER, owner_agent_id TEXT REFERENCES agents(id), notes TEXT NOT NULL DEFAULT '',
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, archived_at INTEGER);
    CREATE INDEX crm_contacts_stage ON crm_contacts(stage) WHERE archived_at IS NULL;
    CREATE TABLE crm_entries(
      id TEXT PRIMARY KEY, contact_id TEXT NOT NULL REFERENCES crm_contacts(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('note','call','meeting','message','stage','consent','draft')),
      body TEXT NOT NULL DEFAULT '', task_id TEXT REFERENCES tasks(id), agent_id TEXT REFERENCES agents(id), at INTEGER NOT NULL);
    CREATE INDEX crm_entries_contact ON crm_entries(contact_id, at);
    CREATE INDEX crm_entries_task ON crm_entries(task_id) WHERE task_id IS NOT NULL;
    CREATE TABLE crm_draft_tasks(task_id TEXT PRIMARY KEY REFERENCES tasks(id), off_device INTEGER NOT NULL DEFAULT 0 CHECK(off_device IN (0,1)));
  `),
  // 21: the Ledger (Enterprise District). The owner's own record of money in and out, what comes
  // round, and the prices the owner wrote for models. Amounts are hundredths of a currency.
  (db) => db.exec(`
    CREATE TABLE ledger_recurring(
      id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('revenue','expense')), amount INTEGER NOT NULL CHECK(amount>0), currency TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '', memo TEXT NOT NULL DEFAULT '', every TEXT NOT NULL CHECK(every IN ('week','month','year')), next_day INTEGER NOT NULL,
      anchor INTEGER NOT NULL CHECK(anchor BETWEEN 1 AND 31),
      project_id TEXT REFERENCES projects(id), department_id TEXT REFERENCES departments(id), ended_at INTEGER,
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE ledger_entries(
      id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('revenue','expense')), amount INTEGER NOT NULL CHECK(amount>0), currency TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '', memo TEXT NOT NULL DEFAULT '', on_day INTEGER NOT NULL,
      project_id TEXT REFERENCES projects(id), department_id TEXT REFERENCES departments(id), agent_id TEXT REFERENCES agents(id),
      recurring_id TEXT REFERENCES ledger_recurring(id) ON DELETE SET NULL,
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX ledger_entries_day ON ledger_entries(on_day);
    CREATE TABLE model_prices(
      provider TEXT NOT NULL, model TEXT NOT NULL, input_per_million INTEGER NOT NULL CHECK(input_per_million>=0), output_per_million INTEGER NOT NULL CHECK(output_per_million>=0),
      currency TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, PRIMARY KEY(provider, model));
  `),
  // 22: the Campaign Desk (Enterprise District). Campaigns and their pieces. An approval keeps the
  // hash of the wording it was given for; a proposal is an agent's report kept beside the piece.
  (db) => db.exec(`
    CREATE TABLE campaigns(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL, goal TEXT NOT NULL DEFAULT '', audience TEXT NOT NULL DEFAULT '',
      starts_on INTEGER, ends_on INTEGER, run TEXT NOT NULL DEFAULT 'planned' CHECK(run IN ('planned','running','finished')),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE campaign_pieces(
      id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('post','email','article','ad','page','other')), channel TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', due_day INTEGER,
      state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','review','approved','published')),
      approved_sha TEXT, approved_at INTEGER, published_at INTEGER, published_url TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
      proposal TEXT NOT NULL DEFAULT '', proposal_task_id TEXT REFERENCES tasks(id), proposal_agent_id TEXT REFERENCES agents(id),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX campaign_pieces_campaign ON campaign_pieces(campaign_id, due_day);
    CREATE INDEX campaign_pieces_task ON campaign_pieces(proposal_task_id) WHERE proposal_task_id IS NOT NULL;
  `),
  // 23: the Web Studio (Enterprise District). A site names a folder of a project's workspace. An
  // approval, a check and a picture each keep the hash of the files they were made for. The files
  // themselves and the pictures are not in the database.
  (db) => db.exec(`
    CREATE TABLE sites(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL, folder TEXT NOT NULL, brief TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','review','approved')),
      approved_sha TEXT, approved_at INTEGER, note TEXT NOT NULL DEFAULT '', task_id TEXT REFERENCES tasks(id),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(project_id, folder));
    CREATE INDEX sites_task ON sites(task_id) WHERE task_id IS NOT NULL;
    CREATE TABLE site_checks(
      id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, content_sha TEXT NOT NULL, rules_version INTEGER NOT NULL,
      pages INTEGER NOT NULL, findings TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX site_checks_site ON site_checks(site_id, at);
    CREATE TABLE site_previews(
      id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, page TEXT NOT NULL, content_sha TEXT NOT NULL,
      width INTEGER NOT NULL, height INTEGER NOT NULL, png_sha TEXT NOT NULL, bytes INTEGER NOT NULL, served INTEGER NOT NULL, blocked INTEGER NOT NULL,
      blank INTEGER NOT NULL CHECK(blank IN (0,1)), at INTEGER NOT NULL);
    CREATE INDEX site_previews_site ON site_previews(site_id, page, width);
  `),
  // 24: the Media Studio (Enterprise District). A production is a text the owner approves, or a file
  // of the project's workspace of which only the path, the hash and the size are kept, one row for
  // each version. A piece of a campaign can have approved files attached to it. No file is in the
  // database.
  (db) => db.exec(`
    CREATE TABLE productions(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
      kind TEXT NOT NULL CHECK(kind IN ('script','storyboard','subtitles','carousel','voice_script','image','thumbnail','video','audio')),
      name TEXT NOT NULL, brief TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','review','approved')),
      approved_sha TEXT, approved_at INTEGER, note TEXT NOT NULL DEFAULT '', proposal TEXT NOT NULL DEFAULT '',
      proposal_task_id TEXT REFERENCES tasks(id), proposal_agent_id TEXT REFERENCES agents(id),
      revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX productions_task ON productions(proposal_task_id) WHERE proposal_task_id IS NOT NULL;
    CREATE TABLE production_assets(
      id TEXT PRIMARY KEY, production_id TEXT NOT NULL REFERENCES productions(id) ON DELETE CASCADE, path TEXT NOT NULL, sha256 TEXT NOT NULL,
      bytes INTEGER NOT NULL, type TEXT NOT NULL, version INTEGER NOT NULL, seen_mtime INTEGER, registered_at INTEGER NOT NULL,
      UNIQUE(production_id, sha256));
    CREATE TABLE campaign_piece_assets(
      piece_id TEXT NOT NULL REFERENCES campaign_pieces(id) ON DELETE CASCADE, asset_id TEXT NOT NULL REFERENCES production_assets(id),
      sha256 TEXT NOT NULL, attached_at INTEGER NOT NULL, PRIMARY KEY(piece_id, asset_id));
    CREATE INDEX campaign_piece_assets_asset ON campaign_piece_assets(asset_id);
  `),
  // 25: what starts a workflow from outside a run: a changed file, a new commit or a call. One row
  // per workflow (watch.js says what each column means). Of a webhook's secret only the sha256 is here.
  (db) => db.exec(`
    CREATE TABLE workflow_watch(
      workflow_id TEXT PRIMARY KEY REFERENCES workflows(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('file','commit','webhook')),
      state TEXT, candidate TEXT, pending_at INTEGER, pending_note TEXT, secret_sha TEXT, checked_at INTEGER, problem TEXT);
  `),
  // 26: the Communications Tower. What the owner lets another program on this computer read. A
  // project_id of NULL is all projects, which the owner chose as such. Of a secret only its SHA-256
  // is kept. A call is recorded without what was asked or answered, the newest 2000 of them. A
  // request is work another program proposed: it waits for the owner's decision.
  (db) => db.exec(`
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
  `),
]);

function refuseNewer(db, known) {
  const have = db.prepare('PRAGMA user_version').get().user_version;
  if (have > known) throw Error(`This harness.db uses schema ${have}, newer than this app understands (${known}). Update LIMINAL OS; the file was left unchanged.`);
  return have;
}

function migrate(db, migrations = MIGRATIONS) {
  const have = refuseNewer(db, migrations.length);
  for (let v = have; v < migrations.length; v++) {
    tx(db, () => {
      if (refuseNewer(db, migrations.length) > v) return; // another process took this step while this one waited
      migrations[v](db); db.exec(`PRAGMA user_version=${v + 1}`);
    });
  }
  return migrations.length;
}

// A damaged file is refused when the world opens, not halfway through a task, and left as it is.
function damaged(e) {
  const why = String(e.message || e);
  if (!/not a database|malformed|corrupt|damaged/i.test(why)) return e;
  // These words reach the window as they are, so a detail that names a path is left out.
  const detail = /[\\/]/.test(why) ? '' : ` (${why.slice(0, 120)})`;
  return Object.assign(Error(`This world's harness.db is damaged${detail}. It was left unchanged. Restore a world backup, or move harness.db aside to start the harness empty.`), { code: 'HARNESS_DB_DAMAGED' });
}

// The change to WAL does not wait like other writes: while another process has the file for a moment, it fails
// at once, whatever busy_timeout says. So it is asked for again, for as long as the others would wait.
function useWal(db) {
  for (const until = Date.now() + 5000; ;) {
    try { return db.exec('PRAGMA journal_mode=WAL'); } catch (e) { if ((e.errcode & 255) !== 5 || Date.now() > until) throw e; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
  }
}

function openHarnessDb(file, { migrations = MIGRATIONS } = {}) {
  let db;
  try {
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout=5000'); // first, and it writes nothing: another process may hold the file for a moment
    refuseNewer(db, migrations.length); // before any pragma that would rewrite the file header
    db.exec('BEGIN; SELECT 1 FROM sqlite_schema'); // one read: the check opens the search table, which fails while another process changes the schema
    const check = db.prepare('PRAGMA quick_check(1)').get()?.quick_check;
    if (check !== 'ok') throw Error(`damaged: ${check}`);
    db.exec('COMMIT');
    useWal(db);
    db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;');
    migrate(db, migrations);
    return db;
  } catch (e) { try { db?.close(); } catch {} throw damaged(e); }
}

// Rows of a database that may have been edited by hand (a restored backup). SQLite can hold an
// integer that JavaScript cannot represent exactly, and reading one as a number throws. Here such
// a value becomes NaN and the row is marked bad, so the caller can reset or drop it instead of
// failing the whole restore. `rid` (a rowid selected for a later UPDATE or DELETE) is left as read.
const MAX_INT = BigInt(Number.MAX_SAFE_INTEGER);
function untrusted(db, sql, ...args) {
  const st = db.prepare(sql);
  st.setReadBigInts(true);
  return st.all(...args).map((r) => {
    let bad = false;
    for (const k of Object.keys(r)) {
      if (typeof r[k] !== 'bigint' || k === 'rid') continue;
      if (r[k] >= -MAX_INT && r[k] <= MAX_INT) r[k] = Number(r[k]); else { r[k] = NaN; bad = true; }
    }
    return Object.assign(r, { bad });
  });
}

// The database did not take a write, and may take the same one later: another process holds it, it
// cannot be written now, the disk failed or is full. Whatever was refused has not happened, and SQLite
// may have undone the whole transaction with it, so a transaction it came through is always left.
const refusedWrite = (e) => e?.code === 'ERR_SQLITE_ERROR' && [5, 8, 10, 13].includes(e.errcode & 255);

module.exports = { openHarnessDb, migrate, tx, untrusted, refusedWrite, MIGRATIONS, SCHEMA: MIGRATIONS.length };
