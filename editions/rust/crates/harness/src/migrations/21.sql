-- 21: the Ledger (Enterprise District). The owner's own record of money in and out, what comes
-- round, and the prices the owner wrote for models. Amounts are hundredths of a currency.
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
