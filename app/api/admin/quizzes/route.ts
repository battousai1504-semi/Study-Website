import { requireAdmin } from "@/db/authz";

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
    const { db } = await requireAdmin(request);
    const body = await request.json() as { quizId?: number; action?: "add" | "duplicate-question" | "duplicate-quiz"; questionId?: number };
    const quizId = Number(body.quizId);
    if (!quizId || !body.action) return Response.json({ error: "Thiếu quiz hoặc thao tác." }, { status: 400 });

    if (body.action === "duplicate-quiz") {
      const source = await db.prepare("SELECT course_id AS courseId, title FROM course_quizzes WHERE id = ?")
        .bind(quizId).first<{ courseId: number; title: string }>();
      if (!source) return Response.json({ error: "Không tìm thấy quiz." }, { status: 404 });
      const now = new Date().toISOString();
      const copy = await db.prepare(`
        INSERT INTO course_quizzes (course_id, title, status, created_at, updated_at)
        VALUES (?, ?, 'draft', ?, ?) RETURNING id
      `).bind(source.courseId, `${source.title} — bản chỉnh sửa`, now, now).first<{ id: number }>();
      const questions = await db.prepare(`
        SELECT id, prompt, explanation, position, source_document_id AS sourceDocumentId,
               source_page AS sourcePage, source_number AS sourceNumber, confidence,
               review_status AS reviewStatus, warnings
        FROM course_questions WHERE quiz_id = ? ORDER BY position, id
      `).bind(quizId).all<{
        id: number; prompt: string; explanation: string; position: number; sourceDocumentId: string | null;
        sourcePage: number | null; sourceNumber: number | null; confidence: number; reviewStatus: string; warnings: string;
      }>();
      for (const question of questions.results) {
        const inserted = await db.prepare(`
          INSERT INTO course_questions (quiz_id, prompt, explanation, position, source_document_id,
            source_page, source_number, confidence, review_status, warnings)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
        `).bind(copy!.id, question.prompt, question.explanation, question.position, question.sourceDocumentId,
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

    const questionId = Number(body.questionId);
    const source = await db.prepare(`
      SELECT id, prompt, explanation FROM course_questions WHERE id = ? AND quiz_id = ?
    `).bind(questionId, quizId).first<{ id: number; prompt: string; explanation: string }>();
    if (!source) return Response.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
    const inserted = await db.prepare(`
      INSERT INTO course_questions (quiz_id, prompt, explanation, position, confidence, review_status, warnings)
      VALUES (?, ?, ?, COALESCE((SELECT MAX(position) + 1 FROM course_questions WHERE quiz_id = ?), 0), 100, 'ready', '[]')
      RETURNING id
    `).bind(quizId, source.prompt, source.explanation, quizId).first<{ id: number }>();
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
      action?: "question" | "meta" | "publish" | "unpublish" | "move";
      questionId?: number;
      title?: string;
      prompt?: string;
      explanation?: string;
      options?: string[];
      answer?: number;
      direction?: -1 | 1;
    };
    const quizId = Number(body.quizId);
    if (!quizId || !body.action) return Response.json({ error: "Thiếu quiz hoặc thao tác." }, { status: 400 });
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
          COALESCE(SUM(CASE WHEN option_count < 2 OR correct_count != 1 OR prompt = '' THEN 1 ELSE 0 END), 0) AS invalid
        FROM (
          SELECT q.id, TRIM(q.prompt) AS prompt, COUNT(ao.id) AS option_count,
                 SUM(CASE WHEN ao.is_correct = 1 THEN 1 ELSE 0 END) AS correct_count
          FROM course_questions q LEFT JOIN course_answer_options ao ON ao.question_id = q.id
          WHERE q.quiz_id = ? GROUP BY q.id
        )
      `).bind(quizId).first<{ total: number; invalid: number }>();
      if (!stats?.total || Number(stats.invalid) > 0) {
        return Response.json({ error: "Quiz còn câu hỏi thiếu đáp án hoặc chưa chọn đúng một đáp án chính xác." }, { status: 400 });
      }
      await db.prepare("UPDATE course_quizzes SET status = 'published', updated_at = ? WHERE id = ?").bind(now, quizId).run();
      return Response.json({ ok: true });
    }
    if (body.action === "unpublish") {
      await db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId).run();
      return Response.json({ ok: true });
    }

    await assertEditable(db, quizId);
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

    const prompt = String(body.prompt ?? "").trim();
    const options = Array.isArray(body.options) ? body.options.map((option) => String(option).trim()) : [];
    const answer = Number(body.answer);
    if (!prompt || options.length < 2 || options.length > 8 || options.some((option) => !option) || !Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      return Response.json({ error: "Câu hỏi phải có nội dung, 2–8 lựa chọn và đúng một đáp án chính xác." }, { status: 400 });
    }
    const exists = await db.prepare("SELECT id FROM course_questions WHERE id = ? AND quiz_id = ?").bind(questionId, quizId).first();
    if (!exists) return Response.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
    await db.prepare(`
      UPDATE course_questions SET prompt = ?, explanation = ?, confidence = 100, review_status = 'ready', warnings = '[]'
      WHERE id = ?
    `).bind(prompt, String(body.explanation ?? "").trim(), questionId).run();
    await db.prepare("DELETE FROM course_answer_options WHERE question_id = ?").bind(questionId).run();
    await db.batch(options.map((option, index) => db.prepare(`
      INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)
    `).bind(questionId, option, index === answer ? 1 : 0, index)));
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
