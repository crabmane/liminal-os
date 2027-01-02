-- 9: HR appointments are independent of the execution state. Keep the original
-- agent row so task history, usage, approvals and memories retain their owner.
    ALTER TABLE agents ADD COLUMN lead_id TEXT REFERENCES agents(id);
    ALTER TABLE agents ADD COLUMN fired_at INTEGER;
    ALTER TABLE agents ADD COLUMN employment_version INTEGER NOT NULL DEFAULT 0;
