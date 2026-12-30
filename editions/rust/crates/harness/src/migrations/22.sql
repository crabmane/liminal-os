-- 22: the Campaign Desk (Enterprise District). Campaigns and their pieces. An approval keeps the
-- hash of the wording it was given for; a proposal is an agent's report kept beside the piece.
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
