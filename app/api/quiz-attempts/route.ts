import { requireReadyUser } from "@/db/authz";

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await request.json() as {
      quizId?: number;
      answers?: { questionId: number; optionIndex: number }[];
    };
    if (!body.quizId || !Array.isArray(body.answers)) {
      return Response.json({ error: "Bài làm không hợp lệ." }, { status: 400 });
    }
    const quiz = await db.prepare(`
      SELECT q.id, q.status, q.kind, q.created_by AS createdBy, q.is_archived AS isArchived, c.status AS courseStatus,
             EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id
                     AND (e.expires_at IS NULL OR e.expires_at > ?)) AS hasAccess
      FROM course_quizzes q JOIN courses c ON c.id = q.course_id WHERE q.id = ?
    `).bind(user.id, new Date().toISOString(), body.quizId).first<{ id: number; status: string; kind: string; createdBy: string | null; isArchived: number; courseStatus: string; hasAccess: number }>();
    const learnerCannotAccess = user.role === "learner" && (
      quiz?.status !== "published"
      || quiz?.courseStatus !== "published"
      || Boolean(quiz?.isArchived)
      || !quiz?.hasAccess
      || (quiz?.kind === "practice" && quiz.createdBy !== user.id)
    );
    if (!quiz || learnerCannotAccess) {
      return Response.json({ error: "Quiz không tồn tại hoặc chưa được xuất bản." }, { status: 404 });
    }
    const correct = await db.prepare(`
      SELECT q.id AS questionId, ao.id AS optionId, ao.position AS optionIndex
      FROM course_questions q JOIN course_answer_options ao ON ao.question_id = q.id
      WHERE q.quiz_id = ? AND ao.is_correct = 1 ORDER BY q.position, q.id
    `).bind(body.quizId).all<{ questionId: number; optionId: number; optionIndex: number }>();
    if (!correct.results.length) return Response.json({ error: "Quiz chưa có câu hỏi." }, { status: 400 });

    const attemptId = crypto.randomUUID();
    let score = 0;
    const responses: { questionId: number; selectedOptionId: number | null; isCorrect: boolean; correctIndex: number }[] = [];
    for (const expected of correct.results) {
      const answer = body.answers.find((item) => item.questionId === expected.questionId);
      const selected = Number.isInteger(answer?.optionIndex)
        ? await db.prepare("SELECT id FROM course_answer_options WHERE question_id = ? AND position = ?")
          .bind(expected.questionId, answer!.optionIndex).first<{ id: number }>()
        : null;
      const isCorrect = selected?.id === expected.optionId;
      if (isCorrect) score++;
      responses.push({
        questionId: expected.questionId,
        selectedOptionId: selected?.id ?? null,
        isCorrect,
        correctIndex: expected.optionIndex,
      });
    }
    await db.prepare(`
      INSERT INTO course_quiz_attempts (id, user_id, quiz_id, score, total, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(attemptId, user.id, body.quizId, score, correct.results.length, new Date().toISOString()).run();
    for (const response of responses) {
      await db.prepare(`
        INSERT INTO course_quiz_responses (attempt_id, question_id, selected_option_id, is_correct)
        VALUES (?, ?, ?, ?)
      `).bind(attemptId, response.questionId, response.selectedOptionId, response.isCorrect ? 1 : 0).run();
    }
    return Response.json({ id: attemptId, score, total: correct.results.length, responses });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể nộp bài quiz." }, { status: 500 });
  }
}
