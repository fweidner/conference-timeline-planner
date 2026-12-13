-- One plan per deployment (the table exists so the model could grow, but the UI never switches plans).
CREATE TABLE plans (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL,
  anchor_task_id TEXT,
  conf_start     TEXT,
  conf_end       TEXT,
  created_at     TEXT NOT NULL
);

-- Roles are labels on tasks, not permissions.
CREATE TABLE roles (
  code    TEXT PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  name    TEXT NOT NULL,
  color   TEXT NOT NULL,
  sort    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE phases (
  id         INTEGER PRIMARY KEY,
  plan_id    INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  color      INTEGER NOT NULL DEFAULT 0, -- index into the muted pastel palette
  sort       INTEGER NOT NULL DEFAULT 0,
  is_handoff INTEGER NOT NULL DEFAULT 0  -- the "Hand-offs" lane, always last
);

CREATE TABLE tasks (
  id               TEXT PRIMARY KEY,
  plan_id          INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  kind             TEXT NOT NULL CHECK (kind IN ('task', 'milestone', 'buffer')),
  title            TEXT NOT NULL,
  phase_id         INTEGER NOT NULL REFERENCES phases(id),
  start            TEXT,
  end              TEXT,
  notes            TEXT,
  pcs_note         TEXT,
  workload         TEXT NOT NULL DEFAULT 'normal' CHECK (workload IN ('normal', 'high', 'very_high')),
  track            TEXT NOT NULL DEFAULT 'both' CHECK (track IN ('conference', 'journal', 'both')),
  done             INTEGER NOT NULL DEFAULT 0,
  sort             INTEGER NOT NULL DEFAULT 0,
  duration_locked  INTEGER NOT NULL DEFAULT 0,
  pinned           INTEGER NOT NULL DEFAULT 0,
  visibility       TEXT CHECK (visibility IN ('public', 'internal')),
  aoe              INTEGER NOT NULL DEFAULT 0,
  roles            TEXT NOT NULL DEFAULT '[]',
  checklist        TEXT NOT NULL DEFAULT '[]',
  links            TEXT NOT NULL DEFAULT '[]',
  recurrence       TEXT,
  message_template TEXT,
  handoff          TEXT,
  review_flags     TEXT NOT NULL DEFAULT '[]',
  source_row       INTEGER,
  version          INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  updated_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  CHECK ((start IS NULL) = (end IS NULL))
);
CREATE INDEX tasks_phase ON tasks(phase_id, sort);

-- Finish-to-start: to.start >= from.end + lag (lag 0: the successor may start on the predecessor's end day).
CREATE TABLE dependencies (
  id        INTEGER PRIMARY KEY,
  plan_id   INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  from_task TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  to_task   TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  lag       INTEGER NOT NULL DEFAULT 0,
  UNIQUE (from_task, to_task),
  CHECK (from_task != to_task)
);

CREATE TABLE holidays (
  id          INTEGER PRIMARY KEY,
  plan_id     INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  tradition   TEXT NOT NULL,
  start       TEXT NOT NULL,
  end         TEXT NOT NULL,
  approximate INTEGER NOT NULL DEFAULT 0,
  kind        TEXT NOT NULL DEFAULT 'holiday' CHECK (kind IN ('holiday', 'observance')),
  note        TEXT
);

-- Entered by hand; nothing is fetched automatically.
CREATE TABLE conferences (
  id      INTEGER PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  name    TEXT NOT NULL,
  type    TEXT NOT NULL CHECK (type IN ('submission', 'notification', 'conference')),
  start   TEXT NOT NULL,
  end     TEXT NOT NULL,
  url     TEXT,
  note    TEXT
);

CREATE TABLE snapshots (
  id         INTEGER PRIMARY KEY,
  plan_id    INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  data       TEXT NOT NULL -- JSON: { tasks, deps }
);

-- One row per user action (a reschedule that moved 14 tasks is one action).
CREATE TABLE change_actions (
  id        INTEGER PRIMARY KEY,
  plan_id   INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  user_id   INTEGER REFERENCES users(id) ON DELETE SET NULL, -- NULL: "deleted user"
  at        TEXT NOT NULL,
  kind      TEXT NOT NULL, -- edit | reschedule | create | delete | undo | import | restore | seed
  summary   TEXT NOT NULL,
  undone_at TEXT,
  undo_of   INTEGER REFERENCES change_actions(id) ON DELETE SET NULL
);
CREATE INDEX change_actions_user ON change_actions(user_id, id);

-- field: a task column, or '__task' (whole task created/deleted) or '__dep' (dependency added/removed).
-- Values are JSON.
CREATE TABLE change_entries (
  id        INTEGER PRIMARY KEY,
  action_id INTEGER NOT NULL REFERENCES change_actions(id) ON DELETE CASCADE,
  task_id   TEXT,
  field     TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT
);
CREATE INDEX change_entries_action ON change_entries(action_id);
CREATE INDEX change_entries_task ON change_entries(task_id);
