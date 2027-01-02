-- 20: the Sales Floor (Enterprise District). The organization's contacts, each one's history,
-- and which tasks were handed a contact's record (so their reports stay out of shared memory).
-- crm_draft_tasks holds a task id and a flag only, and outlives a deleted contact.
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
