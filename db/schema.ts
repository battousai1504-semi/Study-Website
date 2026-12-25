import { index, integer, primaryKey, uniqueIndex, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Kept for backward-compatible migration from the MVP snapshot model.
// v1.1 no longer reads or writes this table.
export const appState = sqliteTable("app_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").unique(),
  displayName: text("display_name").notNull(),
  role: text("role", { enum: ["admin", "learner"] }).notNull().default("learner"),
  passwordHash: text("password_hash"),
  passwordSalt: text("password_salt"),
  mustChangePassword: integer("must_change_password", { mode: "boolean" }).notNull().default(false),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  approval: text("approval", { enum: ["approved", "pending", "rejected"] }).notNull().default("approved"),
  googleSub: text("google_sub"),
  requestNote: text("request_note").notNull().default(""),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [uniqueIndex("idx_users_google_sub").on(table.googleSub)]);

export const courses = sqliteTable("courses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  color: text("color").notNull().default("#7158e2"),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
  // Who can open the course besides its owner (created_by). `status` mirrors it for rollback only.
  sharing: text("sharing", { enum: ["private", "selected", "everyone"] }).notNull().default("private"),
  createdBy: text("created_by").references(() => users.id),
  position: integer("position").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("idx_courses_created_by").on(table.createdBy),
]);

export const chapters = sqliteTable("chapters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  position: integer("position").notNull().default(0),
}, (table) => [
  index("idx_chapters_course_id").on(table.courseId, table.position),
]);

export const lessons = sqliteTable("lessons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  chapterId: integer("chapter_id").notNull().references(() => chapters.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  content: text("content").notNull().default(""),
  durationMinutes: integer("duration_minutes").notNull().default(15),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
  position: integer("position").notNull().default(0),
});

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  courseId: integer("course_id").references(() => courses.id, { onDelete: "cascade" }),
  objectKey: text("object_key").notNull(),
  name: text("name").notNull(),
  size: integer("size").notNull(),
  contentType: text("content_type").notNull(),
  isVisibleToLearners: integer("is_visible_to_learners", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
}, (table) => [index("idx_documents_course_id").on(table.courseId)]);

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("idx_sessions_user_id").on(table.userId),
  index("idx_sessions_expires_at").on(table.expiresAt),
]);

export const userNotificationReads = sqliteTable("user_notification_reads", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  notificationId: text("notification_id").notNull(),
  readAt: text("read_at").notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.notificationId] })]);

export const courseQuizzes = sqliteTable("course_quizzes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
  kind: text("kind", { enum: ["full", "manual", "practice"] }).notNull().default("manual"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  durationMinutes: integer("duration_minutes").notNull().default(0),
  sourceDocumentId: text("source_document_id").references(() => documents.id, { onDelete: "set null" }),
  isArchived: integer("is_archived", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("idx_course_quizzes_course_id").on(table.courseId),
  index("idx_course_quizzes_created_by").on(table.createdBy),
  index("idx_course_quizzes_source_document").on(table.sourceDocumentId),
]);

export const questionBankItems = sqliteTable("question_bank_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  chapterId: integer("chapter_id").references(() => chapters.id, { onDelete: "set null" }),
  prompt: text("prompt").notNull(),
  explanation: text("explanation").notNull().default(""),
  sourceDocumentId: text("source_document_id").references(() => documents.id, { onDelete: "set null" }),
  sourcePage: integer("source_page"),
  sourceNumber: integer("source_number"),
  confidence: integer("confidence").notNull().default(100),
  reviewStatus: text("review_status", { enum: ["ready", "needs_review"] }).notNull().default("ready"),
  warnings: text("warnings").notNull().default("[]"),
  importJobId: text("import_job_id"),
  importPosition: integer("import_position"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("idx_question_bank_course_chapter").on(table.courseId, table.chapterId),
  index("idx_question_bank_import_position").on(table.importJobId, table.importPosition),
  index("idx_question_bank_chapter").on(table.chapterId),
  index("idx_question_bank_source_document").on(table.sourceDocumentId),
]);

export const questionBankArchives = sqliteTable("question_bank_archives", {
  bankQuestionId: integer("bank_question_id").notNull().references(() => questionBankItems.id, { onDelete: "cascade" }),
  archivedBy: text("archived_by").references(() => users.id, { onDelete: "set null" }),
  archivedAt: text("archived_at").notNull(),
}, (table) => [primaryKey({ columns: [table.bankQuestionId] }), index("idx_question_bank_archives_actor").on(table.archivedBy)]);

export const questionBankOptions = sqliteTable("question_bank_options", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bankQuestionId: integer("bank_question_id").notNull().references(() => questionBankItems.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull().default(false),
  position: integer("position").notNull().default(0),
}, (table) => [index("idx_question_bank_options_question").on(table.bankQuestionId)]);

export const courseQuestions = sqliteTable("course_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  quizId: integer("quiz_id").notNull().references(() => courseQuizzes.id, { onDelete: "cascade" }),
  prompt: text("prompt").notNull(),
  explanation: text("explanation").notNull().default(""),
  position: integer("position").notNull().default(0),
  bankQuestionId: integer("bank_question_id").references(() => questionBankItems.id, { onDelete: "set null" }),
  chapterId: integer("chapter_id").references(() => chapters.id, { onDelete: "set null" }),
  sourceDocumentId: text("source_document_id").references(() => documents.id, { onDelete: "set null" }),
  sourcePage: integer("source_page"),
  sourceNumber: integer("source_number"),
  confidence: integer("confidence").notNull().default(100),
  reviewStatus: text("review_status", { enum: ["ready", "needs_review"] }).notNull().default("ready"),
  warnings: text("warnings").notNull().default("[]"),
  correctedAt: text("corrected_at"),
}, (table) => [
  index("idx_course_questions_quiz_id").on(table.quizId),
  index("idx_course_questions_quiz_position").on(table.quizId, table.position),
  index("idx_course_questions_bank_question").on(table.bankQuestionId),
  index("idx_course_questions_chapter").on(table.chapterId),
  index("idx_course_questions_source_document").on(table.sourceDocumentId),
]);

export const courseAnswerOptions = sqliteTable("course_answer_options", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  questionId: integer("question_id").notNull().references(() => courseQuestions.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull().default(false),
  position: integer("position").notNull().default(0),
}, (table) => [index("idx_course_answer_options_question_position").on(table.questionId, table.position)]);

export const courseQuizAttempts = sqliteTable("course_quiz_attempts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  quizId: integer("quiz_id").notNull().references(() => courseQuizzes.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  submittedAt: text("submitted_at").notNull(),
}, (table) => [
  index("idx_course_attempts_user_id").on(table.userId, table.submittedAt),
  index("idx_course_attempts_quiz_id").on(table.quizId),
  index("idx_course_attempts_quiz_user_submitted").on(table.quizId, table.userId, table.submittedAt),
]);

export const courseQuizResponses = sqliteTable("course_quiz_responses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  attemptId: text("attempt_id").notNull().references(() => courseQuizAttempts.id, { onDelete: "cascade" }),
  questionId: integer("question_id").notNull().references(() => courseQuestions.id, { onDelete: "cascade" }),
  selectedOptionId: integer("selected_option_id").references(() => courseAnswerOptions.id),
  selectedOptionsJson: text("selected_options_json").notNull().default("[]"),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull(),
}, (table) => [
  index("idx_course_quiz_responses_attempt_id").on(table.attemptId),
  index("idx_course_quiz_responses_question_id").on(table.questionId),
  index("idx_course_quiz_responses_selected_option_id").on(table.selectedOptionId),
]);

export const courseQuizDrafts = sqliteTable("course_quiz_drafts", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  quizId: integer("quiz_id").notNull().references(() => courseQuizzes.id, { onDelete: "cascade" }),
  answersJson: text("answers_json").notNull().default("{}"),
  flaggedQuestionIdsJson: text("flagged_question_ids_json").notNull().default("[]"),
  currentIndex: integer("current_index").notNull().default(0),
  secondsLeft: integer("seconds_left"),
  attemptId: text("attempt_id"),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.quizId] }),
  index("idx_course_quiz_drafts_user_updated").on(table.userId, table.updatedAt),
  index("idx_course_quiz_drafts_quiz_id").on(table.quizId),
]);

export const courseStudyProgress = sqliteTable("course_study_progress", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  quizId: integer("quiz_id").notNull().references(() => courseQuizzes.id, { onDelete: "cascade" }),
  snapshotJson: text("snapshot_json").notNull(),
  revision: integer("revision").notNull().default(1),
  updatedAt: text("updated_at").notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.quizId] }), index("idx_study_progress_quiz").on(table.quizId)]);

export const courseQuestionReports = sqliteTable("course_question_reports", {
  id: text("id").primaryKey(),
  questionId: integer("question_id").notNull().references(() => courseQuestions.id, { onDelete: "cascade" }),
  bankQuestionId: integer("bank_question_id").references(() => questionBankItems.id, { onDelete: "set null" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason", { enum: ["wrong_answer", "unclear", "missing_content", "explanation", "other"] }).notNull(),
  details: text("details").notNull().default(""),
  snapshotJson: text("snapshot_json").notNull(),
  status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
  resolutionNote: text("resolution_note").notNull().default(""),
  revision: integer("revision").notNull().default(1),
  resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("idx_question_reports_question_user").on(table.questionId, table.userId),
  index("idx_question_reports_bank_status").on(table.bankQuestionId, table.status),
  index("idx_question_reports_user").on(table.userId),
  index("idx_question_reports_resolver").on(table.resolvedBy),
  index("idx_question_reports_status_updated").on(table.status, table.updatedAt, table.id),
]);

export const quizImportJobs = sqliteTable("quiz_import_jobs", {
  id: text("id").primaryKey(),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  documentId: text("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  quizId: integer("quiz_id").notNull().references(() => courseQuizzes.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["processing", "review", "failed"] }).notNull().default("processing"),
  progress: integer("progress").notNull().default(0),
  totalPages: integer("total_pages").notNull().default(0),
  processedPages: integer("processed_pages").notNull().default(0),
  detectedQuestions: integer("detected_questions").notNull().default(0),
  warningCount: integer("warning_count").notNull().default(0),
  errorMessage: text("error_message").notNull().default(""),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("idx_quiz_import_jobs_document_id").on(table.documentId),
  index("idx_quiz_import_jobs_quiz_id").on(table.quizId),
  index("idx_quiz_import_jobs_course").on(table.courseId),
  index("idx_quiz_import_jobs_created_by").on(table.createdBy),
]);

export const quizImportAiBatches = sqliteTable("quiz_import_ai_batches", {
  id: text("id").primaryKey(),
  documentId: text("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  requestedBy: text("requested_by").notNull().references(() => users.id),
  status: text("status", { enum: ["processing", "completed", "failed"] }).notNull().default("processing"),
  pagesJson: text("pages_json").notNull(),
  model: text("model").notNull(),
  resultJson: text("result_json").notNull().default("{}"),
  errorMessage: text("error_message").notNull().default(""),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("idx_quiz_import_ai_document").on(table.documentId),
  index("idx_quiz_import_ai_course").on(table.courseId),
  index("idx_quiz_import_ai_requested_by").on(table.requestedBy),
]);

export const flashcards = sqliteTable("flashcards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  front: text("front").notNull(),
  back: text("back").notNull(),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
  position: integer("position").notNull().default(0),
});

export const courseFlashcards = sqliteTable("course_flashcards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  front: text("front").notNull(),
  back: text("back").notNull(),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("published"),
  position: integer("position").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("idx_course_flashcards_course_id").on(table.courseId)]);

export const quizzes = sqliteTable("quizzes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
});

export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  quizId: integer("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  prompt: text("prompt").notNull(),
  explanation: text("explanation").notNull().default(""),
  position: integer("position").notNull().default(0),
});

export const answerOptions = sqliteTable("answer_options", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  questionId: integer("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull().default(false),
  position: integer("position").notNull().default(0),
});

export const enrollments = sqliteTable("enrollments", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  enrolledAt: text("enrolled_at").notNull(),
  expiresAt: text("expires_at"),
}, (table) => [primaryKey({ columns: [table.userId, table.courseId] }),
  index("idx_enrollments_course_id").on(table.courseId),
]);

export const lessonProgress = sqliteTable("lesson_progress", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  completedAt: text("completed_at").notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.lessonId] }),
]);

export const flashcardReviews = sqliteTable("flashcard_reviews", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  flashcardId: integer("flashcard_id").notNull().references(() => flashcards.id, { onDelete: "cascade" }),
  result: text("result", { enum: ["again", "remembered"] }).notNull(),
  reviewedAt: text("reviewed_at").notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.flashcardId] }),
]);

export const courseFlashcardReviews = sqliteTable("course_flashcard_reviews", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  flashcardId: integer("flashcard_id").notNull().references(() => courseFlashcards.id, { onDelete: "cascade" }),
  difficulty: text("difficulty", { enum: ["again", "hard", "good", "easy"] }).notNull(),
  nextReviewAt: text("next_review_at").notNull(),
  lastReviewedAt: text("last_reviewed_at").notNull(),
  intervalDays: integer("interval_days").notNull().default(0),
  easeFactor: integer("ease_factor").notNull().default(250),
}, (table) => [
  primaryKey({ columns: [table.userId, table.flashcardId] }),
  index("idx_course_flashcard_reviews_next").on(table.userId, table.nextReviewAt),
  index("idx_course_flashcard_reviews_flashcard").on(table.flashcardId),
]);

export const quizAttempts = sqliteTable("quiz_attempts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  quizId: integer("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  submittedAt: text("submitted_at").notNull(),
});

export const quizResponses = sqliteTable("quiz_responses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  attemptId: text("attempt_id").notNull().references(() => quizAttempts.id, { onDelete: "cascade" }),
  questionId: integer("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  selectedOptionId: integer("selected_option_id").references(() => answerOptions.id),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull(),
});

export const courseArchives = sqliteTable("course_archives", {
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  archivedBy: text("archived_by").references(() => users.id, { onDelete: "set null" }),
  archivedAt: text("archived_at").notNull(),
}, (t) => [primaryKey({ columns: [t.courseId] }), index("idx_course_archives_actor").on(t.archivedBy)]);
export const learnerAccessVersions = sqliteTable("learner_access_versions", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull().default(0), operationId: text("operation_id").notNull(),
}, (t) => [primaryKey({ columns: [t.userId] })]);
export const adminAuditEvents = sqliteTable("admin_audit_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(), entityType: text("entity_type").notNull(), entityId: text("entity_id").notNull(), createdAt: text("created_at").notNull(),
}, (t) => [index("idx_admin_audit_actor").on(t.actorId, t.id), index("idx_admin_audit_entity").on(t.entityType, t.id)]);
export const loginRateLimits = sqliteTable("login_rate_limits", {
  key: text("key").primaryKey().notNull(), attempts: integer("attempts").notNull(), expiresAt: integer("expires_at").notNull(), operationId: text("operation_id").notNull(),
}, (t) => [index("idx_login_rate_expiry").on(t.expiresAt)]);
