import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";
import { getDocumentBucket } from "@/db/runtime";

type Entity = "course" | "quiz";

export async function POST(request: Request) {
  try {
    const { db, user } = await requireAdmin(request);
    const body = await request.json() as Record<string, unknown> & { entity?: Entity };
    const now = new Date().toISOString();
    if (body.entity === "course") {
      const code = String(body.code ?? "").trim().toUpperCase();
      const title = String(body.title ?? "").trim();
      if (!code || !title) return Response.json({ error: "Vui lòng nhập mã và tên khóa học." }, { status: 400 });
      const exists = await db.prepare("SELECT id FROM courses WHERE code = ?").bind(code).first();
      if (exists) return Response.json({ error: "Mã khóa học đã tồn tại." }, { status: 409 });
      await db.prepare(`
        INSERT INTO courses (code, title, description, color, status, created_by, position, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'published', ?, COALESCE((SELECT MAX(position) + 1 FROM courses), 0), ?, ?)
      `).bind(code, title, String(body.description ?? "").trim(), String(body.color ?? "#8b5cf6"), user.id, now, now).run();
      return Response.json({ ok: true });
    }
    if (body.entity === "quiz") {
      const courseId = Number(body.courseId);
      const title = String(body.title ?? "").trim();
      const durationMinutes = Math.max(0, Number(body.durationMinutes) || 0);
      if (!courseId || !title) return Response.json({ error: "Vui lòng nhập tên quiz và chọn khóa học." }, { status: 400 });

      const course = await db.prepare("SELECT id FROM courses WHERE id = ?").bind(courseId).first();
      if (!course) return Response.json({ error: "Không tìm thấy khóa học." }, { status: 404 });

      const quiz = await db.prepare(`
        INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, created_at, updated_at)
        VALUES (?, ?, 'draft', 'manual', ?, ?, ?, ?) RETURNING id
      `).bind(courseId, title, user.id, durationMinutes, now, now).first<{ id: number }>();

      const prompt = String(body.prompt ?? "").trim();
      if (prompt) {
        const options = Array.isArray(body.options) ? body.options.map((option) => String(option).trim()) : [];
        let answers: number[] = [];
        if (Array.isArray(body.answers)) {
          answers = body.answers.map(Number);
        } else if (typeof body.answer === "number") {
          answers = [body.answer];
        }
        if (options.length >= 2 && !options.some((opt) => !opt) && answers.length > 0) {
          let chapter = await db.prepare("SELECT id FROM chapters WHERE course_id = ? AND title = 'Chưa phân chương'")
            .bind(courseId).first<{ id: number }>();
          if (!chapter) {
            chapter = await db.prepare(`
              INSERT INTO chapters (course_id, title, position)
              VALUES (?, 'Chưa phân chương', COALESCE((SELECT MAX(position) + 1 FROM chapters WHERE course_id = ?), 0))
              RETURNING id
            `).bind(courseId, courseId).first<{ id: number }>();
          }
          const bankQuestion = await db.prepare(`
            INSERT INTO question_bank_items (
              course_id, chapter_id, prompt, explanation, confidence, review_status, warnings, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 100, 'ready', '[]', ?, ?) RETURNING id
          `).bind(courseId, chapter!.id, prompt, String(body.explanation ?? "").trim(), now, now).first<{ id: number }>();
          await db.batch(options.map((option, index) => db.prepare(`
            INSERT INTO question_bank_options (bank_question_id, content, is_correct, position)
            VALUES (?, ?, ?, ?)
          `).bind(bankQuestion!.id, option, answers.includes(index) ? 1 : 0, index)));
          const question = await db.prepare(`
            INSERT INTO course_questions (quiz_id, prompt, explanation, position, bank_question_id, chapter_id)
            VALUES (?, ?, ?, 0, ?, ?) RETURNING id
          `).bind(quiz!.id, prompt, String(body.explanation ?? "").trim(), bankQuestion!.id, chapter!.id).first<{ id: number }>();
          await db.batch(options.map((option, index) => db.prepare(`
            INSERT INTO course_answer_options (question_id, content, is_correct, position)
            VALUES (?, ?, ?, ?)
          `).bind(question!.id, option, answers.includes(index) ? 1 : 0, index)));
        }
      }

      return Response.json({ ok: true, quizId: quiz!.id });
    }
    return Response.json({ error: "Loại nội dung không được hỗ trợ." }, { status: 400 });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tạo nội dung." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as {
      entity?: Entity;
      id?: number;
      code?: string;
      title?: string;
      description?: string;
      color?: string;
      status?: "draft" | "published";
    };
    if (!body.id || !body.entity) return Response.json({ error: "Thiếu nội dung cần cập nhật." }, { status: 400 });
    if (body.entity === "course") {
      if (!body.title?.trim() || !body.code?.trim()) return Response.json({ error: "Mã và tên khóa học không được để trống." }, { status: 400 });
      const duplicate = await db.prepare("SELECT id FROM courses WHERE code = ? AND id != ?")
        .bind(body.code.trim().toUpperCase(), body.id).first();
      if (duplicate) return Response.json({ error: "Mã khóa học đã tồn tại." }, { status: 409 });
      await db.prepare(`
        UPDATE courses SET code = ?, title = ?, description = ?, color = ?, status = ?, updated_at = ?
        WHERE id = ?
      `).bind(
        body.code.trim().toUpperCase(),
        body.title.trim(),
        body.description?.trim() ?? "",
        body.color ?? "#8b5cf6",
        body.status ?? "published",
        new Date().toISOString(),
        body.id,
      ).run();
    } else if (body.entity === "quiz" && body.title?.trim()) {
      await db.prepare("UPDATE course_quizzes SET title = ?, status = ?, updated_at = ? WHERE id = ?")
        .bind(body.title.trim(), body.status ?? "published", new Date().toISOString(), body.id).run();
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể cập nhật nội dung." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { entity?: Entity; id?: number };
    if (!body.entity || !body.id) return Response.json({ error: "Thiếu nội dung cần xóa." }, { status: 400 });
    if (body.entity === "course") {
      const documents = await db.prepare("SELECT object_key AS objectKey FROM documents WHERE course_id = ?")
        .bind(body.id).all<{ objectKey: string }>();
      const bucket = getDocumentBucket();
      await db.prepare("DELETE FROM courses WHERE id = ?").bind(body.id).run();
      for (const document of documents.results) {
        await bucket.delete(document.objectKey).catch(() => console.error("Unable to clean up deleted course file"));
      }
    } else {
      await db.prepare("DELETE FROM course_quizzes WHERE id = ?").bind(body.id).run();
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể xóa nội dung." }, { status: 500 });
  }
}
