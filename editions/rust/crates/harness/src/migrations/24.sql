-- 24: the Media Studio (Enterprise District). A production is a text the owner approves, or a file
-- of the project's workspace of which only the path, the hash and the size are kept, one row for
-- each version. A piece of a campaign can have approved files attached to it. No file is in the
-- database.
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
