CREATE TABLE comparisons (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  source_label TEXT NOT NULL,
  target_label TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  report TEXT NOT NULL CHECK (json_valid(report)),
  demo INTEGER NOT NULL CHECK (demo IN (0, 1)),
  partial INTEGER NOT NULL CHECK (partial IN (0, 1))
) STRICT;

CREATE INDEX comparisons_by_user ON comparisons (user_id, created_at DESC, id);
