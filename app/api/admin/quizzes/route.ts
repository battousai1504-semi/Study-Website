import { audit } from "@/lib/admin-workflows";
import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";

type Database = Awaited<ReturnType<typeof requireAdmin>>["db"];

// Capture only reports that exist when this review begins. Revision checks keep
// a concurrent reopen/new report pending instead of silently acknowledging it.
async function reportResolution(db: Database, quizId: number, questionIds: number[], userId: string, now: string) {
  const ids = JSON.stringify(questionIds);
  const reports = await db.prepare(`SELECT r.id, r.revision FROM course_question_reports r INDEXED BY idx_question_reports_question_user
    WHERE r.status = 'open' AND r.question_id IN
      (SELECT id FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?)))
    UNION SELECT r.id, r.revision FROM course_question_reports r INDEXED BY idx_question_reports_bank_status
    WHERE r.status = 'open' AND r.bank_question_id IN
      (SELECT bank_question_id FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?)))
  `).bind(quizId, ids, quizId, ids).all<{ id: string; revision: number }>();
  return db.prepare(`UPDATE course_question_reports SET status = 'resolved', resolution_note = '',
    resolved_by = ?, revision = revision + 1, updated_at = ?
    WHERE rowid IN (SELECT r.rowid FROM json_each(?) captured CROSS JOIN course_question_reports r
      WHERE r.id = json_extract(captured.value, '$.id')
      AND r.revision = json_extract(captured.value, '$.revision') AND r.status = 'open')
  `).bind(userId, now, JSON.stringify(reports.results));
}

function reject(message: string, status = 400): never {
  throw Response.json({ error: message }, { status });
}

async function findQuiz(db: Database, quizId: number) {
  const quiz = await db.prepare("SELECT course_id AS courseId FROM course_quizzes WHERE id = ? AND is_archived = 0")
    .bind(quizId).first<{ courseId: number }>();
  if (!quiz) reject("Không tìm thấy quiz.", 404);
  return quiz;
}

async function assertEditable(db: Awaited<ReturnType<typeof requireAdmin>>["db"], quizId: number) {
  const attempts = await db.prepare("SELECT COUNT(*) AS total FROM course_quiz_attempts WHERE quiz_id = ?")
    .bind(quizId).first<{ total: number }>();
  if (Number(attempts?.total ?? 0) > 0) {
    throw new Response(JSON.stringify({ error: "Quiz đã có bài làm. Hãy tạo bản sao mới trước khi sửa nội dung." }), {
      status: 409,
      headers: { "content-type": "application/json" },
    });
  }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireAdmin(request);
    const parsed = await request.json().catch(() => null);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return Response.json({ error: "Dữ liệu quiz không hợp lệ." }, { status: 400 });
    const body = parsed as {
      quizId?: number;
      action?: "add" | "duplicate-question" | "duplicate-quiz" | "add-from-bank";
      questionId?: number;
      bankQuestionIds?: number[];
    };
    const quizId = Number(body.quizId);
    if (!Number.isSafeInteger(quizId) || quizId <= 0 || !["add", "duplicate-question", "duplicate-quiz", "add-from-bank"].includes(body.action ?? "")) {
      return Response.json({ error: "Quiz hoặc thao tác không hợp lệ." }, { status: 400 });
    }
    const quiz = await findQuiz(db, quizId);

    if (body.action === "duplicate-quiz") {
      const source = await db.prepare("SELECT course_id AS courseId, title FROM course_quizzes WHERE id = ?")
        .bind(quizId).first<{ courseId: number; title: string }>();
      if (!source) return Response.json({ error: "Không tìm thấy quiz." }, { status: 404 });
      const now = new Date().toISOString();
      const copy = await db.prepare(`
        INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, created_at, updated_at)
        VALUES (?, ?, 'draft', 'manual', ?, 0, ?, ?) RETURNING id
      `).bind(source.courseId, `${source.title} — bản chỉnh sửa`, user.id, now, now).first<{ id: number }>();
      if (!copy) throw new Error("Unable to create quiz copy");
      try {
        // Copy all rows in one transaction, independent of the question count.
        // Normalize positions to make the source-to-copy option mapping unique.
        await db.batch([
          db.prepare(`
            INSERT INTO course_questions (quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
              source_document_id, source_page, source_number, confidence, review_status, warnings)
            SELECT ?, prompt, explanation, ROW_NUMBER() OVER (ORDER BY position, id) - 1,
                   bank_question_id, chapter_id, source_document_id, source_page, source_number,
                   confidence, review_status, warnings
            FROM course_questions WHERE quiz_id = ?
          `).bind(copy.id, quizId),
          db.prepare(`
            INSERT INTO course_answer_options (question_id, content, is_correct, position)
            SELECT target.id, ao.content, ao.is_correct, ao.position
            FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY position, id) - 1 AS copy_position
                  FROM course_questions WHERE quiz_id = ?) source
            JOIN course_questions target ON target.quiz_id = ? AND target.position = source.copy_position
            JOIN course_answer_options ao ON ao.question_id = source.id
          `).bind(quizId, copy.id),
        ]);
      } catch (error) {
        await db.prepare("DELETE FROM course_quizzes WHERE id = ?").bind(copy.id).run();
        throw error;
      }
      return Response.json({ ok: true, quizId: copy!.id });
    }

    await assertEditable(db, quizId);
    const now = new Date().toISOString();
    if (body.action === "add") {
      const inserted = await db.prepare(`
        INSERT INTO course_questions (quiz_id, prompt, explanation, position, confidence, review_status, warnings)
        VALUES (?, 'Câu hỏi mới', '', COALESCE((SELECT MAX(position) + 1 FROM course_questions WHERE quiz_id = ?), 0), 0, 'needs_review', '["Cần hoàn thiện câu hỏi và chọn đáp án đúng."]')
        RETURNING id
      `).bind(quizId, quizId).first<{ id: number }>();
      await db.batch(["Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D"].map((content, index) => db.prepare(`
        INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, ?, 0, ?)
      `).bind(inserted!.id, content, index)));
      await db.batch([db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId), audit(db, user.id, "quiz.unpublish", "quiz", quizId)]);
      return Response.json({ ok: true, questionId: inserted!.id });
    }

    if (body.action === "add-from-bank") {
      const bankQuestionIds = Array.isArray(body.bankQuestionIds) ? [...new Set(body.bankQuestionIds.map(Number))] : [];
      if (!bankQuestionIds.length) return Response.json({ error: "Chưa chọn câu hỏi từ ngân hàng." }, { status: 400 });
      if (bankQuestionIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) reject("ID câu hỏi không hợp lệ.");

      if (bankQuestionIds.length > 1500) reject("Chỉ được thêm tối đa 1.500 câu mỗi lần.");
      const selection = JSON.stringify(bankQuestionIds);
      const selected = await db.prepare(`
        SELECT COUNT(*) AS total FROM question_bank_items
        WHERE course_id = ? AND id IN (SELECT value FROM json_each(?))
          AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = question_bank_items.id)
      `).bind(quiz.courseId, selection).first<{ total: number }>();
      if (Number(selected?.total) !== bankQuestionIds.length) reject("Có câu hỏi không tồn tại hoặc không thuộc khóa học của quiz, hoặc đã bị xóa khỏi ngân hàng.");
      const existing = await db.prepare(`
        SELECT id FROM course_questions
        WHERE quiz_id = ? AND bank_question_id IN (SELECT value FROM json_each(?)) LIMIT 1
      `).bind(quizId, selection).first();
      if (existing) reject("Có câu hỏi đã nằm trong quiz. Hãy tải lại danh sách.", 409);
      const results = await db.batch([
        db.prepare(`
          INSERT INTO course_questions (
            quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
            source_document_id, source_page, source_number, confidence, review_status, warnings
          )
          SELECT ?, b.prompt, b.explanation, start.position + CAST(selected.key AS INTEGER), b.id, b.chapter_id,
                 b.source_document_id, b.source_page, b.source_number, b.confidence,
                 CASE WHEN EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = b.id AND r.status = 'open') THEN 'needs_review' ELSE b.review_status END, b.warnings
          FROM json_each(?) selected
          JOIN question_bank_items b ON b.id = selected.value AND b.course_id = ?
          CROSS JOIN (SELECT COALESCE(MAX(position), -1) + 1 AS position FROM course_questions WHERE quiz_id = ?) start
          WHERE NOT EXISTS (SELECT 1 FROM course_questions cq WHERE cq.quiz_id = ? AND cq.bank_question_id IN (SELECT value FROM json_each(?)))
            AND NOT EXISTS (SELECT 1 FROM course_quiz_attempts WHERE quiz_id = ?)
            AND EXISTS (SELECT 1 FROM course_quizzes WHERE id = ? AND is_archived = 0)
            AND (SELECT COUNT(*) FROM question_bank_items WHERE course_id = ? AND id IN (SELECT value FROM json_each(?))
          AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = question_bank_items.id)) = ?
          RETURNING id, bank_question_id AS bankQuestionId
        `).bind(quizId, selection, quiz.courseId, quizId, quizId, selection, quizId, quizId, quiz.courseId, selection, bankQuestionIds.length),
        // changes() connects each guarded step inside D1's atomic batch. A stale
        // selection or concurrent attempt must not produce a partial insertion.
        db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ? AND changes() = ?")
          .bind(now, quizId, bankQuestionIds.length),
        db.prepare(`
          INSERT INTO course_answer_options (question_id, content, is_correct, position)
          SELECT cq.id, o.content, o.is_correct, o.position
          FROM course_questions cq JOIN question_bank_options o ON o.bank_question_id = cq.bank_question_id
          WHERE cq.quiz_id = ? AND cq.bank_question_id IN (SELECT value FROM json_each(?))
            AND changes() = 1
            AND NOT EXISTS (SELECT 1 FROM course_answer_options ao WHERE ao.question_id = cq.id)
        `).bind(quizId, selection),
      ]);
      const addedCount = (results[0] as { results: { id: number }[] }).results.length;
      if (addedCount !== bankQuestionIds.length) reject("Quiz hoặc ngân hàng vừa thay đổi. Hãy tải lại danh sách trước khi thêm.", 409);
      const inserted = (results[0] as { results: { id: number; bankQuestionId: number }[] }).results;
      return Response.json({ ok: true, addedCount, questionId: inserted.find((q) => q.bankQuestionId === bankQuestionIds[0])?.id });
    }

    const questionId = Number(body.questionId);
    const source = await db.prepare(`
      SELECT id, prompt, explanation, chapter_id AS chapterId, confidence, review_status AS reviewStatus, warnings
      FROM course_questions WHERE id = ? AND quiz_id = ?
    `).bind(questionId, quizId).first<{ id: number; prompt: string; explanation: string; chapterId: number | null; confidence: number; reviewStatus: string; warnings: string }>();
    if (!source) return Response.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
    const inserted = await db.prepare(`
      INSERT INTO course_questions (quiz_id, prompt, explanation, position, chapter_id, confidence, review_status, warnings)
      VALUES (?, ?, ?, COALESCE((SELECT MAX(position) + 1 FROM course_questions WHERE quiz_id = ?), 0), ?, ?, ?, ?)
      RETURNING id
    `).bind(quizId, source.prompt, source.explanation, quizId, source.chapterId, source.confidence, source.reviewStatus, source.warnings).first<{ id: number }>();
    const options = await db.prepare(`
      SELECT content, is_correct AS isCorrect, position FROM course_answer_options WHERE question_id = ? ORDER BY position
    `).bind(source.id).all<{ content: string; isCorrect: number; position: number }>();
    await db.batch(options.results.map((option) => db.prepare(`
      INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)
    `).bind(inserted!.id, option.content, option.isCorrect, option.position)));
    await db.batch([db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId), audit(db, user.id, "quiz.unpublish", "quiz", quizId)]);
    return Response.json({ ok: true, questionId: inserted!.id });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể thêm nội dung quiz." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireAdmin(request);
    const body = await request.json() as {
      quizId?: number;
      action?: "question" | "meta" | "publish" | "unpublish" | "move" | "approve" | "approve-many";
      questionId?: number;
      questionIds?: number[];
      title?: string;
      prompt?: string;
      explanation?: string;
      options?: string[];
      answer?: number;
      answers?: number[];
      chapterId?: number | null;
      direction?: -1 | 1;
    };
    const quizId = Number(body.quizId);
    if (!Number.isSafeInteger(quizId) || quizId <= 0 || !["question", "meta", "publish", "unpublish", "move", "approve", "approve-many"].includes(body.action ?? "")) {
      return Response.json({ error: "Quiz hoặc thao tác không hợp lệ." }, { status: 400 });
    }
    await findQuiz(db, quizId);
    const now = new Date().toISOString();

    if (body.action === "publish") {
      const reported = await db.prepare(`SELECT cq.id FROM course_questions cq WHERE cq.quiz_id = ?
        AND (EXISTS (SELECT 1 FROM course_question_reports r WHERE r.question_id = cq.id AND r.status = 'open') OR EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = cq.bank_question_id AND r.status = 'open')) LIMIT 1
      `).bind(quizId).first();
      if (reported) reject("Còn báo cáo của learner cần đối chiếu. Hãy lưu và xác nhận câu hỏi hoặc duyệt báo cáo trước khi xuất bản.", 409);
    }

    if (body.action === "meta") {
      const title = String(body.title ?? "").trim();
      if (!title) return Response.json({ error: "Tên quiz không được để trống." }, { status: 400 });
      await db.prepare("UPDATE course_quizzes SET title = ?, updated_at = ? WHERE id = ?").bind(title, now, quizId).run();
      return Response.json({ ok: true });
    }
    if (body.action === "publish") {
      const stats = await db.prepare(`
        SELECT COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN option_count < 2 OR option_count > 8 OR blank_count > 0 OR correct_count < 1 OR prompt = '' OR prompt LIKE '[Cần bổ sung%' THEN 1 ELSE 0 END), 0) AS invalid,
          COALESCE(SUM(CASE WHEN review_status != 'ready' THEN 1 ELSE 0 END), 0) AS pending
        FROM (
          SELECT q.id, TRIM(q.prompt) AS prompt, q.review_status, COUNT(ao.id) AS option_count,
                 SUM(CASE WHEN TRIM(ao.content) = '' OR ao.content LIKE '[Cần bổ sung%' THEN 1 ELSE 0 END) AS blank_count,
                 SUM(CASE WHEN ao.is_correct = 1 THEN 1 ELSE 0 END) AS correct_count
          FROM course_questions q LEFT JOIN course_answer_options ao ON ao.question_id = q.id
          WHERE q.quiz_id = ? GROUP BY q.id
        )
      `).bind(quizId).first<{ total: number; invalid: number; pending: number }>();
      if (!stats?.total || Number(stats.invalid) > 0) {
        return Response.json({ error: "Quiz phải có câu hỏi hợp lệ, mỗi câu có nội dung, 2–8 lựa chọn đầy đủ và ít nhất một đáp án đúng." }, { status: 400 });
      }
      if (Number(stats.pending) > 0) reject("Quiz còn câu hỏi cần duyệt. Hãy duyệt hết trước khi xuất bản.");
      await db.batch([db.prepare("UPDATE course_quizzes SET status = 'published', updated_at = ? WHERE id = ?").bind(now, quizId), audit(db, user.id, "quiz.publish", "quiz", quizId)]);
      return Response.json({ ok: true });
    }
    if (body.action === "unpublish") {
      await db.batch([db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId), audit(db, user.id, "quiz.unpublish", "quiz", quizId)]);
      return Response.json({ ok: true });
    }

    await assertEditable(db, quizId);
    if (body.action === "approve-many") {
      if (!Array.isArray(body.questionIds) || !body.questionIds.length || body.questionIds.length > 1500
        || body.questionIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) reject("Chọn từ 1 đến 1.500 câu hỏi hợp lệ để duyệt.");
      const ids = [...new Set(body.questionIds)];
      const rows: { id: number; sourceNumber: number | null; prompt: string; optionCount: number; blankCount: number; correctCount: number }[] = [];
      // Validate the entire selection before writing, including IDs beyond the first D1 batch.
      for (let offset = 0; offset < ids.length; offset += 80) {
        const chunk = ids.slice(offset, offset + 80);
        const found = await db.prepare(`
          SELECT cq.id, cq.source_number AS sourceNumber, TRIM(cq.prompt) AS prompt,
            COUNT(ao.id) AS optionCount,
            SUM(CASE WHEN TRIM(ao.content) = '' OR ao.content LIKE '[Cần bổ sung%' THEN 1 ELSE 0 END) AS blankCount,
            SUM(CASE WHEN ao.is_correct = 1 THEN 1 ELSE 0 END) AS correctCount
          FROM course_questions cq LEFT JOIN course_answer_options ao ON ao.question_id = cq.id
          WHERE cq.quiz_id = ? AND cq.id IN (${chunk.map(() => "?").join(",")}) GROUP BY cq.id
        `).bind(quizId, ...chunk).all<(typeof rows)[number]>();
        if (found.results.length !== chunk.length) reject("Có câu hỏi không tồn tại hoặc không thuộc quiz này. Chưa duyệt câu nào.");
        rows.push(...found.results);
      }
      const rejected = rows.filter((q) => !q.prompt.trim() || q.prompt.startsWith("[Cần bổ sung") || q.optionCount < 2 || q.optionCount > 8 || q.blankCount > 0 || q.correctCount < 1)
        .map((q) => ({ id: q.id, sourceNumber: q.sourceNumber, reason: !q.prompt.trim() || q.prompt.startsWith("[Cần bổ sung") ? "Thiếu nội dung câu hỏi."
          : q.optionCount < 2 || q.optionCount > 8 || q.blankCount > 0 ? "Cần 2–8 lựa chọn có đầy đủ nội dung." : "Chưa chọn đáp án đúng." }));
      const invalid = new Set(rejected.map((q) => q.id));
      const approvedIds = ids.filter((id) => !invalid.has(id));
      const statements = [];
      for (let offset = 0; offset < approvedIds.length; offset += 80) {
        const chunk = approvedIds.slice(offset, offset + 80);
        const placeholders = chunk.map(() => "?").join(",");
        statements.push(db.prepare(`UPDATE course_questions SET review_status = 'ready', warnings = '[]', confidence = 100
          WHERE quiz_id = ? AND id IN (${placeholders})`).bind(quizId, ...chunk));
        statements.push(db.prepare(`UPDATE question_bank_items SET review_status = 'ready', warnings = '[]', confidence = 100, updated_at = ?
          WHERE id IN (SELECT bank_question_id FROM course_questions WHERE quiz_id = ? AND id IN (${placeholders}))
          AND course_id = (SELECT course_id FROM course_quizzes WHERE id = ?)`)
          .bind(now, quizId, ...chunk, quizId));
      }
      if (approvedIds.length) {
        statements.push(await reportResolution(db, quizId, approvedIds, user.id, now));
        statements.push(db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ?").bind(now, quizId));
        await db.batch(statements);
      }
      return Response.json({ ok: true, approvedIds, rejected });
    }
    const questionId = Number(body.questionId);
    if (!questionId) return Response.json({ error: "Thiếu câu hỏi cần cập nhật." }, { status: 400 });
    if (body.action === "move") {
      const current = await db.prepare("SELECT position FROM course_questions WHERE id = ? AND quiz_id = ?")
        .bind(questionId, quizId).first<{ position: number }>();
      if (!current) return Response.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
      const target = await db.prepare(`
        SELECT id, position FROM course_questions WHERE quiz_id = ? AND position ${body.direction === -1 ? "<" : ">"} ?
        ORDER BY position ${body.direction === -1 ? "DESC" : "ASC"} LIMIT 1
      `).bind(quizId, current.position).first<{ id: number; position: number }>();
      if (target) {
        await db.batch([
          db.prepare("UPDATE course_questions SET position = -1 WHERE id = ?").bind(questionId),
          db.prepare("UPDATE course_questions SET position = ? WHERE id = ?").bind(current.position, target.id),
          db.prepare("UPDATE course_questions SET position = ? WHERE id = ?").bind(target.position, questionId),
        ]);
      }
      return Response.json({ ok: true });
    }

    if (body.action === "approve") {
      const q = await db.prepare(`
        SELECT cq.bank_question_id AS bankQuestionId, TRIM(cq.prompt) AS prompt,
               COUNT(ao.id) AS optionCount,
               SUM(CASE WHEN TRIM(ao.content) = '' OR ao.content LIKE '[Cần bổ sung%' THEN 1 ELSE 0 END) AS blankCount,
               SUM(CASE WHEN ao.is_correct = 1 THEN 1 ELSE 0 END) AS correctCount
        FROM course_questions cq LEFT JOIN course_answer_options ao ON ao.question_id = cq.id
        WHERE cq.id = ? AND cq.quiz_id = ? GROUP BY cq.id
      `).bind(questionId, quizId).first<{ bankQuestionId: number | null; prompt: string; optionCount: number; blankCount: number; correctCount: number }>();
      if (!q) return Response.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
      if (!q.prompt.trim() || q.prompt.startsWith("[Cần bổ sung") || q.optionCount < 2 || q.optionCount > 8 || q.blankCount > 0 || q.correctCount < 1) {
        reject("Không thể duyệt: câu hỏi cần nội dung, 2–8 lựa chọn đầy đủ và ít nhất một đáp án đúng.");
      }

      const statements = [db.prepare(`
        UPDATE course_questions
        SET review_status = 'ready', warnings = '[]', confidence = 100
        WHERE id = ? AND quiz_id = ?
      `).bind(questionId, quizId)];

      if (q.bankQuestionId) {
        statements.push(db.prepare(`
          UPDATE question_bank_items
          SET review_status = 'ready', warnings = '[]', confidence = 100, updated_at = ?
          WHERE id = ?
        `).bind(now, q.bankQuestionId));
      }

      statements.push(await reportResolution(db, quizId, [questionId], user.id, now));
      statements.push(db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ?").bind(now, quizId));
      await db.batch(statements);
      return Response.json({ ok: true });
    }

    const prompt = String(body.prompt ?? "").trim();
    const options = Array.isArray(body.options) ? body.options.map((option) => String(option).trim()) : [];
    // Convert old `answer: number` format or new `answers: number[]` format
    let answers: number[] = [];
    if (Array.isArray(body.answers)) {
      answers = body.answers.map(Number);
    } else if (typeof body.answer === "number") {
      answers = [body.answer];
    }
    
    if (!prompt || prompt.startsWith("[Cần bổ sung") || options.length < 2 || options.length > 8 || options.some((option) => !option || option.startsWith("[Cần bổ sung")) || answers.length === 0 || answers.some((a) => !Number.isInteger(a) || a < 0 || a >= options.length)) {
      return Response.json({ error: "Câu hỏi phải có nội dung, 2–8 lựa chọn và ít nhất một đáp án chính xác." }, { status: 400 });
    }
    const exists = await db.prepare(`
      SELECT cq.id, cq.bank_question_id AS bankQuestionId, q.course_id AS courseId
      FROM course_questions cq JOIN course_quizzes q ON q.id = cq.quiz_id
      WHERE cq.id = ? AND cq.quiz_id = ?
    `).bind(questionId, quizId).first<{ id: number; bankQuestionId: number | null; courseId: number }>();
    if (!exists) return Response.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
    const chapterId = Number(body.chapterId) || null;
    if (chapterId) {
      const chapter = await db.prepare("SELECT id FROM chapters WHERE id = ? AND course_id = ?")
        .bind(chapterId, exists.courseId).first();
      if (!chapter) return Response.json({ error: "Chương không thuộc khóa học này." }, { status: 400 });
    }
    let bankQuestionId = exists.bankQuestionId;
    const resolveReports = await reportResolution(db, quizId, [questionId], user.id, now);
    const createdBankItem = !bankQuestionId;
    if (!bankQuestionId) {
      const created = await db.prepare(`
        INSERT INTO question_bank_items (
          course_id, chapter_id, prompt, explanation, confidence, review_status, warnings, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 100, 'ready', '[]', ?, ?) RETURNING id
      `).bind(exists.courseId, chapterId, prompt, String(body.explanation ?? "").trim(), now, now).first<{ id: number }>();
      if (!created) throw new Error("Unable to create bank question");
      bankQuestionId = created.id;
    }
    try {
      await db.batch([
        db.prepare(`
          UPDATE question_bank_items
          SET chapter_id = ?, prompt = ?, explanation = ?, confidence = 100,
              review_status = 'ready', warnings = '[]', updated_at = ? WHERE id = ?
        `).bind(chapterId, prompt, String(body.explanation ?? "").trim(), now, bankQuestionId),
        db.prepare("DELETE FROM question_bank_options WHERE bank_question_id = ?").bind(bankQuestionId),
        ...options.map((option, index) => db.prepare(`
          INSERT INTO question_bank_options (bank_question_id, content, is_correct, position) VALUES (?, ?, ?, ?)
        `).bind(bankQuestionId, option, answers.includes(index) ? 1 : 0, index)),
        db.prepare(`
          UPDATE course_questions SET prompt = ?, explanation = ?, chapter_id = ?, bank_question_id = ?,
            confidence = 100, review_status = 'ready', warnings = '[]' WHERE id = ?
        `).bind(prompt, String(body.explanation ?? "").trim(), chapterId, bankQuestionId, questionId),
        db.prepare("DELETE FROM course_answer_options WHERE question_id = ?").bind(questionId),
        ...options.map((option, index) => db.prepare(`
          INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)
        `).bind(questionId, option, answers.includes(index) ? 1 : 0, index)),
        resolveReports,
        db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId),
      ]);
    } catch (error) {
      if (createdBankItem) await db.prepare("DELETE FROM question_bank_items WHERE id = ?").bind(bankQuestionId).run().catch(() => undefined);
      throw error;
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể cập nhật quiz." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    let body: { quizId?: number; questionId?: number; questionIds?: number[] };
    try { body = await request.json(); } catch { reject("Yêu cầu xóa không hợp lệ."); }
    if (!body || typeof body !== "object" || Array.isArray(body)) reject("Yêu cầu xóa không hợp lệ.");
    const quizId = Number(body.quizId);
    const selection = body.questionIds ?? [body.questionId];
    if (!Number.isSafeInteger(quizId) || quizId < 1 || !Array.isArray(selection) || !selection.length || selection.length > 1500
      || body.questionIds !== undefined && body.questionId !== undefined
      || selection.some((id) => !Number.isSafeInteger(id) || Number(id) < 1)) reject("Chọn từ 1 đến 1.500 câu hỏi hợp lệ để xóa.");
    const ids = [...new Set(selection)] as number[];
    const encoded = JSON.stringify(ids);
    await findQuiz(db, quizId);
    await assertEditable(db, quizId);
    const found = await db.prepare(`SELECT id FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))`)
      .bind(quizId, encoded).all<{ id: number }>();
    if (found.results.length !== ids.length) reject("Có câu đã bị xóa hoặc không thuộc quiz này. Hãy tải lại danh sách; chưa xóa câu nào.", 404);
    // Recheck inside the atomic batch: a submission or another deletion can
    // arrive after the access/selection validation. Never erase exam history.
    const result = await db.batch([
      db.prepare(`DELETE FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))
        AND NOT EXISTS (SELECT 1 FROM course_quiz_attempts WHERE quiz_id = ?)
        AND (SELECT COUNT(*) FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))) = ?
        RETURNING id`).bind(quizId, encoded, quizId, quizId, encoded, ids.length),
      db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ? AND changes() > 0")
        .bind(new Date().toISOString(), quizId),
    ]);
    const deletedIds = (result[0] as { results: { id: number }[] }).results.map((row) => Number(row.id));
    if (!deletedIds.length) reject("Quiz hoặc danh sách câu đã thay đổi. Hãy tải lại trước khi xóa; quiz có bài làm cần tạo bản sao.", 409);
    return Response.json({ ok: true, deletedIds });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể xóa câu hỏi." }, { status: 500 });
  }
}
