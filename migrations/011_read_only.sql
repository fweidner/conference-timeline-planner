-- Read-only accounts: they see the whole plan but change nothing in it. Existing accounts keep their rights.
-- An account is read-only, an editor or an admin, never read-only and an admin at once.
ALTER TABLE users ADD COLUMN read_only INTEGER NOT NULL DEFAULT 0
  CHECK (read_only IN (0, 1) AND NOT (read_only = 1 AND is_admin = 1));
