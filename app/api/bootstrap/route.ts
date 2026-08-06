import { requireUser } from "@/db/authz";

type CourseRow = {
  id: number;
  code: string;
  title: string;
  description: string;
  color: string;
  status: "draft" | "published";
  accessExpiresAt: string | null;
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
  importStatus: "processing" | "review" | "failed" | null;
  importProgress: number | null;
  importWarningCount: number | null;
};
type QuestionRow = {
  id: number;
  quizId: number;
  prompt: string;
  explanation: string;
  position: number;
  sourcePage: number | null;
  sourceNumber: number | null;
  chapterId: number | null;
  chapterTitle: string | null;
  bankQuestionId: number | null;
  confidence: number;
  reviewStatus: "ready" | "needs_review";
  warnings: string;
  optionId: number | null;
  option: string | null;
  optionPosition: number | null;
  isCorrect: number | null;
};

export async function GET(request: Request) {
  try {
    const { db, user } = await requireUser(request);
    if (user.mustChangePassword) return Response.json({ user, courses: [], learners: [], quizHistory: [] });

    const now = new Date().toISOString();
    const courseQuery = user.role === "admin"
      ? "SELECT id, code, title, description, color, status, NULL AS accessExpiresAt FROM courses ORDER BY position, id"
      : `SELECT c.id, c.code, c.title, c.description, c.color, c.status, e.expires_at AS accessExpiresAt
         FROM courses c JOIN enrollments e ON e.course_id = c.id
         WHERE e.user_id = ? AND c.status = 'published' AND (e.expires_at IS NULL OR e.expires_at > ?)
         ORDER BY c.position, c.id`;
    const courseBindings = user.role === "admin" ? [] : [user.id, now];
    const quizVisibility = user.role === "admin"
      ? "WHERE q.kind != 'practice' AND q.is_archived = 0"
      : `WHERE q.status = 'published' AND c.status = 'published' AND q.is_archived = 0
         AND (q.kind != 'practice' OR q.created_by = ?)
         AND EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
                     AND (e.expires_at IS NULL OR e.expires_at > ?))`;
    const quizBindings = user.role === "admin" ? [] : [user.id, user.id, now];
    const [courses, documents, chapters, quizzes, questions, learners, history, enrollments] = await Promise.all([
      db.prepare(courseQuery).bind(...courseBindings).all<CourseRow>(),
      db.prepare(`
        SELECT d.id, d.course_id AS courseId, d.name, d.size, d.created_at AS createdAt,
               d.is_visible_to_learners AS isVisibleToLearners
        FROM documents d JOIN courses c ON c.id = d.course_id
        ${user.role === "admin" ? "" : `WHERE c.status = 'published' AND d.is_visible_to_learners = 1
          AND EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
                      AND (e.expires_at IS NULL OR e.expires_at > ?))`}
        ORDER BY d.created_at DESC
      `).bind(...(user.role === "admin" ? [] : [user.id, now])).all<DocumentRow>(),
      db.prepare(`
        SELECT ch.id, ch.course_id AS courseId, ch.title, ch.position,
               COUNT(b.id) AS questionCount
        FROM chapters ch
        JOIN courses c ON c.id = ch.course_id
        LEFT JOIN question_bank_items b ON b.chapter_id = ch.id
          ${user.role === "admin" ? "" : `AND b.review_status = 'ready' AND EXISTS (
            SELECT 1 FROM course_questions cq
            JOIN course_quizzes q ON q.id = cq.quiz_id
            WHERE cq.bank_question_id = b.id AND q.status = 'published' AND q.kind != 'practice' AND q.is_archived = 0
          )`}
        ${user.role === "admin" ? "" : `WHERE c.status = 'published'
          AND EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
                      AND (e.expires_at IS NULL OR e.expires_at > ?))`}
        GROUP BY ch.id, ch.course_id, ch.title, ch.position
        ORDER BY ch.course_id, ch.position, ch.id
      `).bind(...(user.role === "admin" ? [] : [user.id, now])).all<ChapterRow>(),
      db.prepare(`
        SELECT q.id, q.course_id AS courseId, q.title, q.status, q.kind,
               q.created_by AS createdBy, q.duration_minutes AS durationMinutes,
               creator.username AS creatorUsername, creator.role AS creatorRole,
               q.source_document_id AS sourceDocumentId,
               (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id) AS attemptCount,
               j.status AS importStatus, j.progress AS importProgress,
               j.warning_count AS importWarningCount
        FROM course_quizzes q JOIN courses c ON c.id = q.course_id
        LEFT JOIN users creator ON creator.id = q.created_by
        LEFT JOIN quiz_import_jobs j ON j.quiz_id = q.id
        ${quizVisibility}
        ORDER BY q.id DESC
      `).bind(...quizBindings).all<QuizRow>(),
      db.prepare(`
        SELECT cq.id, cq.quiz_id AS quizId, cq.prompt, cq.explanation, cq.position,
               cq.source_page AS sourcePage, cq.source_number AS sourceNumber,
               cq.chapter_id AS chapterId, ch.title AS chapterTitle,
               cq.bank_question_id AS bankQuestionId,
               cq.confidence, cq.review_status AS reviewStatus, cq.warnings,
               ao.id AS optionId, ao.content AS option, ao.position AS optionPosition,
               ao.is_correct AS isCorrect
        FROM course_questions cq
        JOIN course_quizzes q ON q.id = cq.quiz_id
        JOIN courses c ON c.id = q.course_id
        LEFT JOIN chapters ch ON ch.id = cq.chapter_id
        LEFT JOIN course_answer_options ao ON ao.question_id = cq.id
        ${quizVisibility}
        ORDER BY cq.position, cq.id, ao.position
      `).bind(...quizBindings).all<QuestionRow>(),
      user.role === "admin"
        ? db.prepare(`
            SELECT id, username, display_name AS displayName,
                   must_change_password AS mustChangePassword, is_active AS isActive,
                   created_at AS createdAt
            FROM users WHERE role = 'learner' AND username IS NOT NULL
            ORDER BY created_at DESC
          `).all<{ id: string; username: string; displayName: string; mustChangePassword: number; isActive: number; createdAt: string }>()
        : Promise.resolve({ results: [] }),
      db.prepare(`
        SELECT a.id, a.score, a.total, a.submitted_at AS submittedAt, q.title, q.course_id AS courseId
        FROM course_quiz_attempts a JOIN course_quizzes q ON q.id = a.quiz_id
        WHERE a.user_id = ? ORDER BY a.submitted_at DESC LIMIT 12
      `).bind(user.id).all<{ id: string; score: number; total: number; submittedAt: string; title: string; courseId: number }>(),
      user.role === "admin"
        ? db.prepare(`
            SELECT user_id AS userId, course_id AS courseId, enrolled_at AS enrolledAt, expires_at AS expiresAt
            FROM enrollments ORDER BY enrolled_at DESC
          `).all<EnrollmentRow>()
        : Promise.resolve({ results: [] }),
    ]);

    const questionMap = new Map<number, {
      id: number;
      quizId: number;
      prompt: string;
      explanation: string;
      position: number;
      sourcePage: number | null;
      sourceNumber: number | null;
      chapterId: number | null;
      chapterTitle: string | null;
      bankQuestionId: number | null;
      confidence: number;
      reviewStatus: "ready" | "needs_review";
      warnings: string[];
      options: { id: number; content: string; position: number; isCorrect: boolean }[];
    }>();
    for (const row of questions.results) {
      const question = questionMap.get(row.id) ?? {
        id: row.id,
        quizId: row.quizId,
        prompt: row.prompt,
        explanation: row.explanation,
        position: row.position,
        sourcePage: row.sourcePage,
        sourceNumber: row.sourceNumber,
        chapterId: row.chapterId,
        chapterTitle: row.chapterTitle,
        bankQuestionId: row.bankQuestionId,
        confidence: row.confidence,
        reviewStatus: row.reviewStatus,
        warnings: (() => {
          try { return JSON.parse(row.warnings) as string[]; } catch { return []; }
        })(),
        options: [],
      };
      if (row.optionId !== null && row.option !== null && row.optionPosition !== null) {
        question.options.push({
          id: row.optionId,
          content: row.option,
          position: row.optionPosition,
          isCorrect: Boolean(row.isCorrect),
        });
      }
      questionMap.set(row.id, question);
    }

    const coursePayload = courses.results.map((course) => ({
      ...course,
      documents: documents.results
        .filter((document) => document.courseId === course.id)
        .map((document) => ({ ...document, isVisibleToLearners: Boolean(document.isVisibleToLearners), createdAt: new Date(document.createdAt).toLocaleDateString("vi-VN") })),
      chapters: chapters.results
        .filter((chapter) => chapter.courseId === course.id)
        .map((chapter) => ({ ...chapter, questionCount: Number(chapter.questionCount) })),
      bankQuestionCount: chapters.results
        .filter((chapter) => chapter.courseId === course.id)
        .reduce((total, chapter) => total + Number(chapter.questionCount), 0),
      quizzes: quizzes.results.filter((quiz) => quiz.courseId === course.id).map((quiz) => ({
        ...quiz,
        attemptCount: Number(quiz.attemptCount),
        importProgress: quiz.importProgress === null ? null : Number(quiz.importProgress),
        importWarningCount: quiz.importWarningCount === null ? null : Number(quiz.importWarningCount),
        questions: [...questionMap.values()]
          .filter((question) => question.quizId === quiz.id)
          .sort((left, right) => left.position - right.position || left.id - right.id)
          .map((question) => ({
            id: question.id,
            prompt: question.prompt,
            explanation: question.explanation,
            options: question.options.sort((a, b) => a.position - b.position).map((option) => option.content),
            chapterId: question.chapterId,
            chapterTitle: question.chapterTitle,
            ...(user.role === "admin" ? {
              answer: question.options.findIndex((option) => option.isCorrect),
              sourcePage: question.sourcePage,
              sourceNumber: question.sourceNumber,
              confidence: question.confidence,
              reviewStatus: question.reviewStatus,
              warnings: question.warnings,
              bankQuestionId: question.bankQuestionId,
            } : {}),
          })),
      })),
    }));

    return Response.json({
      user,
      courses: coursePayload,
      learners: learners.results.map((learner) => ({
        ...learner,
        mustChangePassword: Boolean(learner.mustChangePassword),
        isActive: Boolean(learner.isActive),
        courseAccess: enrollments.results.filter((enrollment) => enrollment.userId === learner.id),
      })),
      quizHistory: history.results,
    });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể tải dữ liệu StudyFlow." }, { status: 500 });
  }
}
