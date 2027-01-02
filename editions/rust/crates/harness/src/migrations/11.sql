-- 11: the organization this world runs as (Enterprise District). A world is already one
-- organization's separate folder and database, so the profile is a single row, and its written
-- records (objectives, products, customers, brand, procedures, policies, KPIs, budgets) live
-- beside it. A removed department or project leaves the record and only clears its link.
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
