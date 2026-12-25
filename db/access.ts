import type { D1DatabaseLike } from "./runtime";

/**
 * The single definition of who can open what. `created_by` owns a course; the
 * site administrator has no special view of other people's content.
 *
 * Fragments expect the aliases c (courses) and q (course_quizzes) and bind the
 * current user id once per "?", which the matching *Args helpers supply.
 */
export const COURSE_VISIBLE = `NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id)
  AND (c.created_by = ? OR c.sharing = 'everyone' OR (c.sharing = 'selected'
    AND EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.user_id = ?)))`;
export const courseVisibleArgs = (userId: string) => [userId, userId];

/** Shared quizzes need status 'published'; the owner also studies hidden ones. */
export const QUIZ_VISIBLE = `q.is_archived = 0 AND ${COURSE_VISIBLE}
  AND ((q.kind = 'practice' AND q.created_by = ?) OR (q.kind != 'practice' AND (q.status = 'published' OR c.created_by = ?)))`;
export const quizVisibleArgs = (userId: string) => [userId, userId, userId, userId];

/** An open report from anyone keeps a question out of practice until its owner has checked it. */
export const hasOpenReport = (question: string) => `(EXISTS (SELECT 1 FROM course_question_reports r WHERE r.question_id = ${question}.id AND r.status = 'open')
  OR EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = ${question}.bank_question_id AND r.status = 'open'))`;

/** A question that can be answered and graded: reviewed, with a prompt, 2+ filled options and a correct one. */
export const playableQuestion = (question: string) => `(${question}.review_status = 'ready' AND TRIM(${question}.prompt) != ''
  AND (SELECT COUNT(*) FROM course_answer_options o WHERE o.question_id = ${question}.id) >= 2
  AND NOT EXISTS (SELECT 1 FROM course_answer_options o WHERE o.question_id = ${question}.id AND TRIM(o.content) = '')
  AND EXISTS (SELECT 1 FROM course_answer_options o WHERE o.question_id = ${question}.id AND o.is_correct = 1))`;

/** Bank items a person may practise in a visible course c, open reports aside. Binds the user id once. */
export const PRACTICE_BANK_ITEM = `b.review_status = 'ready'
  AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = b.id)
  AND EXISTS (SELECT 1 FROM question_bank_options o WHERE o.bank_question_id = b.id AND o.is_correct = 1)
  AND (c.created_by = ? OR EXISTS (SELECT 1 FROM course_questions used JOIN course_quizzes uq ON uq.id = used.quiz_id
    WHERE used.bank_question_id = b.id AND uq.status = 'published' AND uq.kind != 'practice' AND uq.is_archived = 0))`;
export const BANK_ITEM_REPORTED = "EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = b.id AND r.status = 'open')";

export function denied(message: string, status = 404): never {
  throw Response.json({ error: message }, { status, headers: { "cache-control": "private, no-store" } });
}
export const isId = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

export async function requireVisibleCourse(db: D1DatabaseLike, userId: string, courseId: unknown) {
  const course = isId(courseId) ? await db.prepare(`SELECT c.id, c.title, c.created_by = ? AS isOwner FROM courses c WHERE c.id = ? AND ${COURSE_VISIBLE}`)
    .bind(userId, courseId, ...courseVisibleArgs(userId)).first<{ id: number; title: string; isOwner: number }>() : null;
  return course ?? denied("Khóa học không tồn tại hoặc không còn được chia sẻ với bạn.");
}

export async function requireVisibleQuiz(db: D1DatabaseLike, userId: string, quizId: unknown) {
  const quiz = isId(quizId) ? await db.prepare(`SELECT q.id, q.kind, c.created_by = ? AS isOwner
    FROM course_quizzes q JOIN courses c ON c.id = q.course_id WHERE q.id = ? AND ${QUIZ_VISIBLE}`)
    .bind(userId, quizId, ...quizVisibleArgs(userId)).first<{ id: number; kind: string; isOwner: number }>() : null;
  return quiz ?? denied("Quiz không tồn tại hoặc không còn được chia sẻ với bạn.");
}

/** Editing needs ownership, for the administrator too. Archived courses must be restored first. */
export async function requireOwnedCourse(db: D1DatabaseLike, userId: string, courseId: unknown, options: { archived?: boolean } = {}) {
  const course = isId(courseId) ? await db.prepare(`SELECT c.id, c.title, c.sharing, EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id) AS isArchived
    FROM courses c WHERE c.id = ? AND c.created_by = ?`).bind(courseId, userId).first<{ id: number; title: string; sharing: Sharing; isArchived: number }>() : null;
  if (!course) return denied("Không tìm thấy khóa học này trong các khóa của bạn.");
  if (course.isArchived && !options.archived) return denied("Khóa học đang được lưu trữ. Khôi phục khóa trước khi chỉnh sửa.", 409);
  return course;
}

/** `hidden` also accepts the private shell of an import that is still running. */
export async function requireOwnedQuiz(db: D1DatabaseLike, userId: string, quizId: unknown, options: { hidden?: boolean } = {}) {
  const quiz = isId(quizId) ? await db.prepare(`SELECT q.id, q.course_id AS courseId, q.title, q.status, EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id) AS isArchived
    FROM course_quizzes q JOIN courses c ON c.id = q.course_id
    WHERE q.id = ? AND c.created_by = ? AND q.kind != 'practice'${options.hidden ? "" : " AND q.is_archived = 0"}`)
    .bind(quizId, userId).first<{ id: number; courseId: number; title: string; status: "draft" | "published"; isArchived: number }>() : null;
  if (!quiz) return denied("Không tìm thấy quiz này trong các khóa của bạn.");
  if (quiz.isArchived) return denied("Khóa học đang được lưu trữ. Khôi phục khóa trước khi chỉnh sửa.", 409);
  return quiz;
}

export type Sharing = "private" | "selected" | "everyone";
