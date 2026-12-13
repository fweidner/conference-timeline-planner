-- Workload on a 1-5 scale (1 very light, 3 normal, 5 very high).
-- SQLite cannot change the old column's CHECK, so the level gets its own column;
-- the old text column stays, unused, at its default.
ALTER TABLE tasks ADD COLUMN workload_level INTEGER NOT NULL DEFAULT 3 CHECK (workload_level BETWEEN 1 AND 5);
UPDATE tasks SET workload_level = CASE workload WHEN 'high' THEN 4 WHEN 'very_high' THEN 5 ELSE 3 END;
