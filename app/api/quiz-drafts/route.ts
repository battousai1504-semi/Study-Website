import { requireReadyUser } from "@/db/authz";
import { isId, requireVisibleQuiz } from "@/db/access";
import { failure, privateJson as json, readBody } from "@/lib/admin-workflows";
import { isAttemptId } from "@/lib/attempt-id";

type DraftRow = { answersJson: string; flaggedQuestionIdsJson: string; currentIndex: number; secondsLeft: number | null; attemptId: string | null; updatedAt: string };

function parse<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const quiz = await requireVisibleQuiz(db, user.id, Number(new URL(request.url).searchParams.get("quizId")));
    const draft = await db.prepare(`SELECT answers_json AS answersJson, flagged_question_ids_json AS flaggedQuestionIdsJson,
        current_index AS currentIndex, seconds_left AS secondsLeft, attempt_id AS attemptId, updated_at AS updatedAt
      FROM course_quiz_drafts WHERE user_id = ? AND quiz_id = ?`).bind(user.id, quiz.id).first<DraftRow>();
    return json({ draft: draft && {
      answers: parse<Record<number, number[]>>(draft.answersJson, {}), flaggedQuestionIds: parse<number[]>(draft.flaggedQuestionIdsJson, []),
      currentIndex: draft.currentIndex, secondsLeft: draft.secondsLeft, attemptId: draft.attemptId, updatedAt: draft.updatedAt,
    } });
  } catch (error) { return failure(error, "Không thể tải bài làm đang lưu."); }
}

/**
 * Called every few seconds while answering, so it checks only the shape of the
 * data and reads no questions. The player ignores ids that no longer exist and
 * grading validates every option again.
 */
export async function PUT(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request, 300_000);
    const quiz = await requireVisibleQuiz(db, user.id, body.quizId);
    const index = (value: unknown, max: number): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) < max;
    const answers = Object.fromEntries(Object.entries(body.answers && typeof body.answers === "object" ? body.answers : {})
      .filter(([id, options]) => isId(Number(id)) && Array.isArray(options) && options.length > 0 && options.length <= 8 && options.every((option) => index(option, Number.MAX_SAFE_INTEGER))).slice(0, 1500));
    const flagged = [...new Set((Array.isArray(body.flaggedQuestionIds) ? body.flaggedQuestionIds : []).filter(isId))].slice(0, 1500);
    const secondsLeft = typeof body.secondsLeft === "number" && Number.isFinite(body.secondsLeft) ? Math.max(0, Math.min(86_400, Math.floor(body.secondsLeft))) : null;
    const attemptId = isAttemptId(body.attemptId) ? body.attemptId : null, updatedAt = new Date().toISOString();
    // A save that arrives after its own attempt was submitted must not bring the finished quiz back as "đang làm".
    const saved = await db.prepare(`INSERT INTO course_quiz_drafts (user_id, quiz_id, answers_json, flagged_question_ids_json, current_index, seconds_left, attempt_id, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM course_quiz_attempts WHERE id = ?)
      ON CONFLICT(user_id, quiz_id) DO UPDATE SET answers_json = excluded.answers_json, flagged_question_ids_json = excluded.flagged_question_ids_json,
        current_index = excluded.current_index, seconds_left = excluded.seconds_left, attempt_id = excluded.attempt_id, updated_at = excluded.updated_at
      RETURNING updated_at AS updatedAt`)
      .bind(user.id, quiz.id, JSON.stringify(answers), JSON.stringify(flagged), index(body.currentIndex, 1500) ? body.currentIndex : 0, secondsLeft, attemptId, updatedAt, attemptId)
      .first<{ updatedAt: string }>();
    return json(saved ? { success: true, updatedAt } : { success: true, skipped: true });
  } catch (error) { return failure(error, "Chưa lưu được bài làm hiện tại."); }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request);
    if (!isId(body.quizId)) return json({ error: "Quiz không hợp lệ." }, 400);
    await db.prepare("DELETE FROM course_quiz_drafts WHERE user_id = ? AND quiz_id = ?").bind(user.id, body.quizId).run();
    return json({ success: true });
  } catch (error) { return failure(error, "Không thể xóa bài làm đang lưu."); }
}
