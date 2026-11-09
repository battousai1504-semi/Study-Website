import { requireAdmin } from "@/db/authz";

type Database = Awaited<ReturnType<typeof requireAdmin>>["db"];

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
    const body = await request.json() as {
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
      const questions = await db.prepare(`
        SELECT id, prompt, explanation, position, bank_question_id AS bankQuestionId,
               chapter_id AS chapterId, source_document_id AS sourceDocumentId,
               source_page AS sourcePage, source_number AS sourceNumber, confidence,
               review_status AS reviewStatus, warnings
        FROM course_questions WHERE quiz_id = ? ORDER BY position, id
      `).bind(quizId).all<{
        id: number; prompt: string; explanation: string; position: number; bankQuestionId: number | null;
        chapterId: number | null; sourceDocumentId: string | null;
        sourcePage: number | null; sourceNumber: number | null; confidence: number; reviewStatus: string; warnings: string;
      }>();
      for (const question of questions.results) {
        const inserted = await db.prepare(`
          INSERT INTO course_questions (quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
            source_document_id, source_page, source_number, confidence, review_status, warnings)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
        `).bind(copy!.id, question.prompt, question.explanation, question.position, question.bankQuestionId,
          question.chapterId, question.sourceDocumentId,
          question.sourcePage, question.sourceNumber, question.confidence, question.reviewStatus, question.warnings).first<{ id: number }>();
        const options = await db.prepare(`
          SELECT content, is_correct AS isCorrect, position FROM course_answer_options
          WHERE question_id = ? ORDER BY position
        `).bind(question.id).all<{ content: string; isCorrect: number; position: number }>();
        await db.batch(options.results.map((option) => db.prepare(`
          INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)
        `).bind(inserted!.id, option.content, option.isCorrect, option.position)));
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
      await db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId).run();
      return Response.json({ ok: true, questionId: inserted!.id });
    }

    if (body.action === "add-from-bank") {
      const bankQuestionIds = Array.isArray(body.bankQuestionIds) ? [...new Set(body.bankQuestionIds.map(Number))] : [];
      if (!bankQuestionIds.length) return Response.json({ error: "Chưa chọn câu hỏi từ ngân hàng." }, { status: 400 });
      if (bankQuestionIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) reject("ID câu hỏi không hợp lệ.");

      type BankItem = {
        id: number; prompt: string; explanation: string; chapterId: number | null;
        sourceDocumentId: string | null; sourcePage: number | null; sourceNumber: number | null;
        confidence: number; reviewStatus: string; warnings: string;
      };
      const bankItems: BankItem[] = [];
      const options: { bankQuestionId: number; content: string; isCorrect: number; position: number }[] = [];
      // Read and validate the whole selection before inserting; keep D1 bind counts bounded.
      for (let offset = 0; offset < bankQuestionIds.length; offset += 80) {
        const selectedIds = bankQuestionIds.slice(offset, offset + 80);
        const placeholders = selectedIds.map(() => "?").join(",");
        const selected = await db.prepare(`
        SELECT id, prompt, explanation, chapter_id AS chapterId,
               source_document_id AS sourceDocumentId, source_page AS sourcePage, source_number AS sourceNumber,
               confidence, review_status AS reviewStatus, warnings
        FROM question_bank_items
        WHERE course_id = ? AND id IN (${placeholders})
      `).bind(quiz.courseId, ...selectedIds).all<BankItem>();
        if (selected.results.length !== selectedIds.length) reject("Có câu hỏi không tồn tại hoặc không thuộc khóa học của quiz.");
        const existing = await db.prepare(`SELECT id FROM course_questions WHERE quiz_id = ? AND bank_question_id IN (${placeholders}) LIMIT 1`)
          .bind(quizId, ...selectedIds).first();
        if (existing) reject("Có câu hỏi đã nằm trong quiz. Hãy tải lại danh sách.", 409);
        bankItems.push(...selected.results);
        const selectedOptions = await db.prepare(`
        SELECT bank_question_id AS bankQuestionId, content, is_correct AS isCorrect, position
        FROM question_bank_options
        WHERE bank_question_id IN (${placeholders})
        ORDER BY bank_question_id, position
      `).bind(...selectedIds).all<{ bankQuestionId: number; content: string; isCorrect: number; position: number }>();
        options.push(...selectedOptions.results);
      }

      const maxPos = await db.prepare("SELECT COALESCE(MAX(position), -1) AS maxPos FROM course_questions WHERE quiz_id = ?")
        .bind(quizId).first<{ maxPos: number }>();
      let startPos = (maxPos?.maxPos ?? -1) + 1;

      const itemsById = new Map(bankItems.map((item) => [item.id, item]));
      for (const bankId of bankQuestionIds) {
        const item = itemsById.get(bankId)!;
        const inserted = await db.prepare(`
          INSERT INTO course_questions (
            quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
            source_document_id, source_page, source_number, confidence, review_status, warnings
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
        `).bind(
          quizId, item.prompt, item.explanation, startPos++, item.id, item.chapterId,
          item.sourceDocumentId, item.sourcePage, item.sourceNumber, item.confidence,
          item.reviewStatus, item.warnings
        ).first<{ id: number }>();

        const itemOptions = options.filter((opt) => opt.bankQuestionId === item.id);
        if (itemOptions.length) {
          await db.batch(itemOptions.map((opt) => db.prepare(`
            INSERT INTO course_answer_options (question_id, content, is_correct, position)
            VALUES (?, ?, ?, ?)
          `).bind(inserted!.id, opt.content, opt.isCorrect, opt.position)));
        }
      }

      await db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId).run();
      return Response.json({ ok: true, addedCount: bankItems.length });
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
    await db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId).run();
    return Response.json({ ok: true, questionId: inserted!.id });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể thêm nội dung quiz." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await requireAdmin(request);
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
      await db.prepare("UPDATE course_quizzes SET status = 'published', updated_at = ? WHERE id = ?").bind(now, quizId).run();
      return Response.json({ ok: true });
    }
    if (body.action === "unpublish") {
      await db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId).run();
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

      await db.prepare(`
        UPDATE course_questions
        SET review_status = 'ready', warnings = '[]', confidence = 100
        WHERE id = ? AND quiz_id = ?
      `).bind(questionId, quizId).run();

      if (q.bankQuestionId) {
        await db.prepare(`
          UPDATE question_bank_items
          SET review_status = 'ready', warnings = '[]', confidence = 100, updated_at = ?
          WHERE id = ?
        `).bind(now, q.bankQuestionId).run();
      }

      await db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ?").bind(now, quizId).run();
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
    if (!bankQuestionId) {
      const created = await db.prepare(`
        INSERT INTO question_bank_items (
          course_id, chapter_id, prompt, explanation, confidence, review_status, warnings, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 100, 'ready', '[]', ?, ?) RETURNING id
      `).bind(exists.courseId, chapterId, prompt, String(body.explanation ?? "").trim(), now, now).first<{ id: number }>();
      bankQuestionId = created!.id;
      await db.prepare("UPDATE course_questions SET bank_question_id = ? WHERE id = ?")
        .bind(bankQuestionId, questionId).run();
    } else {
      await db.prepare(`
        UPDATE question_bank_items
        SET chapter_id = ?, prompt = ?, explanation = ?, confidence = 100,
            review_status = 'ready', warnings = '[]', updated_at = ?
        WHERE id = ?
      `).bind(chapterId, prompt, String(body.explanation ?? "").trim(), now, bankQuestionId).run();
      await db.prepare("DELETE FROM question_bank_options WHERE bank_question_id = ?").bind(bankQuestionId).run();
    }
    await db.batch(options.map((option, index) => db.prepare(`
      INSERT INTO question_bank_options (bank_question_id, content, is_correct, position) VALUES (?, ?, ?, ?)
    `).bind(bankQuestionId, option, answers.includes(index) ? 1 : 0, index)));
    await db.prepare(`
      UPDATE course_questions SET prompt = ?, explanation = ?, chapter_id = ?, confidence = 100, review_status = 'ready', warnings = '[]'
      WHERE id = ?
    `).bind(prompt, String(body.explanation ?? "").trim(), chapterId, questionId).run();
    await db.prepare("DELETE FROM course_answer_options WHERE question_id = ?").bind(questionId).run();
    await db.batch(options.map((option, index) => db.prepare(`
      INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)
    `).bind(questionId, option, answers.includes(index) ? 1 : 0, index)));
    await db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể cập nhật quiz." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { quizId?: number; questionId?: number };
    const quizId = Number(body.quizId);
    const questionId = Number(body.questionId);
    if (!quizId || !questionId) return Response.json({ error: "Thiếu câu hỏi cần xóa." }, { status: 400 });
    await assertEditable(db, quizId);
    await db.prepare("DELETE FROM course_questions WHERE id = ? AND quiz_id = ?").bind(questionId, quizId).run();
    await db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), quizId).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể xóa câu hỏi." }, { status: 500 });
  }
}
