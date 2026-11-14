import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";

export async function GET(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const url = new URL(request.url);
    const courseId = Number(url.searchParams.get("courseId"));
    const chapterId = url.searchParams.get("chapterId") ? Number(url.searchParams.get("chapterId")) : null;
    const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();

    if (!courseId) return Response.json({ error: "Thiếu courseId." }, { status: 400 });

    let sql = `
      SELECT b.id, b.course_id AS courseId, b.chapter_id AS chapterId,
             ch.title AS chapterTitle, b.prompt, b.explanation,
             b.source_page AS sourcePage, b.source_number AS sourceNumber,
             b.confidence, CASE WHEN EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = b.id AND r.status = 'open') THEN 'needs_review' ELSE b.review_status END AS reviewStatus, b.warnings,
             b.created_at AS createdAt
      FROM question_bank_items b
      LEFT JOIN chapters ch ON ch.id = b.chapter_id
      WHERE b.course_id = ?
    `;
    const params: (string | number)[] = [courseId];

    if (chapterId) {
      sql += " AND b.chapter_id = ?";
      params.push(chapterId);
    }
    if (search) {
      sql += " AND LOWER(b.prompt) LIKE ?";
      params.push(`%${search}%`);
    }

    sql += " ORDER BY b.id DESC LIMIT 300";

    const questions = await db.prepare(sql).bind(...params).all<{
      id: number;
      courseId: number;
      chapterId: number | null;
      chapterTitle: string | null;
      prompt: string;
      explanation: string;
      sourcePage: number | null;
      sourceNumber: number | null;
      confidence: number;
      reviewStatus: string;
      warnings: string;
      createdAt: string;
    }>();

    if (!questions.results.length) {
      return Response.json({ questions: [] });
    }

    const questionIds = questions.results.map(q => q.id);
    const options = await db.prepare(`
      SELECT bank_question_id AS bankQuestionId, content, is_correct AS isCorrect, position
      FROM question_bank_options
      WHERE bank_question_id IN (SELECT value FROM json_each(?))
      ORDER BY position ASC
    `).bind(JSON.stringify(questionIds)).all<{
      bankQuestionId: number;
      content: string;
      isCorrect: number;
      position: number;
    }>();

    const result = questions.results.map(q => ({
      ...q,
      warnings: (() => {
        try { return JSON.parse(q.warnings); } catch { return []; }
      })(),
      options: options.results
        .filter(opt => opt.bankQuestionId === q.id)
        .map(opt => ({ content: opt.content, isCorrect: Boolean(opt.isCorrect) })),
    }));

    return Response.json({ questions: result });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể lấy ngân hàng câu hỏi." }, { status: 500 });
  }
}
