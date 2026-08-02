import { requireUser } from "@/db/authz";

export async function POST(request: Request) {
  try {
    const { db, user } = await requireUser(request);
    const body = await request.json() as { quizId?: number; answers?: { questionId: number; optionIndex: number }[] };
    if (!body.quizId || !Array.isArray(body.answers)) return Response.json({ error: "Invalid quiz submission" }, { status: 400 });
    const correct = await db.prepare("SELECT q.id AS questionId, ao.id AS optionId, ao.position AS optionIndex FROM questions q JOIN answer_options ao ON ao.question_id = q.id WHERE q.quiz_id = ? AND ao.is_correct = 1 ORDER BY q.position").bind(body.quizId).all<{ questionId: number; optionId: number; optionIndex: number }>();
    const attemptId = crypto.randomUUID();
    let score = 0;
    const responses: { questionId: number; selectedOptionId: number | null; isCorrect: boolean; correctIndex: number }[] = [];
    for (const expected of correct.results) {
      const answer = body.answers.find((item) => item.questionId === expected.questionId);
      const selected = answer ? await db.prepare("SELECT id FROM answer_options WHERE question_id = ? AND position = ?").bind(expected.questionId, answer.optionIndex).first<{ id: number }>() : null;
      const isCorrect = selected?.id === expected.optionId;
      if (isCorrect) score++;
      responses.push({ questionId: expected.questionId, selectedOptionId: selected?.id ?? null, isCorrect, correctIndex: expected.optionIndex });
    }
    await db.prepare("INSERT INTO quiz_attempts (id, user_id, quiz_id, score, total, submitted_at) VALUES (?, ?, ?, ?, ?, ?)").bind(attemptId, user.id, body.quizId, score, correct.results.length, new Date().toISOString()).run();
    for (const response of responses) await db.prepare("INSERT INTO quiz_responses (attempt_id, question_id, selected_option_id, is_correct) VALUES (?, ?, ?, ?)").bind(attemptId, response.questionId, response.selectedOptionId, response.isCorrect ? 1 : 0).run();
    return Response.json({ id: attemptId, score, total: correct.results.length, responses });
  } catch (error) { if (error instanceof Response) return error; console.error(error); return Response.json({ error: "Unable to submit quiz" }, { status: 500 }); }
}
