-- 10: the owner can choose an independent, descriptive professional class. Existing
-- professions (including custom and plugin roles) remain unchanged and unclassified.
    ALTER TABLE agents ADD COLUMN class_id TEXT;
    ALTER TABLE agents ADD COLUMN class_revision TEXT;
