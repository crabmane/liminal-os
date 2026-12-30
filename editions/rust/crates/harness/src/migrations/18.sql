-- 18: the Planning Room (Enterprise District). A plan is an objective broken into steps that
-- may wait for earlier steps; a started plan's steps become real tasks, one at a time as the
-- steps before them finish. `after` is a JSON list of earlier step numbers.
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
