import { requireReadyUser } from "@/db/authz";
import { databaseQuotaResponse } from "@/lib/database-errors";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
const reasons = ["wrong_answer", "unclear", "missing_content", "explanation", "other"];

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    if (user.role !== "learner") return json({ error: "Chỉ learner gửi báo cáo câu hỏi." }, 403);
    const raw = await request.text();
    if (raw.length > 6000) return json({ error: "Báo cáo quá dài." }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Báo cáo không hợp lệ." }, 400); }
    if (!Number.isSafeInteger(body?.quizId) || body.quizId < 1 || !Number.isSafeInteger(body?.questionId) || body.questionId < 1
      || !reasons.includes(body?.reason) || typeof body?.details !== "string" || body.details.length > 2000
      || body.reason === "other" && body.details.trim().length < 5) return json({ error: "Chọn lý do và mô tả tối đa 2.000 ký tự (lý do khác cần ít nhất 5 ký tự)." }, 400);
    const question = await db.prepare(`SELECT cq.id, cq.bank_question_id AS bankQuestionId, cq.prompt, cq.explanation,
        cq.source_document_id AS sourceDocumentId, cq.source_page AS sourcePage,
        cq.source_number AS sourceNumber, q.title AS quizTitle
      FROM course_questions cq JOIN course_quizzes q ON q.id = cq.quiz_id JOIN courses c ON c.id = q.course_id
      WHERE cq.id = ? AND q.id = ? AND q.status = 'published' AND q.is_archived = 0 AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id)
      AND (q.kind != 'practice' OR q.created_by = ?)
      AND EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.user_id = ? AND (e.expires_at IS NULL OR e.expires_at > ?))
    `).bind(body.questionId, body.quizId, user.id, user.id, new Date().toISOString()).first<{
      id: number; bankQuestionId: number | null; prompt: string; explanation: string; sourceDocumentId: string | null; sourcePage: number | null; sourceNumber: number | null; quizTitle: string;
    }>();
    if (!question) return json({ error: "Câu hỏi không tồn tại hoặc bạn không có quyền truy cập." }, 404);
    const options = await db.prepare("SELECT content, is_correct AS isCorrect FROM course_answer_options WHERE question_id = ? ORDER BY position, id")
      .bind(question.id).all<{ content: string; isCorrect: number }>();
    const now = new Date().toISOString();
    // One active report per learner/question. Preserve what was actually seen,
    // including the randomized option order of a private practice quiz.
    const report = await db.prepare(`INSERT INTO course_question_reports
        (id, question_id, bank_question_id, user_id, reason, details, snapshot_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(question_id, user_id) DO UPDATE SET reason = excluded.reason, details = excluded.details,
        snapshot_json = excluded.snapshot_json, bank_question_id = excluded.bank_question_id,
        status = 'open', resolution_note = '', resolved_by = NULL, revision = course_question_reports.revision + 1, updated_at = excluded.updated_at
      WHERE course_question_reports.status = 'resolved'
      RETURNING id, status, reason, details, resolution_note AS resolutionNote
    `).bind(crypto.randomUUID(), question.id, question.bankQuestionId, user.id, body.reason, body.details.trim(),
      JSON.stringify({ ...question, options: options.results }), now, now).first();
    const existing = report ?? await db.prepare("SELECT id, status, reason, details, resolution_note AS resolutionNote FROM course_question_reports WHERE question_id = ? AND user_id = ?")
      .bind(question.id, user.id).first();
    // Never return the teacher snapshot/answer key to a learner taking an exam.
    return json({ report: existing, alreadyReported: !report });
  } catch (error) {
    if (error instanceof Response) return error;
    return databaseQuotaResponse(error) ?? json({ error: "Chưa gửi được báo cáo. Vui lòng thử lại." }, 500);
  }
}
