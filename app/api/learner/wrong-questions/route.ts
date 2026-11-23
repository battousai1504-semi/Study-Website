import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";

type WrongQuestionRow = {
  questionId: number;
  prompt: string;
  explanation: string;
  bankQuestionId: number | null;
  chapterId: number | null;
  sourceDocumentId: string | null;
  sourcePage: number | null;
  sourceNumber: number | null;
};

const QUESTION_BATCH_SIZE = 40;

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    if (user.role !== "learner") {
      return Response.json({ error: "Chỉ learner mới có thể luyện lại câu sai." }, { status: 403 });
    }
    const body = await request.json() as { courseId?: number; questionCount?: number };
    const courseId = Number(body.courseId);
    const questionCount = Math.max(1, Math.min(80, Math.floor(Number(body.questionCount) || 40)));
    const course = await db.prepare(`
      SELECT c.id, c.title FROM courses c JOIN enrollments e ON e.course_id = c.id
      WHERE c.id = ? AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id) AND e.user_id = ?
        AND (e.expires_at IS NULL OR e.expires_at > ?)
    `).bind(courseId, user.id, new Date().toISOString()).first<{ id: number; title: string }>();
    if (!course) return Response.json({ error: "Bạn không còn quyền học khóa này." }, { status: 403 });

    const wrongQuestions = await db.prepare(`
      WITH ranked AS (
        SELECT cq.id AS questionId, cq.prompt, cq.explanation,
               cq.bank_question_id AS bankQuestionId, cq.chapter_id AS chapterId,
               cq.source_document_id AS sourceDocumentId, cq.source_page AS sourcePage,
               cq.source_number AS sourceNumber, r.is_correct AS isCorrect,
               ROW_NUMBER() OVER (
                 PARTITION BY COALESCE(cq.bank_question_id, -cq.id)
                 ORDER BY a.submitted_at DESC, r.id DESC
               ) AS recencyRank
        FROM course_quiz_responses r
        JOIN course_quiz_attempts a ON a.id = r.attempt_id
        JOIN course_questions cq ON cq.id = r.question_id
        JOIN course_quizzes q ON q.id = a.quiz_id
        WHERE a.user_id = ? AND q.course_id = ?
      )
      SELECT questionId, prompt, explanation, bankQuestionId, chapterId,
             sourceDocumentId, sourcePage, sourceNumber
      FROM ranked WHERE recencyRank = 1 AND isCorrect = 0 AND NOT EXISTS (SELECT 1 FROM course_question_reports reported WHERE reported.question_id = ranked.questionId AND reported.status = 'open') AND NOT EXISTS (SELECT 1 FROM course_question_reports reported WHERE reported.bank_question_id = ranked.bankQuestionId AND reported.status = 'open')
      ORDER BY RANDOM() LIMIT ?
    `).bind(user.id, courseId, questionCount).all<WrongQuestionRow>();
    if (!wrongQuestions.results.length) {
      return Response.json({ error: "Bạn chưa có câu sai cần ôn lại trong khóa học này." }, { status: 422 });
    }

    const sourceQuestionIds = wrongQuestions.results.map((question) => question.questionId);
    const optionRows = await db.prepare(`
      SELECT question_id AS questionId, content, is_correct AS isCorrect, position
      FROM course_answer_options WHERE question_id IN (${sourceQuestionIds.map(() => "?").join(",")})
      ORDER BY question_id, position
    `).bind(...sourceQuestionIds).all<{ questionId: number; content: string; isCorrect: number; position: number }>();
    const now = new Date().toISOString();
    const title = `Ôn câu sai ${course.title} · ${wrongQuestions.results.length} câu`;
    const quiz = await db.prepare(`
      INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, created_at, updated_at)
      VALUES (?, ?, 'published', 'practice', ?, 0, ?, ?) RETURNING id
    `).bind(courseId, title, user.id, now, now).first<{ id: number }>();
    if (!quiz) throw new Error("Wrong-answer quiz could not be created.");

    try {
      const createdQuestionIds: number[] = [];
      for (let offset = 0; offset < wrongQuestions.results.length; offset += QUESTION_BATCH_SIZE) {
        const questionBatch = wrongQuestions.results.slice(offset, offset + QUESTION_BATCH_SIZE);
        const insertResults = await db.batch(questionBatch.map((question, batchPosition) => db.prepare(`
          INSERT INTO course_questions (
            quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
            source_document_id, source_page, source_number, confidence, review_status, warnings
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 100, 'ready', '[]') RETURNING id
        `).bind(
          quiz.id, question.prompt, question.explanation, offset + batchPosition,
          question.bankQuestionId, question.chapterId, question.sourceDocumentId,
          question.sourcePage, question.sourceNumber,
        )));
        createdQuestionIds.push(...insertResults.map((result) => Number((result as { results?: { id: number }[] }).results?.[0]?.id)));
      }
      if (createdQuestionIds.length !== wrongQuestions.results.length || createdQuestionIds.some((id) => !id)) {
        throw new Error("Created question ids are incomplete.");
      }
      const optionStatements = wrongQuestions.results.flatMap((question, questionIndex) => optionRows.results
        .filter((option) => option.questionId === question.questionId)
        .map((option) => db.prepare(`
          INSERT INTO course_answer_options (question_id, content, is_correct, position)
          VALUES (?, ?, ?, ?)
        `).bind(createdQuestionIds[questionIndex], option.content, option.isCorrect, option.position)));
      for (let offset = 0; offset < optionStatements.length; offset += 80) {
        await db.batch(optionStatements.slice(offset, offset + 80));
      }
    } catch (error) {
      await db.prepare("DELETE FROM course_quizzes WHERE id = ? AND kind = 'practice' AND created_by = ?")
        .bind(quiz.id, user.id).run();
      throw error;
    }
    return Response.json({ quizId: quiz.id, questionCount: wrongQuestions.results.length });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tạo quiz ôn câu sai." }, { status: 500 });
  }
}
