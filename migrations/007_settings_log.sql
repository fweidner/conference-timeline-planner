-- Admin changes (phases, plan settings, holidays, other conferences) were logged as 'edit' actions marked undone
-- at once, to keep them off the undo stack; the Changes page then labelled each of them "undone".
-- They now have their own kind. Phase changes made from now on are logged with entries and can be undone; these
-- older ones have no entries, so they stay off the undo stack with the settings changes.
-- Only commit() writes 'edit' actions with entries, and it never keeps an action without one.
UPDATE change_actions SET kind = 'settings', undone_at = NULL
WHERE kind = 'edit' AND NOT EXISTS (SELECT 1 FROM change_entries e WHERE e.action_id = change_actions.id);
