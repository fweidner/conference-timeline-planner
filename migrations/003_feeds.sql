-- Calendar feeds. Only a SHA-256 hash of the token is stored; the URL is shown once.
-- Feeds belong to an account and are deleted with it.
CREATE TABLE feeds (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  filter     TEXT NOT NULL,          -- JSON FeedFilter
  is_public  INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX feeds_user ON feeds(user_id);
