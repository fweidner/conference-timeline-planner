-- A milestone is a date, not work: it has no roles, no workload and no message template.
UPDATE tasks SET roles = '[]', workload_level = 3, message_template = NULL WHERE kind = 'milestone';
