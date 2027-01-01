-- 27: Sovereign District S1 (partial). Structured petitions derived from a recorded
-- blocked/failed task, owner decisions bound to an exact revision/digest, and a
-- transactional budget reservation. A petition row grants nothing by itself; only an
-- owner decision in sovereign.rs may queue the one linked task, through create_task.
    CREATE TABLE sovereign_petitions(
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id),
      requester_agent_id TEXT NOT NULL REFERENCES agents(id),
      source_task_id TEXT NOT NULL REFERENCES tasks(id),
      category TEXT NOT NULL CHECK(category IN ('tokens','models','compute','tools','project-expansion','hiring','departments','storage','research','installations','infrastructure','security','automation','repository-maintenance','memory','deadlines')),
      title TEXT NOT NULL, evidence TEXT NOT NULL, benefit TEXT NOT NULL,
      dependencies TEXT NOT NULL, security TEXT NOT NULL,
      risk_class TEXT NOT NULL CHECK(risk_class IN ('low','medium','high','critical')),
      alternatives TEXT NOT NULL, acceptance TEXT NOT NULL, rollback TEXT NOT NULL,
      cost_cents INTEGER CHECK(cost_cents IS NULL OR cost_cents>=0),
      policy_preset TEXT NOT NULL CHECK(policy_preset IN ('manual','advisory','supervised','budget-constrained','local-only','enterprise')),
      status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','deferred','info-requested','approved-conditions','delegated','scheduled','trial-approved','void')),
      revision INTEGER NOT NULL CHECK(revision>=1), digest TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      linked_task_id TEXT UNIQUE REFERENCES tasks(id),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX sovereign_petitions_project ON sovereign_petitions(project_id, status, created_at);
    CREATE TABLE sovereign_decisions(
      id TEXT PRIMARY KEY,
      petition_id TEXT NOT NULL REFERENCES sovereign_petitions(id),
      decision TEXT NOT NULL CHECK(decision IN ('approve','reject','defer','request-information','approve-conditions','delegate-review','schedule-later','approve-trial')),
      revision INTEGER NOT NULL, digest TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      conditions TEXT NOT NULL DEFAULT '', linked_task_id TEXT REFERENCES tasks(id),
      created_at INTEGER NOT NULL);
    CREATE INDEX sovereign_decisions_petition ON sovereign_decisions(petition_id, created_at);
    CREATE TABLE sovereign_budgets(
      project_id TEXT PRIMARY KEY REFERENCES projects(id),
      limit_cents INTEGER NOT NULL CHECK(limit_cents>=0),
      reserved_cents INTEGER NOT NULL DEFAULT 0 CHECK(reserved_cents>=0),
      spent_cents INTEGER NOT NULL DEFAULT 0 CHECK(spent_cents>=0),
      updated_at INTEGER NOT NULL,
      CHECK(reserved_cents + spent_cents <= limit_cents));
    CREATE TABLE sovereign_reservations(
      petition_id TEXT PRIMARY KEY REFERENCES sovereign_petitions(id),
      project_id TEXT NOT NULL REFERENCES projects(id),
      amount_cents INTEGER NOT NULL CHECK(amount_cents>=0),
      state TEXT NOT NULL CHECK(state IN ('reserved','settled','released')),
      actual_cents INTEGER CHECK(actual_cents IS NULL OR actual_cents>=0),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
