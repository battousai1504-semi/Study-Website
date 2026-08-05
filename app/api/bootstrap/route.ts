import { requireUser } from "@/db/authz";

type CourseRow = {
  id: number;
  code: string;
  title: string;
  description: string;
  color: string;
  status: "draft" | "published";
};
type DocumentRow = { id: string; courseId: number; name: string; size: number; createdAt: string };
type QuizRow = {
  id: number;
  courseId: number;
  title: string;
  status: "draft" | "published";
  sourceDocumentId: string | null;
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

    const courseQuery = user.role === "admin"
      ? "SELECT id, code, title, description, color, status FROM courses ORDER BY position, id"
      : "SELECT id, code, title, description, color, status FROM courses WHERE status = 'published' ORDER BY position, id";
    const quizVisibility = user.role === "admin" ? "" : "WHERE q.status = 'published' AND c.status = 'published'";
    const [courses, documents, quizzes, questions, learners, history] = await Promise.all([
      db.prepare(courseQuery).all<CourseRow>(),
      db.prepare(`
        SELECT d.id, d.course_id AS courseId, d.name, d.size, d.created_at AS createdAt
        FROM documents d JOIN courses c ON c.id = d.course_id
        ${user.role === "admin" ? "" : "WHERE c.status = 'published'"}
        ORDER BY d.created_at DESC
      `).all<DocumentRow>(),
      db.prepare(`
        SELECT q.id, q.course_id AS courseId, q.title, q.status,
               q.source_document_id AS sourceDocumentId,
               (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id) AS attemptCount,
               j.status AS importStatus, j.progress AS importProgress,
               j.warning_count AS importWarningCount
        FROM course_quizzes q JOIN courses c ON c.id = q.course_id
        LEFT JOIN quiz_import_jobs j ON j.quiz_id = q.id
        ${quizVisibility}
        ORDER BY q.id DESC
      `).all<QuizRow>(),
      db.prepare(`
        SELECT cq.id, cq.quiz_id AS quizId, cq.prompt, cq.explanation, cq.position,
               cq.source_page AS sourcePage, cq.source_number AS sourceNumber,
               cq.confidence, cq.review_status AS reviewStatus, cq.warnings,
               ao.id AS optionId, ao.content AS option, ao.position AS optionPosition,
               ao.is_correct AS isCorrect
        FROM course_questions cq
        JOIN course_quizzes q ON q.id = cq.quiz_id
        JOIN courses c ON c.id = q.course_id
        LEFT JOIN course_answer_options ao ON ao.question_id = cq.id
        ${quizVisibility}
        ORDER BY cq.position, cq.id, ao.position
      `).all<QuestionRow>(),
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
    ]);

    const questionMap = new Map<number, {
      id: number;
      quizId: number;
      prompt: string;
      explanation: string;
      position: number;
      sourcePage: number | null;
      sourceNumber: number | null;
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
        .map((document) => ({ ...document, createdAt: new Date(document.createdAt).toLocaleDateString("vi-VN") })),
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
            ...(user.role === "admin" ? {
              answer: question.options.findIndex((option) => option.isCorrect),
              sourcePage: question.sourcePage,
              sourceNumber: question.sourceNumber,
              confidence: question.confidence,
              reviewStatus: question.reviewStatus,
              warnings: question.warnings,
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
      })),
      quizHistory: history.results,
    });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể tải dữ liệu StudyFlow." }, { status: 500 });
  }
}
