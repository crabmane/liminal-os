-- 23: the Web Studio (Enterprise District). A site names a folder of a project's workspace. An
-- approval, a check and a picture each keep the hash of the files they were made for. The files
-- themselves and the pictures are not in the database.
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
