import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";

type ImportedQuestion = {
  prompt?: string;
  explanation?: string;
  options?: { content?: string; isCorrect?: boolean }[];
  sourcePage?: number;
  sourceNumber?: number | null;
  chapterTitle?: string;
  confidence?: number;
  reviewStatus?: "ready" | "needs_review";
  warnings?: string[];
  extractionSource?: "parser" | "ai";
};

export async function POST(request: Request) {
  try {
    const { db, user } = await requireAdmin(request);
    const body = await request.json() as {
      courseId?: number;
      documentId?: string;
      title?: string;
      totalPages?: number;
    };
    const courseId = Number(body.courseId);
    const title = String(body.title ?? "").trim();
    if (!courseId || !body.documentId || !title) {
      return Response.json({ error: "Thiếu tài liệu, khóa học hoặc tên quiz." }, { status: 400 });
    }
    const document = await db.prepare(`
      SELECT id FROM documents WHERE id = ? AND course_id = ?
    `).bind(body.documentId, courseId).first<{ id: string }>();
    if (!document) return Response.json({ error: "Không tìm thấy tài liệu trong khóa học này." }, { status: 404 });

    const now = new Date().toISOString();
    await db.prepare(`
      UPDATE quiz_import_jobs
      SET status = 'failed', error_message = 'Đã được thay thế bởi lần import mới.', updated_at = ?
      WHERE document_id = ? AND status = 'processing'
    `).bind(now, document.id).run();
    const quiz = await db.prepare(`
      INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, source_document_id, is_archived, created_at, updated_at)
      VALUES (?, ?, 'draft', 'full', ?, 0, ?, 1, ?, ?) RETURNING id
    `).bind(courseId, title, user.id, document.id, now, now).first<{ id: number }>();
    const jobId = crypto.randomUUID();
    await db.prepare(`
      INSERT INTO quiz_import_jobs (
        id, course_id, document_id, quiz_id, status, progress, total_pages,
        processed_pages, detected_questions, warning_count, error_message,
        created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'processing', 0, ?, 0, 0, 0, '', ?, ?, ?)
    `).bind(jobId, courseId, document.id, quiz!.id, Math.max(0, Number(body.totalPages) || 0), user.id, now, now).run();
    return Response.json({ jobId, quizId: quiz!.id });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể bắt đầu trích xuất quiz." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as {
      jobId?: string;
      offset?: number;
      questions?: ImportedQuestion[];
      progress?: number;
      processedPages?: number;
      totalPages?: number;
      complete?: boolean;
      failed?: boolean;
      error?: string;
    };
    if (!body.jobId) return Response.json({ error: "Thiếu tác vụ import." }, { status: 400 });
    const job = await db.prepare(`
      SELECT id, course_id AS courseId, quiz_id AS quizId, document_id AS documentId, status
      FROM quiz_import_jobs WHERE id = ?
    `).bind(body.jobId).first<{ id: string; courseId: number; quizId: number; documentId: string; status: string }>();
    if (!job) return Response.json({ error: "Không tìm thấy tác vụ import." }, { status: 404 });

    const now = new Date().toISOString();
    if (body.failed) {
      await db.prepare(`
        UPDATE quiz_import_jobs SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?
      `).bind(String(body.error ?? "Không thể đọc tài liệu."), now, job.id).run();
      return Response.json({ ok: true });
    }
    if (job.status !== "processing") {
      return Response.json({ error: "Tác vụ này không còn nhận thêm dữ liệu." }, { status: 409 });
    }

    const questions = Array.isArray(body.questions) ? body.questions : [];
    const offset = Number(body.offset ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0) return Response.json({ error: "Vị trí import không hợp lệ." }, { status: 400 });
    if (questions.length > 40 || offset + questions.length > 1500) {
      return Response.json({ error: "Mỗi đợt chỉ được lưu tối đa 40 câu và 1.500 câu mỗi quiz." }, { status: 400 });
    }
    if (questions.length) {
      const existingChapters = await db.prepare(
        "SELECT id, title FROM chapters WHERE course_id = ?",
      ).bind(job.courseId).all<{ id: number; title: string }>();
      const chapterIds = new Map(existingChapters.results.map((chapter) => [chapter.title.toLocaleLowerCase("vi"), chapter.id]));
      const normalized: {
        prompt: string;
        explanation: string;
        options: { content: string; isCorrect: boolean }[];
        chapterId: number;
        sourcePage: number | null;
        sourceNumber: number | null;
        confidence: number;
        reviewStatus: "ready" | "needs_review";
        warnings: string;
        position: number;
      }[] = [];

      for (const [index, question] of questions.entries()) {
        const sourceLabel = Number(question.sourceNumber) || offset + index + 1;
        const warningSet = new Set((Array.isArray(question.warnings) ? question.warnings : [])
          .map((warning) => String(warning).trim()).filter(Boolean).slice(0, 8));
        if (question.extractionSource === "ai") warningSet.add("AI hỗ trợ trích xuất; Admin cần đối chiếu PDF trước khi duyệt.");
        let invalidStructure = false;
        let prompt = String(question.prompt ?? "").trim();
        if (!prompt) {
          prompt = `[Cần bổ sung nội dung câu ${sourceLabel}]`;
          warningSet.add("Chưa nhận diện được nội dung câu hỏi; Admin cần dò lại từ tài liệu.");
          invalidStructure = true;
        }
        const rawOptions = Array.isArray(question.options) ? question.options : [];
        if (rawOptions.length < 2) {
          warningSet.add(`Chỉ nhận diện ${rawOptions.length} lựa chọn; Admin cần bổ sung đáp án.`);
          invalidStructure = true;
        }
        if (rawOptions.length > 8) {
          warningSet.add("Nhận diện quá 8 lựa chọn; hệ thống chỉ giữ 8 lựa chọn đầu tiên.");
          invalidStructure = true;
        }
        const options = rawOptions.slice(0, 8).map((option, optionIndex) => {
          const content = String(option.content ?? "").trim();
          if (!content) {
            warningSet.add(`Đáp án ${String.fromCharCode(65 + optionIndex)} chưa có nội dung.`);
            invalidStructure = true;
          }
          return {
            content: content || `[Cần bổ sung đáp án ${String.fromCharCode(65 + optionIndex)}]`,
            isCorrect: Boolean(option.isCorrect),
          };
        });
        while (options.length < 2) {
          const optionIndex = options.length;
          options.push({ content: `[Cần bổ sung đáp án ${String.fromCharCode(65 + optionIndex)}]`, isCorrect: false });
        }
        const correctCount = options.filter((option) => option.isCorrect).length;
        if (correctCount === 0) {
          warningSet.add("Chưa xác định được đáp án đúng.");
          options.forEach((option) => { option.isCorrect = false; });
        }
        const chapterTitle = String(question.chapterTitle ?? "Chưa phân chương").trim().slice(0, 180) || "Chưa phân chương";
        const chapterKey = chapterTitle.toLocaleLowerCase("vi");
        let chapterId = chapterIds.get(chapterKey);
        if (!chapterId) {
          const chapter = await db.prepare(`
            INSERT INTO chapters (course_id, title, position)
            VALUES (?, ?, COALESCE((SELECT MAX(position) + 1 FROM chapters WHERE course_id = ?), 0))
            RETURNING id
          `).bind(job.courseId, chapterTitle, job.courseId).first<{ id: number }>();
          chapterId = chapter!.id;
          chapterIds.set(chapterKey, chapterId);
        }
        const confidence = invalidStructure ? 10 : Math.max(0, Math.min(100, Math.round(Number(question.confidence) || 0)));
        const reviewStatus = invalidStructure || correctCount === 0 || warningSet.size || question.reviewStatus !== "ready" ? "needs_review" : "ready";
        const warnings = JSON.stringify([...warningSet].slice(0, 12));
        normalized.push({
          prompt,
          explanation: String(question.explanation ?? "").trim(),
          options,
          chapterId,
          sourcePage: Number(question.sourcePage) || null,
          sourceNumber: Number(question.sourceNumber) || null,
          confidence,
          reviewStatus,
          warnings,
          position: offset + index,
        });
      }

      const payload = JSON.stringify(normalized);
      // Replacement of a batch is atomic. A failed option insert must not erase
      // the previous batch or leave bank questions without their quiz/options.
      await db.batch([
        db.prepare("DELETE FROM course_questions WHERE quiz_id = ? AND position >= ? AND position < ?")
          .bind(job.quizId, offset, offset + normalized.length),
        db.prepare("DELETE FROM question_bank_items WHERE import_job_id = ? AND import_position >= ? AND import_position < ?")
          .bind(job.id, offset, offset + normalized.length),
        db.prepare(`
          INSERT INTO question_bank_items (
            course_id, chapter_id, prompt, explanation, source_document_id, source_page,
            source_number, confidence, review_status, warnings, import_job_id, import_position, created_at, updated_at
          )
          SELECT ?, json_extract(value, '$.chapterId'), json_extract(value, '$.prompt'), json_extract(value, '$.explanation'),
                 ?, json_extract(value, '$.sourcePage'), json_extract(value, '$.sourceNumber'), json_extract(value, '$.confidence'),
                 json_extract(value, '$.reviewStatus'), json_extract(value, '$.warnings'), ?, json_extract(value, '$.position'), ?, ?
          FROM json_each(?)
        `).bind(job.courseId, job.documentId, job.id, now, now, payload),
        db.prepare(`
          INSERT INTO question_bank_options (bank_question_id, content, is_correct, position)
          SELECT b.id, json_extract(o.value, '$.content'), json_extract(o.value, '$.isCorrect'), CAST(o.key AS INTEGER)
          FROM json_each(?) q JOIN question_bank_items b
            ON b.import_job_id = ? AND b.import_position = json_extract(q.value, '$.position')
          JOIN json_each(json_extract(q.value, '$.options')) o
        `).bind(payload, job.id),
        db.prepare(`
          INSERT INTO course_questions (
            quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
            source_document_id, source_page, source_number, confidence, review_status, warnings
          )
          SELECT ?, b.prompt, b.explanation, b.import_position, b.id, b.chapter_id,
                 b.source_document_id, b.source_page, b.source_number, b.confidence, b.review_status, b.warnings
          FROM question_bank_items b WHERE b.import_job_id = ? AND b.import_position >= ? AND b.import_position < ?
        `).bind(job.quizId, job.id, offset, offset + normalized.length),
        db.prepare(`
          INSERT INTO course_answer_options (question_id, content, is_correct, position)
          SELECT cq.id, o.content, o.is_correct, o.position
          FROM course_questions cq JOIN question_bank_options o ON o.bank_question_id = cq.bank_question_id
          WHERE cq.quiz_id = ? AND cq.position >= ? AND cq.position < ?
        `).bind(job.quizId, offset, offset + normalized.length),
      ]);
    }

    const stats = await db.prepare(`
      SELECT COUNT(*) AS detectedQuestions,
             COALESCE(SUM(CASE WHEN review_status = 'needs_review' THEN 1 ELSE 0 END), 0) AS warningCount
      FROM course_questions WHERE quiz_id = ?
    `).bind(job.quizId).first<{ detectedQuestions: number; warningCount: number }>();
    const detectedQuestions = Number(stats?.detectedQuestions ?? 0);
    if (body.complete && !detectedQuestions) {
      await db.prepare(`
        UPDATE quiz_import_jobs SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?
      `).bind("Không tìm thấy câu hỏi hợp lệ trong phạm vi đã chọn.", now, job.id).run();
      return Response.json({ error: "Không tìm thấy câu hỏi hợp lệ trong phạm vi đã chọn." }, { status: 422 });
    }


    if (body.complete) {
      await db.batch([
        db.prepare(`
          UPDATE course_questions SET bank_question_id = NULL
          WHERE bank_question_id IN (
            SELECT id FROM question_bank_items
            WHERE source_document_id = ? AND import_job_id IN (
              SELECT id FROM quiz_import_jobs WHERE document_id = ? AND id != ?
            )
          )
        `).bind(job.documentId, job.documentId, job.id),
        db.prepare(`
          DELETE FROM question_bank_items
          WHERE source_document_id = ? AND import_job_id IN (
            SELECT id FROM quiz_import_jobs WHERE document_id = ? AND id != ?
          )
        `).bind(job.documentId, job.documentId, job.id),
        db.prepare(`
          UPDATE course_quizzes SET is_archived = 1, updated_at = ?
          WHERE source_document_id = ? AND kind = 'full' AND id != ?
        `).bind(now, job.documentId, job.quizId),
        db.prepare(`
          UPDATE course_quizzes SET is_archived = 0, updated_at = ? WHERE id = ?
        `).bind(now, job.quizId),
      ]);
    }


    const status = body.complete ? "review" : "processing";
    await db.prepare(`
      UPDATE quiz_import_jobs
      SET status = ?, progress = ?, total_pages = ?, processed_pages = ?,
          detected_questions = ?, warning_count = ?, updated_at = ?
      WHERE id = ?
    `).bind(
      status,
      body.complete ? 100 : Math.max(0, Math.min(99, Number(body.progress) || 0)),
      Math.max(0, Number(body.totalPages) || 0),
      Math.max(0, Number(body.processedPages) || 0),
      detectedQuestions,
      Number(stats?.warningCount ?? 0),
      now,
      job.id,
    ).run();
    await db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ?").bind(now, job.quizId).run();
    return Response.json({ ok: true, detectedQuestions, warningCount: Number(stats?.warningCount ?? 0) });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể lưu câu hỏi đã trích xuất." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { jobId?: string };
    if (!body.jobId) return Response.json({ error: "Thiếu tác vụ cần hủy." }, { status: 400 });
    const job = await db.prepare("SELECT quiz_id AS quizId FROM quiz_import_jobs WHERE id = ?")
      .bind(body.jobId).first<{ quizId: number }>();
    if (!job) return Response.json({ ok: true });
    await db.prepare("DELETE FROM course_quizzes WHERE id = ?").bind(job.quizId).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể hủy tác vụ import." }, { status: 500 });
  }
}
