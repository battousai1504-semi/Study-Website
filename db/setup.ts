import { hashPassword, validatePassword } from "./password";
import type { D1DatabaseLike } from "./runtime";

export const DEFAULT_ADMIN_USERNAME = "minhthu";

/**
 * No administrator password is stored in source. A new installation creates the
 * administrator only when the operator supplies a bootstrap password; the
 * account is then forced to change it at first sign-in.
 */
function usableBootstrapPassword(password: string | undefined) {
  return password && !validatePassword(password) ? password : null;
}

async function insertBootstrapAdmin(db: D1DatabaseLike, password: string) {
  const now = new Date().toISOString();
  const hashed = await hashPassword(password);
  await db.prepare(`
    INSERT OR IGNORE INTO users (
      id, email, username, display_name, role, password_hash, password_salt,
      must_change_password, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'admin', ?, ?, 1, 1, ?, ?)
  `).bind(
    crypto.randomUUID(),
    "minhthu@studyflow.local",
    DEFAULT_ADMIN_USERNAME,
    "Minh Thu",
    hashed.hash,
    hashed.salt,
    now,
    now,
  ).run();
}

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY NOT NULL, email TEXT NOT NULL UNIQUE, username TEXT UNIQUE, display_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'learner' CHECK(role IN ('admin','learner')), password_hash TEXT, password_salt TEXT, must_change_password INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, approval TEXT NOT NULL DEFAULT 'approved' CHECK(approval IN ('approved','pending','rejected')), google_sub TEXT, request_note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS courses (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#8b5cf6', status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published')), sharing TEXT NOT NULL DEFAULT 'private' CHECK(sharing IN ('private','selected','everyone')), created_by TEXT REFERENCES users(id), position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS chapters (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, title TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY NOT NULL, course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE, object_key TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, content_type TEXT NOT NULL, is_visible_to_learners INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS course_quizzes (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), kind TEXT NOT NULL DEFAULT 'manual' CHECK(kind IN ('full','manual','practice')), created_by TEXT REFERENCES users(id) ON DELETE SET NULL, duration_minutes INTEGER NOT NULL DEFAULT 0, source_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL, is_archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS question_bank_items (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL, prompt TEXT NOT NULL, explanation TEXT NOT NULL DEFAULT '', source_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL, source_page INTEGER, source_number INTEGER, confidence INTEGER NOT NULL DEFAULT 100, review_status TEXT NOT NULL DEFAULT 'ready' CHECK(review_status IN ('ready','needs_review')), warnings TEXT NOT NULL DEFAULT '[]', import_job_id TEXT, import_position INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS question_bank_archives (bank_question_id INTEGER PRIMARY KEY NOT NULL REFERENCES question_bank_items(id) ON DELETE CASCADE, archived_by TEXT REFERENCES users(id) ON DELETE SET NULL, archived_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_question_bank_archives_actor ON question_bank_archives(archived_by)`,
  `CREATE TABLE IF NOT EXISTS question_bank_options (id INTEGER PRIMARY KEY AUTOINCREMENT, bank_question_id INTEGER NOT NULL REFERENCES question_bank_items(id) ON DELETE CASCADE, content TEXT NOT NULL, is_correct INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS course_questions (id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE, prompt TEXT NOT NULL, explanation TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0, bank_question_id INTEGER REFERENCES question_bank_items(id) ON DELETE SET NULL, chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL, source_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL, source_page INTEGER, source_number INTEGER, confidence INTEGER NOT NULL DEFAULT 100, review_status TEXT NOT NULL DEFAULT 'ready' CHECK(review_status IN ('ready','needs_review')), warnings TEXT NOT NULL DEFAULT '[]', corrected_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS course_answer_options (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL REFERENCES course_questions(id) ON DELETE CASCADE, content TEXT NOT NULL, is_correct INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS course_quiz_attempts (id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, quiz_id INTEGER NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE, score INTEGER NOT NULL, total INTEGER NOT NULL, submitted_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS course_quiz_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id TEXT NOT NULL REFERENCES course_quiz_attempts(id) ON DELETE CASCADE, question_id INTEGER NOT NULL REFERENCES course_questions(id) ON DELETE CASCADE, selected_option_id INTEGER REFERENCES course_answer_options(id), selected_options_json TEXT NOT NULL DEFAULT '[]', is_correct INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS course_quiz_drafts (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, quiz_id INTEGER NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE, answers_json TEXT NOT NULL DEFAULT '{}', flagged_question_ids_json TEXT NOT NULL DEFAULT '[]', current_index INTEGER NOT NULL DEFAULT 0, seconds_left INTEGER, attempt_id TEXT, updated_at TEXT NOT NULL, PRIMARY KEY(user_id, quiz_id))`,
  `CREATE TABLE IF NOT EXISTS quiz_import_jobs (id TEXT PRIMARY KEY NOT NULL, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, quiz_id INTEGER NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','review','failed')), progress INTEGER NOT NULL DEFAULT 0, total_pages INTEGER NOT NULL DEFAULT 0, processed_pages INTEGER NOT NULL DEFAULT 0, detected_questions INTEGER NOT NULL DEFAULT 0, warning_count INTEGER NOT NULL DEFAULT 0, error_message TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS enrollments (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, enrolled_at TEXT NOT NULL, expires_at TEXT, PRIMARY KEY(user_id, course_id))`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_token_expires ON sessions(token_hash, expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_documents_course_id ON documents(course_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quizzes_course_id ON course_quizzes(course_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_questions_quiz_id ON course_questions(quiz_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_questions_quiz_position ON course_questions(quiz_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_course_answer_options_question_position ON course_answer_options(question_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_chapters_course_id ON chapters(course_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_question_bank_course_chapter ON question_bank_items(course_id, chapter_id)`,
  `CREATE INDEX IF NOT EXISTS idx_question_bank_import_position ON question_bank_items(import_job_id, import_position)`,
  `CREATE INDEX IF NOT EXISTS idx_question_bank_options_question ON question_bank_options(bank_question_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_attempts_user_id ON course_quiz_attempts(user_id, submitted_at)`,
  `CREATE INDEX IF NOT EXISTS idx_course_attempts_quiz_id ON course_quiz_attempts(quiz_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_attempts_quiz_user_submitted ON course_quiz_attempts(quiz_id, user_id, submitted_at)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quiz_responses_attempt_id ON course_quiz_responses(attempt_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quiz_responses_question_id ON course_quiz_responses(question_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quiz_responses_selected_option_id ON course_quiz_responses(selected_option_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quiz_drafts_user_updated ON course_quiz_drafts(user_id, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quiz_drafts_quiz_id ON course_quiz_drafts(quiz_id)`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_import_jobs_document_id ON quiz_import_jobs(document_id)`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_import_jobs_quiz_id ON quiz_import_jobs(quiz_id)`,
  `CREATE TABLE IF NOT EXISTS course_flashcards (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, front TEXT NOT NULL, back TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published')), position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_course_flashcards_course_id ON course_flashcards(course_id)`,
  `CREATE TABLE IF NOT EXISTS course_flashcard_reviews (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, flashcard_id INTEGER NOT NULL REFERENCES course_flashcards(id) ON DELETE CASCADE, difficulty TEXT NOT NULL CHECK(difficulty IN ('again','hard','good','easy')), next_review_at TEXT NOT NULL, last_reviewed_at TEXT NOT NULL, interval_days INTEGER NOT NULL DEFAULT 0, ease_factor INTEGER NOT NULL DEFAULT 250, PRIMARY KEY(user_id, flashcard_id))`,
  `CREATE INDEX IF NOT EXISTS idx_course_flashcard_reviews_next ON course_flashcard_reviews(user_id, next_review_at)`,
  `CREATE TABLE IF NOT EXISTS quiz_import_ai_batches (
	id text PRIMARY KEY NOT NULL,
	document_id text NOT NULL,
	course_id integer NOT NULL,
	requested_by text NOT NULL,
	status text DEFAULT 'processing' NOT NULL,
	pages_json text NOT NULL,
	model text NOT NULL,
	result_json text DEFAULT '{}' NOT NULL,
	error_message text DEFAULT '' NOT NULL,
	input_tokens integer DEFAULT 0 NOT NULL,
	output_tokens integer DEFAULT 0 NOT NULL,
	created_at text NOT NULL,
	updated_at text NOT NULL,
	FOREIGN KEY (document_id) REFERENCES documents(id) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (course_id) REFERENCES courses(id) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (requested_by) REFERENCES users(id) ON UPDATE no action ON DELETE no action
)`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_import_ai_document ON quiz_import_ai_batches (document_id)`,
  `CREATE TABLE IF NOT EXISTS user_notification_reads (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, notification_id TEXT NOT NULL, read_at TEXT NOT NULL, PRIMARY KEY(user_id, notification_id))`,
  `CREATE INDEX IF NOT EXISTS idx_courses_created_by ON courses(created_by)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quizzes_created_by ON course_quizzes(created_by)`,
  `CREATE INDEX IF NOT EXISTS idx_course_quizzes_source_document ON course_quizzes(source_document_id)`,
  `CREATE INDEX IF NOT EXISTS idx_question_bank_chapter ON question_bank_items(chapter_id)`,
  `CREATE INDEX IF NOT EXISTS idx_question_bank_source_document ON question_bank_items(source_document_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_questions_bank_question ON course_questions(bank_question_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_questions_chapter ON course_questions(chapter_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_questions_source_document ON course_questions(source_document_id)`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_import_jobs_course ON quiz_import_jobs(course_id)`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_import_jobs_created_by ON quiz_import_jobs(created_by)`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_import_ai_course ON quiz_import_ai_batches(course_id)`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_import_ai_requested_by ON quiz_import_ai_batches(requested_by)`,
  `CREATE INDEX IF NOT EXISTS idx_enrollments_course_id ON enrollments(course_id)`,
  `CREATE INDEX IF NOT EXISTS idx_course_flashcard_reviews_flashcard ON course_flashcard_reviews(flashcard_id)`,
  `CREATE TABLE IF NOT EXISTS course_study_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_id INTEGER NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE,
  snapshot_json TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, quiz_id)
)`,
  `CREATE INDEX IF NOT EXISTS idx_study_progress_quiz ON course_study_progress(quiz_id)`,
  `CREATE TABLE IF NOT EXISTS course_question_reports (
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
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_question_reports_question_user ON course_question_reports(question_id, user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_question_reports_bank_status ON course_question_reports(bank_question_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_question_reports_user ON course_question_reports(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_question_reports_resolver ON course_question_reports(resolved_by)`,
  `CREATE INDEX IF NOT EXISTS idx_question_reports_status_updated ON course_question_reports(status, updated_at, id)`,
];

async function ensureColumn(db: D1DatabaseLike, table: string, column: string, definition: string) {
  const columns = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  if (!columns.results.some((item) => item.name === column)) {
    await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
    return true;
  }
  return false;
}

// Same data step as drizzle/0018: runs only when the sharing column is new.
async function upgradeOwnershipAndSharing(db: D1DatabaseLike) {
  await ensureColumn(db, "users", "approval", "TEXT NOT NULL DEFAULT 'approved' CHECK(approval IN ('approved','pending','rejected'))");
  await ensureColumn(db, "users", "google_sub", "TEXT");
  await ensureColumn(db, "users", "request_note", "TEXT NOT NULL DEFAULT ''");
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub)").run();
  await ensureColumn(db, "course_questions", "corrected_at", "TEXT");
  await ensureColumn(db, "course_quiz_drafts", "attempt_id", "TEXT");
  if (!await ensureColumn(db, "courses", "sharing", "TEXT NOT NULL DEFAULT 'private' CHECK(sharing IN ('private','selected','everyone'))")) return;
  await db.batch([
    db.prepare("UPDATE courses SET sharing = 'selected' WHERE status = 'published'"),
    db.prepare(`UPDATE courses SET created_by = (SELECT id FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY created_at, id LIMIT 1)
      WHERE EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND is_active = 1)
        AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = courses.created_by AND u.role = 'admin' AND u.is_active = 1)`),
    db.prepare("DELETE FROM enrollments WHERE expires_at IS NOT NULL AND expires_at <= ?").bind(new Date().toISOString()),
    db.prepare("UPDATE enrollments SET expires_at = NULL WHERE expires_at IS NOT NULL"),
  ]);
}

const adminWorkflowSchema = `-- Additive Admin workflow upgrade; apply remotely only with approval for this release.
CREATE TABLE IF NOT EXISTS course_archives (
  course_id INTEGER PRIMARY KEY NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  archived_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_course_archives_actor ON course_archives(archived_by);
CREATE TABLE IF NOT EXISTS learner_access_versions (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 0,
  operation_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_actor ON admin_audit_events(actor_id, id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_entity ON admin_audit_events(entity_type, id);
CREATE TABLE IF NOT EXISTS login_rate_limits (
  key TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  operation_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_rate_expiry ON login_rate_limits(expires_at);
`;

export async function prepareDatabase(db: D1DatabaseLike, bootstrapAdminPassword?: string) {
  // New additive tables are created after their parent tables below.
  for (const statement of schemaStatements.slice(0, 4)) await db.prepare(statement).run();
  await ensureColumn(db, "users", "username", "TEXT");
  await ensureColumn(db, "users", "password_hash", "TEXT");
  await ensureColumn(db, "users", "password_salt", "TEXT");
  await ensureColumn(db, "users", "must_change_password", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "users", "is_active", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(db, "documents", "course_id", "INTEGER REFERENCES courses(id) ON DELETE CASCADE");
  await ensureColumn(db, "documents", "is_visible_to_learners", "INTEGER NOT NULL DEFAULT 1");
  for (const statement of schemaStatements.slice(4)) await db.prepare(statement).run();
  await ensureColumn(db, "course_quizzes", "source_document_id", "TEXT REFERENCES documents(id) ON DELETE SET NULL");
  await ensureColumn(db, "course_quizzes", "kind", "TEXT NOT NULL DEFAULT 'manual'");
  await ensureColumn(db, "course_quizzes", "created_by", "TEXT REFERENCES users(id) ON DELETE SET NULL");
  await ensureColumn(db, "course_quizzes", "duration_minutes", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "course_quizzes", "is_archived", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "course_quiz_responses", "selected_options_json", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "course_questions", "bank_question_id", "INTEGER REFERENCES question_bank_items(id) ON DELETE SET NULL");
  await ensureColumn(db, "course_questions", "chapter_id", "INTEGER REFERENCES chapters(id) ON DELETE SET NULL");
  await ensureColumn(db, "course_questions", "source_document_id", "TEXT REFERENCES documents(id) ON DELETE SET NULL");
  await ensureColumn(db, "course_questions", "source_page", "INTEGER");
  await ensureColumn(db, "course_questions", "source_number", "INTEGER");
  await ensureColumn(db, "course_questions", "confidence", "INTEGER NOT NULL DEFAULT 100");
  await ensureColumn(db, "course_questions", "review_status", "TEXT NOT NULL DEFAULT 'ready'");
  await ensureColumn(db, "course_questions", "warnings", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "enrollments", "expires_at", "TEXT");
  await upgradeOwnershipAndSharing(db);

  for (const statement of adminWorkflowSchema.replace(/--[^\n]*/g, "").split(";").filter((part) => part.trim())) await db.prepare(statement).run();

  const admin = await db.prepare(
    "SELECT id, password_hash AS passwordHash FROM users WHERE username = ?",
  ).bind(DEFAULT_ADMIN_USERNAME).first<{ id: string; passwordHash: string | null }>();
  const initialPassword = usableBootstrapPassword(bootstrapAdminPassword);
  if (!admin && initialPassword) await insertBootstrapAdmin(db, initialPassword);
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(new Date().toISOString()).run();
  await db.prepare("PRAGMA optimize").run();
}

export async function ensureDefaultAdmin(db: D1DatabaseLike, bootstrapAdminPassword?: string) {
  const password = usableBootstrapPassword(bootstrapAdminPassword);
  if (!password) return;
  const admin = await db.prepare("SELECT id FROM users WHERE username = ?")
    .bind(DEFAULT_ADMIN_USERNAME).first<{ id: string }>();
  if (!admin) await insertBootstrapAdmin(db, password);
}
