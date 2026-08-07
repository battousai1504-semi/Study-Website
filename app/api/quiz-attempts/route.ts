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
    const options = await db.prepare(`
      SELECT q.id AS questionId, ao.id AS optionId, ao.position AS optionIndex,
             ao.is_correct AS isCorrect
      FROM course_questions q JOIN course_answer_options ao ON ao.question_id = q.id
      WHERE q.quiz_id = ? ORDER BY q.position, q.id, ao.position
    `).bind(body.quizId).all<{ questionId: number; optionId: number; optionIndex: number; isCorrect: number }>();
    if (!options.results.length) return Response.json({ error: "Quiz chưa có câu hỏi." }, { status: 400 });

    const attemptId = crypto.randomUUID();
    let score = 0;
    const responses: { questionId: number; selectedOptionId: number | null; isCorrect: boolean; correctIndex: number }[] = [];
    const answers = new Map(body.answers.map((answer) => [Number(answer.questionId), Number(answer.optionIndex)]));
    const questionIds = [...new Set(options.results.map((option) => option.questionId))];
    for (const questionId of questionIds) {
      const questionOptions = options.results.filter((option) => option.questionId === questionId);
      const expected = questionOptions.find((option) => Boolean(option.isCorrect));
      if (!expected) return Response.json({ error: "Quiz có câu hỏi chưa được thiết lập đáp án đúng." }, { status: 400 });
      const selectedIndex = answers.get(questionId);
      const selected = Number.isInteger(selectedIndex)
        ? questionOptions.find((option) => option.optionIndex === selectedIndex) ?? null
        : null;
      const isCorrect = selected?.optionId === expected.optionId;
      if (isCorrect) score++;
      responses.push({
        questionId,
        selectedOptionId: selected?.optionId ?? null,
        isCorrect,
        correctIndex: expected.optionIndex,
      });
    }
    await db.batch([
      db.prepare(`
        INSERT INTO course_quiz_attempts (id, user_id, quiz_id, score, total, submitted_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(attemptId, user.id, body.quizId, score, questionIds.length, new Date().toISOString()),
      ...responses.map((response) => db.prepare(`
        INSERT INTO course_quiz_responses (attempt_id, question_id, selected_option_id, is_correct)
        VALUES (?, ?, ?, ?)
      `).bind(attemptId, response.questionId, response.selectedOptionId, response.isCorrect ? 1 : 0)),
    ]);
    try {
      await db.prepare("DELETE FROM course_quiz_drafts WHERE user_id = ? AND quiz_id = ?")
        .bind(user.id, body.quizId).run();
    } catch (draftCleanupError) {
      console.error("Unable to clear submitted quiz draft", draftCleanupError);
    }
    return Response.json({ id: attemptId, score, total: questionIds.length, responses });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể nộp bài quiz." }, { status: 500 });
  }
}
