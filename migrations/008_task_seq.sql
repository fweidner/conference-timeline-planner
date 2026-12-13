-- New task ids came from the highest id in use, so deleting t087 and adding an item gave t087 again, and both
-- items then shared one history. plans.task_seq is the highest t-number this plan has ever used; it only grows.
-- Start it from every id the log or a snapshot still mentions.
ALTER TABLE plans ADD COLUMN task_seq INTEGER NOT NULL DEFAULT 0;
UPDATE plans SET task_seq = MAX(
  COALESCE((SELECT MAX(CAST(substr(id, 2) AS INTEGER)) FROM tasks WHERE id GLOB 't[0-9]*' AND plan_id = plans.id), 0),
  COALESCE((SELECT MAX(CAST(substr(e.task_id, 2) AS INTEGER)) FROM change_entries e JOIN change_actions a ON a.id = e.action_id
            WHERE e.task_id GLOB 't[0-9]*' AND a.plan_id = plans.id), 0),
  COALESCE((SELECT MAX(CAST(substr(json_extract(j.value, '$.id'), 2) AS INTEGER)) FROM snapshots s, json_each(s.data, '$.tasks') j
            WHERE json_extract(j.value, '$.id') GLOB 't[0-9]*' AND s.plan_id = plans.id), 0)
);
