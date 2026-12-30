-- 2: a tool call keeps the provider's own call id, and a delegation its sub-task.
    ALTER TABLE tool_calls ADD COLUMN ref TEXT;
    ALTER TABLE tool_calls ADD COLUMN child_id TEXT REFERENCES tasks(id);
