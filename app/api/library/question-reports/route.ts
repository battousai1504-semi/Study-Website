import { requireReadyUser } from "@/db/authz";
import { databaseQuotaResponse } from "@/lib/database-errors";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const params = new URL(request.url).searchParams;
    const status = params.get("status") ?? "open";
    const quizId = params.has("quizId") ? Number(params.get("quizId")) : null;
    const cursor = params.get("cursor");
    let after: string[] | null = null;
    try { after = cursor ? JSON.parse(cursor) : null; } catch { return json({ error: "Phân trang không hợp lệ." }, 400); }
    if (!["open", "resolved"].includes(status) || quizId !== null && (!Number.isSafeInteger(quizId) || quizId < 1)
      || cursor && (!Array.isArray(after) || after.length !== 2 || after.some((part) => typeof part !== "string" || part.length > 100))) return json({ error: "Bộ lọc không hợp lệ." }, 400);
    const rows = await db.prepare(`SELECT r.id, r.question_id AS questionId, r.reason, r.details, r.status,
        r.resolution_note AS resolutionNote, r.snapshot_json AS snapshotJson,
        r.updated_at AS updatedAt, r.revision, u.display_name AS learnerName, u.username AS learnerUsername,
        q.title AS quizTitle, c.title AS courseTitle, c.id AS courseId,
        CASE WHEN q.kind != 'practice' AND q.is_archived = 0 THEN q.id ELSE (SELECT target.quiz_id FROM course_questions target JOIN course_quizzes tq ON tq.id = target.quiz_id
          WHERE target.bank_question_id = r.bank_question_id AND tq.kind != 'practice' AND tq.is_archived = 0
          ORDER BY (tq.status = 'published') DESC, tq.id DESC LIMIT 1) END AS editQuizId,
        CASE WHEN q.kind != 'practice' AND q.is_archived = 0 THEN r.question_id ELSE COALESCE((SELECT target.id FROM course_questions target JOIN course_quizzes tq ON tq.id = target.quiz_id
          WHERE target.bank_question_id = r.bank_question_id AND tq.kind != 'practice' AND tq.is_archived = 0
          ORDER BY (tq.status = 'published') DESC, tq.id DESC LIMIT 1), r.question_id) END AS editQuestionId
      FROM course_question_reports r JOIN course_questions cq ON cq.id = r.question_id
      JOIN course_quizzes q ON q.id = cq.quiz_id JOIN courses c ON c.id = q.course_id JOIN users u ON u.id = r.user_id
      WHERE r.status = ? AND c.created_by = ?
      ${quizId === null ? "" : `AND (EXISTS (SELECT 1 FROM course_questions target WHERE target.id = r.question_id AND target.quiz_id = ?) OR EXISTS (SELECT 1 FROM course_questions target WHERE target.bank_question_id = r.bank_question_id AND target.quiz_id = ?))`}
      ${after ? "AND (r.updated_at < ? OR (r.updated_at = ? AND r.id < ?))" : ""}
      ORDER BY r.updated_at DESC, r.id DESC LIMIT 21
    `).bind(status, user.id, ...(quizId === null ? [] : [quizId, quizId]), ...(after ? [after[0], after[0], after[1]] : []))
      .all<{ id: string; updatedAt: string; snapshotJson: string } & Record<string, unknown>>();
    const selected = rows.results.slice(0, 20);
    return json({ reports: selected.map(({ snapshotJson, ...item }) => ({ ...item, snapshot: JSON.parse(snapshotJson) })),
      nextCursor: rows.results.length > 20 ? JSON.stringify([selected.at(-1)!.updatedAt, selected.at(-1)!.id]) : null });
  } catch (error) {
    if (error instanceof Response) return error;
    return databaseQuotaResponse(error) ?? json({ error: "Không thể tải báo cáo câu hỏi." }, 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const raw = await request.text();
    if (raw.length > 6000) return json({ error: "Yêu cầu quá dài." }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Yêu cầu không hợp lệ." }, 400); }
    if (typeof body?.id !== "string" || body.id.length > 100 || !body.id || (!Number.isSafeInteger(body?.expectedRevision) || body.expectedRevision < 1)) return json({ error: "Báo cáo hoặc phiên duyệt không hợp lệ." }, 400);
    const report = await db.prepare(`UPDATE course_question_reports SET status = 'resolved', resolution_note = ?, resolved_by = ?, revision = revision + 1, updated_at = ?
      WHERE id = ? AND status = 'open' AND revision = ? AND question_id IN
        (SELECT cq.id FROM course_questions cq JOIN course_quizzes q ON q.id = cq.quiz_id JOIN courses c ON c.id = q.course_id WHERE c.created_by = ?) RETURNING id
    `).bind(body.outcome === "correct" ? "Chủ khóa đã kiểm tra: đáp án đúng." : "Chủ khóa đã sửa câu hỏi.", user.id, new Date().toISOString(), body.id, body.expectedRevision, user.id).first();
    if (!report) return json({ error: "Báo cáo đã thay đổi hoặc đã được duyệt. Hãy tải lại danh sách." }, 409);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    return databaseQuotaResponse(error) ?? json({ error: "Chưa lưu được kết quả duyệt báo cáo." }, 500);
  }
}
