import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";

type BankRow = {
  id: number; courseId: number; chapterId: number | null; chapterTitle: string | null;
  prompt: string; explanation: string; sourcePage: number | null; sourceNumber: number | null;
  confidence: number; reviewStatus: string; warnings: string; createdAt: string;
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

export async function GET(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const url = new URL(request.url);
    const courseId = Number(url.searchParams.get("courseId"));
    const quizId = url.searchParams.has("quizId") ? Number(url.searchParams.get("quizId")) : null;
    const cursor = url.searchParams.has("cursor") ? Number(url.searchParams.get("cursor")) : null;
    const limit = url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : 30;
    const chapter = url.searchParams.get("chapterId") ?? "all";
    const chapterId = chapter !== "all" && chapter !== "unassigned" ? Number(chapter) : null;
    const review = url.searchParams.get("review") ?? "all";
    const scope = url.searchParams.get("scope") ?? "active";
    const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
    const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
    if (!validId(courseId) || (quizId !== null && !validId(quizId)) || (cursor !== null && !validId(cursor))
      || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 || (chapterId !== null && !validId(chapterId))
      || !["active", "archived"].includes(scope) || quizId !== null && scope !== "active"
      || !["all", "ready", "needs_review"].includes(review) || search.length > 200) {
      return json({ error: "Bộ lọc ngân hàng câu hỏi không hợp lệ." }, 400);
    }
    if (quizId !== null) {
      const quiz = await db.prepare("SELECT id FROM course_quizzes WHERE id = ? AND course_id = ? AND is_archived = 0")
        .bind(quizId, courseId).first();
      if (!quiz) return json({ error: "Quiz không tồn tại hoặc không thuộc khóa học này." }, 404);
    } else {
      const course = await db.prepare("SELECT id FROM courses WHERE id = ?").bind(courseId).first();
      if (!course) return json({ error: "Không tìm thấy khóa học." }, 404);
    }
    const hasReport = "EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = b.id AND r.status = 'open')";
    let sql = `SELECT b.id, b.course_id AS courseId, b.chapter_id AS chapterId,
      ch.title AS chapterTitle, b.prompt, b.explanation, b.source_page AS sourcePage,
      b.source_number AS sourceNumber, b.confidence,
      CASE WHEN ${hasReport} THEN 'needs_review' ELSE b.review_status END AS reviewStatus,
      b.warnings, b.created_at AS createdAt
      FROM question_bank_items b LEFT JOIN chapters ch ON ch.id = b.chapter_id
      WHERE b.course_id = ?`;
    const params: (string | number)[] = [courseId];
    sql += ` AND ${scope === "archived" ? "" : "NOT "}EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = b.id)`;
    if (quizId !== null) {
      sql += " AND NOT EXISTS (SELECT 1 FROM course_questions cq WHERE cq.quiz_id = ? AND cq.bank_question_id = b.id)";
      params.push(quizId);
    }
    if (chapter === "unassigned") sql += " AND b.chapter_id IS NULL";
    else if (chapterId !== null) { sql += " AND b.chapter_id = ?"; params.push(chapterId); }
    if (search) {
      // Treat % and _ as literal characters, not wildcard requests for the whole bank.
      // SQLite LOWER/NOCASE only fold ASCII. Fold the Vietnamese letters
      // present in this query too, using a fixed alphabet (no user SQL).
      let prompt = "LOWER(b.prompt)";
      for (const letter of "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ") {
        if (search.includes(letter)) prompt = `REPLACE(${prompt}, '${letter.toUpperCase()}', '${letter}')`;
      }
      sql += ` AND (${prompt} LIKE ? ESCAPE '\\' OR CAST(b.source_number AS TEXT) = ?)`;
      params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`, search);
    }
    if (review === "ready") sql += ` AND b.review_status = 'ready' AND NOT ${hasReport}`;
    if (review === "needs_review") sql += ` AND (b.review_status = 'needs_review' OR ${hasReport})`;
    if (cursor !== null) { sql += " AND b.id < ?"; params.push(cursor); }
    sql += " ORDER BY b.id DESC LIMIT ?"; params.push(limit + 1);
    const rows = await db.prepare(sql).bind(...params).all<BankRow>();
    const hasMore = rows.results.length > limit;
    const questions = rows.results.slice(0, limit);
    if (!questions.length) return json({ questions: [], nextCursor: null });
    const options = await db.prepare(`SELECT bank_question_id AS bankQuestionId, content, is_correct AS isCorrect
      FROM question_bank_options WHERE bank_question_id IN (SELECT value FROM json_each(?))
      ORDER BY bank_question_id, position, id`).bind(JSON.stringify(questions.map((q) => q.id)))
      .all<{ bankQuestionId: number; content: string; isCorrect: number }>();
    const grouped = new Map<number, { content: string; isCorrect: boolean }[]>();
    for (const option of options.results) {
      const list = grouped.get(option.bankQuestionId) ?? [];
      list.push({ content: option.content, isCorrect: Boolean(option.isCorrect) });
      grouped.set(option.bankQuestionId, list);
    }
    return json({
      questions: questions.map((q) => ({ ...q, options: grouped.get(q.id) ?? [], warnings: (() => {
        try { const parsed = JSON.parse(q.warnings); return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []; }
        catch { return []; }
      })() })),
      nextCursor: hasMore ? questions[questions.length - 1].id : null,
    });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return json({ error: "Không thể lấy ngân hàng câu hỏi." }, 500);
  }
}


async function changeArchive(request: Request, restore: boolean) {
  try {
    const { db, user } = await requireAdmin(request);
    const raw = await request.text();
    if (raw.length > 32_000) return json({ error: "Danh sách câu hỏi quá dài." }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Yêu cầu không hợp lệ." }, 400); }
    if (!body || !Number.isSafeInteger(body.courseId) || body.courseId < 1
      || !Array.isArray(body.questionIds) || !body.questionIds.length || body.questionIds.length > 1500
      || body.questionIds.some((id: unknown) => !Number.isSafeInteger(id) || Number(id) < 1)) {
      return json({ error: "Chọn từ 1 đến 1.500 câu nguồn hợp lệ trong khóa học." }, 400);
    }
    const ids = [...new Set<number>(body.questionIds)];
    const encoded = JSON.stringify(ids);
    const course = await db.prepare("SELECT id FROM courses WHERE id = ?").bind(body.courseId).first();
    if (!course) return json({ error: "Không tìm thấy khóa học." }, 404);
    // The whole selection is checked in the same atomic statement as the write.
    // Preserve source rows/options and every existing snapshot/report reference.
    const result = restore
      ? await db.prepare(`DELETE FROM question_bank_archives
          WHERE bank_question_id IN (SELECT id FROM question_bank_items WHERE course_id = ? AND id IN (SELECT value FROM json_each(?)))
          AND (SELECT COUNT(*) FROM question_bank_archives a JOIN question_bank_items b ON b.id = a.bank_question_id
               WHERE b.course_id = ? AND b.id IN (SELECT value FROM json_each(?))) = ?
          RETURNING bank_question_id AS id`).bind(body.courseId, encoded, body.courseId, encoded, ids.length).all<{ id: number }>()
      : await db.prepare(`INSERT INTO question_bank_archives (bank_question_id, archived_by, archived_at)
          SELECT b.id, ?, ? FROM question_bank_items b
          WHERE b.course_id = ? AND b.id IN (SELECT value FROM json_each(?))
            AND (SELECT COUNT(*) FROM question_bank_items selected
                 WHERE selected.course_id = ? AND selected.id IN (SELECT value FROM json_each(?))
                 AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = selected.id)) = ?
          RETURNING bank_question_id AS id`).bind(user.id, new Date().toISOString(), body.courseId, encoded, body.courseId, encoded, ids.length).all<{ id: number }>();
    if (result.results.length !== ids.length) return json({ error: "Danh sách vừa thay đổi hoặc có câu không thuộc khóa học. Hãy tải lại ngân hàng trước khi chọn lại." }, 409);
    return json({ ok: true, changedIds: result.results.map((q) => q.id) });
  } catch (error) {
    if (error instanceof Response) return error;
    return databaseQuotaResponse(error) ?? json({ error: restore ? "Chưa khôi phục được câu nguồn." : "Chưa xóa được câu khỏi ngân hàng." }, 500);
  }
}

export async function DELETE(request: Request) { return changeArchive(request, false); }
export async function PATCH(request: Request) { return changeArchive(request, true); }
