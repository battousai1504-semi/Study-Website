import { requireUser } from "@/db/authz";
import type { QuizHistory } from "@/app/types";
import { databaseQuotaResponse } from "@/lib/database-errors";

type CourseRow = {
  id: number;
  code: string;
  title: string;
  description: string;
  color: string;
  status: "draft" | "published";
  accessExpiresAt: string | null;
  bankQuestionCount: number;
  isArchived: number;
};
type DocumentRow = { id: string; courseId: number; name: string; size: number; createdAt: string; isVisibleToLearners: number };
type EnrollmentRow = { userId: string; courseId: number; enrolledAt: string; expiresAt: string | null };
type ChapterRow = { id: number; courseId: number; title: string; position: number; questionCount: number };
type QuizRow = {
  id: number;
  courseId: number;
  title: string;
  status: "draft" | "published";
  sourceDocumentId: string | null;
  kind: "full" | "manual" | "practice";
  createdBy: string | null;
  creatorUsername: string | null;
  creatorRole: "admin" | "learner" | null;
  durationMinutes: number;
  attemptCount: number;
  userAttemptCount: number;
  questionCount: number;
  importStatus: "processing" | "review" | "failed" | null;
  importProgress: number | null;
  importWarningCount: number | null;
  updatedAt: string;
};

export async function GET(request: Request) {
  try {
    const { db, user } = await requireUser(request);
    const section = new URL(request.url).searchParams.get("section");
    const includeCourses = !section || section === "courses";
    const includeLearners = !section || section === "learners";
    const includeHistory = !section || section === "history";
    if (user.mustChangePassword) return Response.json({ user, readNotificationIds: [], ...(includeCourses ? { courses: [] } : {}), ...(includeLearners ? { learners: [] } : {}), ...(includeHistory ? { quizHistory: [] } : {}) });

    const now = new Date().toISOString();
    const bankEligibility = `NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = b.id)
      ${user.role === "admin" ? "" : `AND b.review_status = 'ready'
        AND NOT EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = b.id AND r.status = 'open')
        AND EXISTS (SELECT 1 FROM question_bank_options o WHERE o.bank_question_id = b.id AND o.is_correct = 1)
        AND EXISTS (SELECT 1 FROM course_questions cq JOIN course_quizzes q ON q.id = cq.quiz_id
          WHERE cq.bank_question_id = b.id AND q.status = 'published' AND q.kind != 'practice' AND q.is_archived = 0)`}`;
    const bankCount = `(SELECT COUNT(*) FROM question_bank_items b WHERE b.course_id = c.id AND ${bankEligibility}) AS bankQuestionCount`;
    const courseQuery = user.role === "admin"
      ? `SELECT c.id, c.code, c.title, c.description, c.color, c.status, EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id) AS isArchived, NULL AS accessExpiresAt, ${bankCount} FROM courses c ORDER BY c.position, c.id`
      : `SELECT c.id, c.code, c.title, c.description, c.color, c.status, 0 AS isArchived, e.expires_at AS accessExpiresAt, ${bankCount}
         FROM courses c JOIN enrollments e ON e.course_id = c.id
         WHERE e.user_id = ? AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id) AND (e.expires_at IS NULL OR e.expires_at > ?)
         ORDER BY c.position, c.id`;
    const courseBindings = user.role === "admin" ? [] : [user.id, now];
    const quizVisibility = user.role === "admin"
      ? "WHERE q.kind != 'practice' AND q.is_archived = 0"
      : `WHERE q.status = 'published' AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id) AND q.is_archived = 0
         AND (q.kind != 'practice' OR q.created_by = ?)
         AND EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
                     AND (e.expires_at IS NULL OR e.expires_at > ?))`;
    const quizBindings = user.role === "admin" ? [] : [user.id, user.id, now];
    const [courses, documents, chapters, quizzes, learners, history, enrollments, notificationReads, reportCount] = await Promise.all([
      includeCourses ? db.prepare(courseQuery).bind(...courseBindings).all<CourseRow>() : Promise.resolve({ results: [] as CourseRow[] }),
      includeCourses ? db.prepare(`
        SELECT d.id, d.course_id AS courseId, d.name, d.size, d.created_at AS createdAt,
               d.is_visible_to_learners AS isVisibleToLearners
        FROM documents d JOIN courses c ON c.id = d.course_id
        ${user.role === "admin" ? "" : `WHERE c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id) AND d.is_visible_to_learners = 1
          AND EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
                      AND (e.expires_at IS NULL OR e.expires_at > ?))`}
        ORDER BY d.created_at DESC
      `).bind(...(user.role === "admin" ? [] : [user.id, now])).all<DocumentRow>() : Promise.resolve({ results: [] as DocumentRow[] }),
      includeCourses ? db.prepare(`
        SELECT ch.id, ch.course_id AS courseId, ch.title, ch.position,
               COUNT(b.id) AS questionCount
        FROM chapters ch
        JOIN courses c ON c.id = ch.course_id
        LEFT JOIN question_bank_items b ON b.chapter_id = ch.id AND ${bankEligibility}
        ${user.role === "admin" ? "" : `WHERE c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id)
          AND EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
                      AND (e.expires_at IS NULL OR e.expires_at > ?))`}
        GROUP BY ch.id, ch.course_id, ch.title, ch.position
        ORDER BY ch.course_id, ch.position, ch.id
      `).bind(...(user.role === "admin" ? [] : [user.id, now])).all<ChapterRow>() : Promise.resolve({ results: [] as ChapterRow[] }),
      includeCourses ? db.prepare(`
        SELECT q.id, q.course_id AS courseId, q.title, q.status, q.kind,
               q.created_by AS createdBy, q.duration_minutes AS durationMinutes,
               creator.username AS creatorUsername, creator.role AS creatorRole,
               q.updated_at AS updatedAt, q.source_document_id AS sourceDocumentId,
               (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id) AS attemptCount,
               (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS userAttemptCount,
               (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id) AS questionCount,
               j.status AS importStatus, j.progress AS importProgress,
               (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id AND (cq.review_status = 'needs_review' OR (EXISTS (SELECT 1 FROM course_question_reports r WHERE r.question_id = cq.id AND r.status = 'open') OR EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = cq.bank_question_id AND r.status = 'open')))) AS importWarningCount
        FROM course_quizzes q JOIN courses c ON c.id = q.course_id
        LEFT JOIN users creator ON creator.id = q.created_by
        LEFT JOIN quiz_import_jobs j ON j.quiz_id = q.id
        ${quizVisibility}
        ORDER BY q.id DESC
      `).bind(user.id, ...quizBindings).all<QuizRow>() : Promise.resolve({ results: [] as QuizRow[] }),
      includeLearners && user.role === "admin"
        ? db.prepare(`
            SELECT id, username, display_name AS displayName,
                   must_change_password AS mustChangePassword, is_active AS isActive,
                   created_at AS createdAt
            FROM users WHERE role = 'learner' AND username IS NOT NULL
            ORDER BY created_at DESC
          `).all<{ id: string; username: string; displayName: string; mustChangePassword: number; isActive: number; createdAt: string }>()
        : Promise.resolve({ results: [] }),
      includeHistory ? db.prepare(`
        SELECT a.id, a.score, a.total, a.submitted_at AS submittedAt, q.title, q.course_id AS courseId
               ${user.role === "admin" ? ", u.display_name AS learnerName, u.username AS learnerUsername" : ""}
        FROM course_quiz_attempts a JOIN course_quizzes q ON q.id = a.quiz_id
        JOIN users u ON u.id = a.user_id
        WHERE ${user.role === "admin" ? "u.role = 'learner'" : "a.user_id = ?"}
        ORDER BY a.submitted_at DESC, a.id DESC LIMIT 12
      `).bind(...(user.role === "admin" ? [] : [user.id])).all<QuizHistory>() : Promise.resolve({ results: [] }),
      includeLearners && user.role === "admin"
        ? db.prepare(`
            SELECT user_id AS userId, course_id AS courseId, enrolled_at AS enrolledAt, expires_at AS expiresAt
            FROM enrollments ORDER BY enrolled_at DESC
          `).all<EnrollmentRow>()
        : Promise.resolve({ results: [] as EnrollmentRow[] }),
      db.prepare("SELECT notification_id AS notificationId FROM user_notification_reads WHERE user_id = ?")
        .bind(user.id).all<{ notificationId: string }>(),
      includeCourses && user.role === "admin" ? db.prepare(`SELECT COUNT(*) AS count,
        (SELECT 'admin-report-' || id || '-' || revision FROM course_question_reports WHERE status = 'open' ORDER BY updated_at DESC, id DESC LIMIT 1) AS notificationId
        FROM course_question_reports WHERE status = 'open'`).first<{ count: number; notificationId: string | null }>() : Promise.resolve({ count: 0, notificationId: null }),
    ]);

    const coursePayload = courses.results.map((course) => ({
      ...course,
      isArchived: Boolean(course.isArchived),
      documents: documents.results
        .filter((document) => document.courseId === course.id)
        .map((document) => ({ ...document, isVisibleToLearners: Boolean(document.isVisibleToLearners), createdAt: new Date(document.createdAt).toLocaleDateString("vi-VN") })),
      chapters: chapters.results
        .filter((chapter) => chapter.courseId === course.id)
        .map((chapter) => ({ ...chapter, questionCount: Number(chapter.questionCount) })),
      bankQuestionCount: Number(course.bankQuestionCount),
      quizzes: quizzes.results.filter((quiz) => quiz.courseId === course.id).map((quiz) => ({
        ...quiz,
        attemptCount: Number(quiz.attemptCount),
        userAttemptCount: Number(quiz.userAttemptCount),
        questionCount: Number(quiz.questionCount),
        importProgress: quiz.importProgress === null ? null : Number(quiz.importProgress),
        importWarningCount: quiz.importWarningCount === null ? null : Number(quiz.importWarningCount),
        questions: [],
      })),
    }));

    return Response.json({
      user,
      readNotificationIds: notificationReads.results.map((row) => row.notificationId),
      ...(includeCourses ? { courses: coursePayload } : {}),
      ...(includeCourses ? { questionReportCount: Number(reportCount?.count ?? 0), questionReportNotificationId: reportCount?.notificationId ?? null } : {}),
      ...(includeLearners ? { learners: learners.results.map((learner) => ({
        ...learner,
        mustChangePassword: Boolean(learner.mustChangePassword),
        isActive: Boolean(learner.isActive),
        courseAccess: enrollments.results.filter((enrollment) => enrollment.userId === learner.id),
      })) } : {}),
      ...(includeHistory ? { quizHistory: history.results } : {}),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tải dữ liệu StudyFlow." }, { status: 500 });
  }
}
