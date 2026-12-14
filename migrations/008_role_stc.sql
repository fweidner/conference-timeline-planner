-- The steering committee's role code was "SC". It is now "STC", so it can't be confused with the supercommittee
-- ("SPC"). Role codes are stored as JSON strings; a value that is exactly "SC" is a role code (a title or note of
-- exactly "SC" would be rewritten too, which is harmless). The change log is rewritten as well, so undoing an older
-- role change restores "STC", not a code that no longer exists.
UPDATE roles SET code = 'STC' WHERE code = 'SC' AND NOT EXISTS (SELECT 1 FROM roles WHERE code = 'STC');
UPDATE tasks SET roles = replace(roles, '"SC"', '"STC"') WHERE roles LIKE '%"SC"%';
UPDATE users SET roles = replace(roles, '"SC"', '"STC"') WHERE roles LIKE '%"SC"%';
UPDATE feeds SET filter = replace(filter, '"SC"', '"STC"') WHERE filter LIKE '%"SC"%';
UPDATE snapshots SET data = replace(data, '"SC"', '"STC"') WHERE data LIKE '%"SC"%';
UPDATE change_entries SET old_value = replace(old_value, '"SC"', '"STC"') WHERE field IN ('roles', '__task') AND old_value LIKE '%"SC"%';
UPDATE change_entries SET new_value = replace(new_value, '"SC"', '"STC"') WHERE field IN ('roles', '__task') AND new_value LIKE '%"SC"%';
