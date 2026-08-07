CREATE TABLE IF NOT EXISTS course_quiz_drafts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_id INTEGER NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE,
  answers_json TEXT NOT NULL DEFAULT '{}',
  flagged_question_ids_json TEXT NOT NULL DEFAULT '[]',
  current_index INTEGER NOT NULL DEFAULT 0,
  seconds_left INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, quiz_id)
);

CREATE INDEX IF NOT EXISTS idx_course_quiz_drafts_user_updated
ON course_quiz_drafts(user_id, updated_at);
