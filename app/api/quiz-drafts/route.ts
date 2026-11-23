import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";
import type { D1DatabaseLike } from "@/db/runtime";

type DraftRow = {
  answersJson: string;
  flaggedQuestionIdsJson: string;
  currentIndex: number;
  secondsLeft: number | null;
  updatedAt: string;
};

async function requireAccessibleQuiz(db: D1DatabaseLike, userId: string, quizId: number) {
  const quiz = await db.prepare(`
    SELECT q.id
    FROM course_quizzes q
    JOIN courses c ON c.id = q.course_id
    JOIN enrollments e ON e.course_id = c.id AND e.user_id = ?
    WHERE q.id = ? AND q.status = 'published' AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id) AND q.is_archived = 0
      AND (q.kind != 'practice' OR q.created_by = ?)
      AND (e.expires_at IS NULL OR e.expires_at > ?)
  `).bind(userId, quizId, userId, new Date().toISOString()).first<{ id: number }>();
  if (!quiz) throw new Response(JSON.stringify({ error: "Quiz không tồn tại hoặc bạn không còn quyền truy cập." }), {
    status: 404,
    headers: { "content-type": "application/json" },
  });
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    if (user.role !== "learner") return Response.json({ draft: null });
    const quizId = Number(new URL(request.url).searchParams.get("quizId"));
    if (!Number.isInteger(quizId) || quizId <= 0) {
      return Response.json({ error: "Quiz không hợp lệ." }, { status: 400 });
    }
    await requireAccessibleQuiz(db, user.id, quizId);
    const draft = await db.prepare(`
      SELECT answers_json AS answersJson, flagged_question_ids_json AS flaggedQuestionIdsJson,
             current_index AS currentIndex, seconds_left AS secondsLeft, updated_at AS updatedAt
      FROM course_quiz_drafts WHERE user_id = ? AND quiz_id = ?
    `).bind(user.id, quizId).first<DraftRow>();
    return Response.json({
      draft: draft ? {
        answers: parseJson<Record<number, number[]>>(draft.answersJson, {}),
        flaggedQuestionIds: parseJson<number[]>(draft.flaggedQuestionIdsJson, []),
        currentIndex: Number(draft.currentIndex),
        secondsLeft: draft.secondsLeft === null ? null : Number(draft.secondsLeft),
        updatedAt: draft.updatedAt,
      } : null,
    });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tải bài làm đang lưu." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    if (user.role !== "learner") {
      return Response.json({ error: "Chỉ learner mới có bài làm đang lưu." }, { status: 403 });
    }
    const body = await request.json() as {
      quizId?: number;
      answers?: Record<string, number[]>;
      flaggedQuestionIds?: number[];
      currentIndex?: number;
      secondsLeft?: number | null;
      clientUpdatedAt?: string;
    };
    const quizId = Number(body.quizId);
    if (!Number.isInteger(quizId) || quizId <= 0) {
      return Response.json({ error: "Quiz không hợp lệ." }, { status: 400 });
    }
    await requireAccessibleQuiz(db, user.id, quizId);
    const clientUpdatedAt = typeof body.clientUpdatedAt === "string" && !Number.isNaN(Date.parse(body.clientUpdatedAt))
      ? new Date(body.clientUpdatedAt).toISOString()
      : new Date().toISOString();
    const submittedAfterSaveStarted = await db.prepare(`
      SELECT id FROM course_quiz_attempts
      WHERE user_id = ? AND quiz_id = ? AND submitted_at >= ? LIMIT 1
    `).bind(user.id, quizId, clientUpdatedAt).first<{ id: string }>();
    if (submittedAfterSaveStarted) return Response.json({ success: true, skipped: true });
    const questions = await db.prepare(`
      SELECT cq.id, COUNT(ao.id) AS optionCount
      FROM course_questions cq LEFT JOIN course_answer_options ao ON ao.question_id = cq.id
      WHERE cq.quiz_id = ? GROUP BY cq.id
    `).bind(quizId).all<{ id: number; optionCount: number }>();
    const optionCounts = new Map(questions.results.map((question) => [question.id, Number(question.optionCount)]));
    const answers = Object.fromEntries(Object.entries(body.answers ?? {}).flatMap(([rawQuestionId, rawOptionIndices]) => {
      const questionId = Number(rawQuestionId);
      const optionIndices = Array.isArray(rawOptionIndices) ? rawOptionIndices.map(Number) : [];
      const optionCount = optionCounts.get(questionId) ?? 0;
      const validIndices = optionIndices.filter(idx => Number.isInteger(idx) && idx >= 0 && idx < optionCount);
      return Number.isInteger(questionId) && validIndices.length > 0
        ? [[questionId, validIndices]]
        : [];
    }));
    const flaggedQuestionIds = [...new Set((body.flaggedQuestionIds ?? []).map(Number)
      .filter((questionId) => optionCounts.has(questionId)))].slice(0, 200);
    const currentIndex = Math.max(0, Math.min(questions.results.length - 1, Math.floor(Number(body.currentIndex) || 0)));
    const secondsLeft = body.secondsLeft === null || body.secondsLeft === undefined
      ? null
      : Math.max(0, Math.min(24 * 60 * 60, Math.floor(Number(body.secondsLeft) || 0)));
    const updatedAt = new Date().toISOString();
    await db.prepare(`
      INSERT INTO course_quiz_drafts (
        user_id, quiz_id, answers_json, flagged_question_ids_json, current_index, seconds_left, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, quiz_id) DO UPDATE SET
        answers_json = excluded.answers_json,
        flagged_question_ids_json = excluded.flagged_question_ids_json,
        current_index = excluded.current_index,
        seconds_left = excluded.seconds_left,
        updated_at = excluded.updated_at
    `).bind(
      user.id,
      quizId,
      JSON.stringify(answers),
      JSON.stringify(flaggedQuestionIds),
      currentIndex,
      secondsLeft,
      updatedAt,
    ).run();
    return Response.json({ success: true, updatedAt });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể lưu bài làm hiện tại." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await request.json() as { quizId?: number };
    const quizId = Number(body.quizId);
    if (!Number.isInteger(quizId) || quizId <= 0) {
      return Response.json({ error: "Quiz không hợp lệ." }, { status: 400 });
    }
    await db.prepare("DELETE FROM course_quiz_drafts WHERE user_id = ? AND quiz_id = ?")
      .bind(user.id, quizId).run();
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể xóa bài làm đang lưu." }, { status: 500 });
  }
}
