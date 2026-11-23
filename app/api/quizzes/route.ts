import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";

type QuizRow = {
  id: number;
  courseId: number;
  title: string;
  status: "draft" | "published";
  kind: "full" | "manual" | "practice";
  creatorUsername: string | null;
  creatorRole: "admin" | "learner" | null;
  durationMinutes: number;
  attemptCount: number;
  userAttemptCount: number;
  importStatus: "processing" | "review" | "failed" | null;
  importProgress: number | null;
  importWarningCount: number | null;
};

type QuestionRow = {
  id: number;
  prompt: string;
  explanation: string;
  position: number;
  sourcePage: number | null;
  sourceDocumentId: string | null;
  sourceNumber: number | null;
  chapterId: number | null;
  chapterTitle: string | null;
  bankQuestionId: number | null;
  confidence: number;
  reviewStatus: "ready" | "needs_review";
  warnings: string;
  option: string | null;
  optionPosition: number | null;
  isCorrect: number | null;
  openReportCount: number;
  myReportJson: string | null;
};

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const params = new URL(request.url).searchParams;
    const quizId = Number(params.get("quizId"));
    const mode = params.get("mode");
    if (mode !== null && mode !== "study") {
      return Response.json({ error: "Chế độ quiz không hợp lệ." }, { status: 400 });
    }
    const study = mode === "study";
    if (!Number.isInteger(quizId) || quizId <= 0) {
      return Response.json({ error: "Quiz không hợp lệ." }, { status: 400 });
    }

    const learnerVisibility = `
      AND q.status = 'published' AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id) AND q.is_archived = 0
      AND (q.kind != 'practice' OR q.created_by = ?)
      AND EXISTS (
        SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
        AND (e.expires_at IS NULL OR e.expires_at > ?)
      )
    `;
    const quiz = await db.prepare(`
      SELECT q.id, q.course_id AS courseId, q.title, q.status, q.kind,
             q.duration_minutes AS durationMinutes,
             creator.username AS creatorUsername, creator.role AS creatorRole,
             (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id) AS attemptCount,
             (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS userAttemptCount,
             j.status AS importStatus, j.progress AS importProgress,
             (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id AND (cq.review_status = 'needs_review' OR (EXISTS (SELECT 1 FROM course_question_reports r WHERE r.question_id = cq.id AND r.status = 'open') OR EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = cq.bank_question_id AND r.status = 'open')))) AS importWarningCount
      FROM course_quizzes q
      JOIN courses c ON c.id = q.course_id
      LEFT JOIN users creator ON creator.id = q.created_by
      LEFT JOIN quiz_import_jobs j ON j.quiz_id = q.id
      WHERE q.id = ? ${user.role === "admin" ? "AND q.kind != 'practice' AND q.is_archived = 0" : learnerVisibility}
    `).bind(
      user.id,
      quizId,
      ...(user.role === "admin" ? [] : [user.id, user.id, new Date().toISOString()]),
    ).first<QuizRow>();
    if (!quiz) return Response.json({ error: "Quiz không tồn tại hoặc bạn không có quyền truy cập." }, { status: 404 });

    const rows = await db.prepare(`
      SELECT cq.id, cq.prompt, cq.explanation, cq.position,
             cq.source_document_id AS sourceDocumentId,
             cq.source_page AS sourcePage, cq.source_number AS sourceNumber,
             cq.chapter_id AS chapterId, ch.title AS chapterTitle,
             cq.bank_question_id AS bankQuestionId, cq.confidence,
             cq.review_status AS reviewStatus, cq.warnings,
             ao.content AS option, ao.position AS optionPosition, ao.is_correct AS isCorrect,
             ((SELECT COUNT(*) FROM course_question_reports r WHERE r.question_id = cq.id AND r.status = 'open') + (SELECT COUNT(*) FROM course_question_reports r WHERE r.bank_question_id = cq.bank_question_id AND r.status = 'open' AND r.question_id != cq.id)) AS openReportCount,
             CASE WHEN own.id IS NOT NULL THEN json_object('id', own.id, 'status', own.status, 'reason', own.reason,
               'details', own.details, 'resolutionNote', own.resolution_note) END AS myReportJson
      FROM course_questions cq
      LEFT JOIN chapters ch ON ch.id = cq.chapter_id
      LEFT JOIN course_answer_options ao ON ao.question_id = cq.id
      LEFT JOIN course_question_reports own ON own.question_id = cq.id AND own.user_id = ?
      WHERE cq.quiz_id = ?
      ORDER BY cq.position, cq.id, ao.position, ao.id
    `).bind(user.id, quizId).all<QuestionRow>();

    const questions = new Map<number, {
      id: number;
      prompt: string;
      explanation: string;
      position: number;
      sourcePage: number | null;
      sourceDocumentId: string | null;
      sourceNumber: number | null;
      chapterId: number | null;
      chapterTitle: string | null;
      bankQuestionId: number | null;
      confidence: number;
      reviewStatus: "ready" | "needs_review";
      warnings: string[];
      openReportCount: number;
      myReportJson: string | null;
      options: { content: string; position: number; isCorrect: boolean }[];
    }>();
    for (const row of rows.results) {
      const question = questions.get(row.id) ?? {
        id: row.id,
        prompt: row.prompt,
        explanation: row.explanation,
        position: row.position,
        sourcePage: row.sourcePage,
        sourceDocumentId: row.sourceDocumentId,
        sourceNumber: row.sourceNumber,
        chapterId: row.chapterId,
        chapterTitle: row.chapterTitle,
        bankQuestionId: row.bankQuestionId,
        confidence: row.confidence,
        reviewStatus: row.reviewStatus,
        warnings: (() => { try { return JSON.parse(row.warnings) as string[]; } catch { return []; } })(),
        openReportCount: Number(row.openReportCount),
        myReportJson: row.myReportJson,
        options: [],
      };
      if (row.option !== null && row.optionPosition !== null) {
        question.options.push({ content: row.option, position: row.optionPosition, isCorrect: Boolean(row.isCorrect) });
      }
      questions.set(row.id, question);
    }

    const payloadQuestions = [...questions.values()]
      .sort((left, right) => left.position - right.position || left.id - right.id)
      .map((question) => {
        const options = question.options.sort((left, right) => left.position - right.position);
        const correctIndices = options.map((opt, index) => opt.isCorrect ? index : -1).filter(i => i !== -1);
        return {
          id: question.id,
          prompt: question.prompt,
          explanation: question.explanation,
          options: options.map((option) => option.content),
          chapterId: question.chapterId,
          chapterTitle: question.chapterTitle,
          isMultipleSelect: correctIndices.length > 1,
          openReportCount: question.openReportCount,
          ...(user.role === "learner" ? { myReport: question.myReportJson ? JSON.parse(question.myReportJson) : null } : {}),
          ...(study ? { answers: correctIndices } : {}),
          ...(user.role === "admin" ? {
            answers: correctIndices,
            sourcePage: question.sourcePage,
            sourceDocumentId: question.sourceDocumentId,
            sourceNumber: question.sourceNumber,
            confidence: question.confidence,
            reviewStatus: question.openReportCount ? "needs_review" : question.reviewStatus,
            warnings: [...question.warnings, ...(question.openReportCount ? ["Learner đã báo câu này có vấn đề. Xem và xử lý báo cáo trước khi duyệt."] : [])],
            bankQuestionId: question.bankQuestionId,
          } : {}),
        };
      });

    if (study && (!payloadQuestions.length || [...questions.values()].some((question) =>
      question.reviewStatus !== "ready" || !question.prompt.trim() || question.options.length < 2 ||
      question.options.some((option) => !option.content.trim()) || !question.options.some((option) => option.isCorrect)
    ))) {
      return Response.json({ error: "Quiz chưa sẵn sàng để ôn tập. Admin cần kiểm tra nội dung và đáp án các câu hỏi." }, {
        status: 409, headers: { "cache-control": "private, no-store" },
      });
    }

    return Response.json({
      quiz: {
        ...quiz,
        attemptCount: Number(quiz.attemptCount),
        userAttemptCount: Number(quiz.userAttemptCount),
        questionCount: payloadQuestions.length,
        importProgress: quiz.importProgress === null ? null : Number(quiz.importProgress),
        importWarningCount: quiz.importWarningCount === null ? null : Number(quiz.importWarningCount),
        questions: payloadQuestions,
      },
    }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tải nội dung quiz." }, { status: 500 });
  }
}
