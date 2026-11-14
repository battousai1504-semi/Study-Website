CREATE TABLE IF NOT EXISTS course_study_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_id INTEGER NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE,
  snapshot_json TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, quiz_id)
);
CREATE INDEX IF NOT EXISTS idx_study_progress_quiz ON course_study_progress(quiz_id);

CREATE TABLE IF NOT EXISTS course_question_reports (
  id TEXT PRIMARY KEY NOT NULL,
  question_id INTEGER NOT NULL REFERENCES course_questions(id) ON DELETE CASCADE,
  bank_question_id INTEGER REFERENCES question_bank_items(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('wrong_answer','unclear','missing_content','explanation','other')),
  details TEXT NOT NULL DEFAULT '',
  snapshot_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
  resolution_note TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_question_reports_question_user ON course_question_reports(question_id, user_id);
CREATE INDEX IF NOT EXISTS idx_question_reports_bank_status ON course_question_reports(bank_question_id, status);
CREATE INDEX IF NOT EXISTS idx_question_reports_user ON course_question_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_question_reports_resolver ON course_question_reports(resolved_by);
CREATE INDEX IF NOT EXISTS idx_question_reports_status_updated ON course_question_reports(status, updated_at, id);
