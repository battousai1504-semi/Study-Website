import { requireReadyUser } from "@/db/authz";
import { requireVisibleQuiz } from "@/db/access";
import type { D1DatabaseLike } from "@/db/runtime";
import { failure, privateJson as json, readBody } from "@/lib/admin-workflows";
import { isAttemptId } from "@/lib/attempt-id";
import { isPlayable } from "@/lib/playable";

type OptionRow = { questionId: number; prompt: string; explanation: string; reviewStatus: string; optionId: number; content: string; isCorrect: number };
type Graded = { questionId: number; selectedOptionIds: number[]; isCorrect: boolean; correctIndices: number[]; correctOptionIds: number[]; explanation: string };

async function loadQuestions(db: D1DatabaseLike, quizId: number) {
  const rows = await db.prepare(`SELECT q.id AS questionId, q.prompt, q.explanation, q.review_status AS reviewStatus, ao.id AS optionId, ao.content, ao.is_correct AS isCorrect
    FROM course_questions q JOIN course_answer_options ao ON ao.question_id = q.id WHERE q.quiz_id = ? ORDER BY q.position, q.id, ao.position, ao.id`)
    .bind(quizId).all<OptionRow>();
  const questions = new Map<number, { prompt: string; explanation: string; reviewStatus: string; options: { id: number; content: string; isCorrect: boolean }[] }>();
  for (const row of rows.results) {
    const question = questions.get(row.questionId) ?? { prompt: row.prompt, explanation: row.explanation, reviewStatus: row.reviewStatus, options: [] };
    question.options.push({ id: row.optionId, content: row.content, isCorrect: Boolean(row.isCorrect) });
    questions.set(row.questionId, question);
  }
  return questions;
}

/** By id for the player; by position for tabs opened before ids were sent. */
const correctOptions = (options: { id: number; isCorrect: boolean }[]) => ({
  correctOptionIds: options.filter((option) => option.isCorrect).map((option) => option.id),
  correctIndices: options.flatMap((option, index) => option.isCorrect ? [index] : []),
});

/** The stored result of an attempt that already arrived, e.g. when a slow network made the browser send it twice. */
async function storedResult(db: D1DatabaseLike, attemptId: string, userId: string, quizId: number) {
  const attempt = await db.prepare("SELECT user_id AS userId, quiz_id AS quizId, score, total FROM course_quiz_attempts WHERE id = ?")
    .bind(attemptId).first<{ userId: string; quizId: number; score: number; total: number }>();
  if (!attempt) return null;
  if (attempt.userId !== userId || attempt.quizId !== quizId) return json({ error: "Mã lượt làm bài không hợp lệ. Hãy tải lại trang rồi nộp lại." }, 409);
  const [responses, questions] = await Promise.all([
    db.prepare("SELECT question_id AS questionId, selected_options_json AS selected, is_correct AS isCorrect FROM course_quiz_responses WHERE attempt_id = ? ORDER BY id")
      .bind(attemptId).all<{ questionId: number; selected: string; isCorrect: number }>(),
    loadQuestions(db, quizId),
  ]);
  return json({ id: attemptId, score: attempt.score, total: attempt.total, repeated: true, responses: responses.results.map((response) => ({
    questionId: response.questionId, selectedOptionIds: JSON.parse(response.selected), isCorrect: Boolean(response.isCorrect),
    ...correctOptions(questions.get(response.questionId)?.options ?? []), explanation: questions.get(response.questionId)?.explanation ?? "",
  })) });
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request, 300_000);
    if (!Array.isArray(body.answers)) return json({ error: "Bài làm không hợp lệ." }, 400);
    const quiz = await requireVisibleQuiz(db, user.id, body.quizId);
    // The browser names the attempt when it starts, so sending it twice still counts once.
    const attemptId = isAttemptId(body.attemptId) ? body.attemptId : crypto.randomUUID();
    const repeated = await storedResult(db, attemptId, user.id, quiz.id);
    if (repeated) return repeated;

    const questions = await loadQuestions(db, quiz.id);
    // Grade what was on screen: a question added or finished meanwhile must not count as unanswered.
    const shown = Array.isArray(body.questionIds) ? new Set(body.questionIds.map(Number)) : null;
    const playable = [...questions].filter(([id, question]) => isPlayable(question) && (!shown || shown.has(id)));
    if (!playable.length) return json({ error: "Quiz không còn câu hỏi nào để chấm. Chủ khóa có thể vừa sửa quiz." }, 409);
    const answers = new Map(body.answers.map((answer) => [Number(answer?.questionId), answer]));
    const graded: Graded[] = [];
    for (const [questionId, { options, explanation }] of playable) {
      const answer = answers.get(questionId);
      // Tabs opened before ids were sent name options by position.
      const picked: unknown[] = Array.isArray(answer?.optionIds) ? answer.optionIds : Array.isArray(answer?.optionIndices) ? answer.optionIndices.map((index: number) => options[index]?.id) : [];
      const selected = options.filter((option) => picked.includes(option.id)).map((option) => option.id);
      if (selected.length !== new Set(picked).size) {
        return json({ error: "Một câu hỏi vừa được sửa nên lựa chọn của bạn không còn khớp. Tải lại trang để xem bản mới; các câu đã trả lời vẫn được giữ." }, 409);
      }
      const correct = correctOptions(options);
      graded.push({
        questionId, explanation, ...correct, selectedOptionIds: selected,
        // Several correct answers: all of them and nothing else.
        isCorrect: selected.length === correct.correctOptionIds.length && selected.every((id) => correct.correctOptionIds.includes(id)),
      });
    }
    const score = graded.filter((item) => item.isCorrect).length;
    try {
      await db.batch([
        db.prepare("INSERT INTO course_quiz_attempts (id, user_id, quiz_id, score, total, submitted_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(attemptId, user.id, quiz.id, score, graded.length, new Date().toISOString()),
        db.prepare(`INSERT INTO course_quiz_responses (attempt_id, question_id, selected_option_id, selected_options_json, is_correct)
          SELECT ?, json_extract(value, '$.q'), json_extract(value, '$.o[0]'), json_extract(value, '$.o'), json_extract(value, '$.c') FROM json_each(?)`)
          .bind(attemptId, JSON.stringify(graded.map((item) => ({ q: item.questionId, o: item.selectedOptionIds, c: item.isCorrect ? 1 : 0 })))),
        db.prepare("DELETE FROM course_quiz_drafts WHERE user_id = ? AND quiz_id = ?").bind(user.id, quiz.id),
      ]);
    } catch (error) {
      // Two copies can arrive together; the primary key lets one through, the other gets its result.
      const winner = await storedResult(db, attemptId, user.id, quiz.id);
      if (winner) return winner;
      throw error;
    }
    return json({ id: attemptId, score, total: graded.length, responses: graded });
  } catch (error) { return failure(error, "Chưa nộp được bài. Các câu đã trả lời vẫn được giữ, hãy thử lại."); }
}
