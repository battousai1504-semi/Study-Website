-- Source deletion is reversible; quiz snapshots, attempts and reports keep their links.
CREATE TABLE IF NOT EXISTS question_bank_archives (
  bank_question_id INTEGER PRIMARY KEY NOT NULL REFERENCES question_bank_items(id) ON DELETE CASCADE,
  archived_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_question_bank_archives_actor ON question_bank_archives(archived_by);
