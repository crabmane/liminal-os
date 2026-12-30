-- 13: autonomy levels and suspension (Enterprise District). Level 5 is what every agent could
-- already do, so a world saved earlier behaves as it did; only the owner changes a level.
    ALTER TABLE agents ADD COLUMN autonomy INTEGER NOT NULL DEFAULT 5 CHECK(autonomy BETWEEN 0 AND 5);
    ALTER TABLE agents ADD COLUMN suspended_at INTEGER;
