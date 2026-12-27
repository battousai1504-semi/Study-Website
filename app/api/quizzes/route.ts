import { requireReadyUser } from "@/db/authz";
import { hasOpenReport, isId, QUIZ_VISIBLE, quizVisibleArgs } from "@/db/access";
import { failure, privateJson as json } from "@/lib/admin-workflows";
import { isPlayable } from "@/lib/playable";

type QuizRow = {
  id: number; courseId: number; title: string; status: "draft" | "published"; kind: "full" | "manual" | "practice";
  sourceDocumentId: string | null; durationMinutes: number; attemptCount: number; userAttemptCount: number; isOwner: number; importWarningCount: number;
};
type QuestionRow = {
  id: number; prompt: string; explanation: string; sourcePage: number | null; sourceDocumentId: string | null; sourceNumber: number | null;
  chapterId: number | null; chapterTitle: string | null; bankQuestionId: number | null; confidence: number; reviewStatus: "ready" | "needs_review";
  warnings: string; optionId: number | null; option: string | null; isCorrect: number | null; openReportCount: number; myReportJson: string | null;
};

/**
 * No mode: take the quiz (no answers). mode=study: self-study with answers.
 * mode=edit: every question including unfinished ones, for the course owner.
 */
export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const params = new URL(request.url).searchParams;
    const quizId = Number(params.get("quizId")), mode = params.get("mode");
    if (mode !== null && mode !== "study" && mode !== "edit") return json({ error: "Chế độ quiz không hợp lệ." }, 400);
    if (!isId(quizId)) return json({ error: "Quiz không hợp lệ." }, 400);
    const edit = mode === "edit";
    const quiz = await db.prepare(`
      SELECT q.id, q.course_id AS courseId, q.title, q.status, q.kind, q.duration_minutes AS durationMinutes,
        q.source_document_id AS sourceDocumentId, c.created_by = ? AS isOwner,
        CASE WHEN c.created_by = ? THEN (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id != ?) ELSE 0 END AS attemptCount,
        (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS userAttemptCount,
        (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id AND (cq.review_status = 'needs_review' OR ${hasOpenReport("cq")})) AS importWarningCount
      FROM course_quizzes q JOIN courses c ON c.id = q.course_id WHERE q.id = ? AND ${QUIZ_VISIBLE}
    `).bind(user.id, user.id, user.id, user.id, quizId, ...quizVisibleArgs(user.id)).first<QuizRow>();
    if (!quiz || edit && (!quiz.isOwner || quiz.kind === "practice")) return json({ error: "Quiz không tồn tại hoặc không còn được chia sẻ với bạn." }, 404);

    const rows = await db.prepare(`
      SELECT cq.id, cq.prompt, cq.explanation, cq.source_document_id AS sourceDocumentId, cq.source_page AS sourcePage,
        cq.source_number AS sourceNumber, cq.chapter_id AS chapterId, ch.title AS chapterTitle, cq.bank_question_id AS bankQuestionId,
        cq.confidence, cq.review_status AS reviewStatus, cq.warnings, ao.id AS optionId, ao.content AS option, ao.is_correct AS isCorrect,
        ((SELECT COUNT(*) FROM course_question_reports r WHERE r.question_id = cq.id AND r.status = 'open')
          + (SELECT COUNT(*) FROM course_question_reports r WHERE r.bank_question_id = cq.bank_question_id AND r.status = 'open' AND r.question_id != cq.id)) AS openReportCount,
        CASE WHEN own.id IS NOT NULL THEN json_object('id', own.id, 'status', own.status, 'reason', own.reason,
          'details', own.details, 'resolutionNote', own.resolution_note) END AS myReportJson
      FROM course_questions cq
      LEFT JOIN chapters ch ON ch.id = cq.chapter_id
      LEFT JOIN course_answer_options ao ON ao.question_id = cq.id
      LEFT JOIN course_question_reports own ON own.question_id = cq.id AND own.user_id = ?
      WHERE cq.quiz_id = ? ORDER BY cq.position, cq.id, ao.position, ao.id
    `).bind(user.id, quizId).all<QuestionRow>();
    const grouped = new Map<number, QuestionRow & { options: { id: number; content: string; isCorrect: boolean }[] }>();
    for (const row of rows.results) {
      const question = grouped.get(row.id) ?? { ...row, options: [] };
      if (row.option !== null) question.options.push({ id: row.optionId!, content: row.option, isCorrect: Boolean(row.isCorrect) });
      grouped.set(row.id, question);
    }
    const all = [...grouped.values()];
    // One unfinished question must not block the others: leave it out and say how many were left out.
    const shown = edit ? all : all.filter(isPlayable);
    if (!edit && !shown.length) {
      return json({ error: quiz.isOwner ? "Quiz chưa có câu nào dùng được. Mở phần soạn quiz để hoàn thiện câu hỏi trước." : "Quiz này chưa có câu hỏi sẵn sàng. Hãy quay lại sau.", code: "QUIZ_NOT_READY" }, 409);
    }
    const others = !edit ? [] : (await db.prepare(`SELECT cq.id, COUNT(DISTINCT other.quiz_id) AS total FROM course_questions cq
      JOIN course_questions other ON other.bank_question_id = cq.bank_question_id AND other.quiz_id != cq.quiz_id
      JOIN course_quizzes oq ON oq.id = other.quiz_id AND oq.kind != 'practice' AND oq.is_archived = 0
      WHERE cq.quiz_id = ? GROUP BY cq.id`).bind(quizId).all<{ id: number; total: number }>()).results;
    const otherQuizzes = new Map(others.map((row) => [row.id, row.total]));
    const { isOwner, ...rest } = quiz;
    return json({ quiz: {
      ...rest, isOwner: Boolean(isOwner), questionCount: shown.length, skippedCount: all.length - shown.length,
      questions: shown.map((question) => {
        const answers = question.options.flatMap((option, index) => option.isCorrect ? [index] : []);
        return {
          id: question.id, prompt: question.prompt, explanation: edit || mode === "study" ? question.explanation : "", options: question.options.map((option) => option.content), optionIds: question.options.map((option) => option.id),
          chapterId: question.chapterId, chapterTitle: question.chapterTitle, isMultipleSelect: answers.length > 1, openReportCount: question.openReportCount,
          myReport: question.myReportJson ? JSON.parse(question.myReportJson) : null,
          ...(edit || mode === "study" ? { answers } : {}),
          ...(edit ? {
            sourcePage: question.sourcePage, sourceDocumentId: question.sourceDocumentId, sourceNumber: question.sourceNumber,
            confidence: question.confidence, bankQuestionId: question.bankQuestionId, otherQuizCount: otherQuizzes.get(question.id) ?? 0,
            reviewStatus: question.openReportCount ? "needs_review" : question.reviewStatus,
            warnings: parseWarnings(question.warnings),
          } : {}),
        };
      }),
    } });
  } catch (error) { return failure(error, "Không thể tải nội dung quiz."); }
}

/** Warnings stored by earlier versions were addressed to the "Admin". */
function parseWarnings(value: string): string[] {
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string").map((item) => item.replace("Admin cần", "hãy")) : []; } catch { return []; }
}
