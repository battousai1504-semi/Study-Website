import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";
import { audit, privateJson as json, readBody } from "@/lib/admin-workflows";

type Entity = "course" | "quiz";

export async function POST(request: Request) {
  try {
    const { db, user } = await requireAdmin(request);
    const body = await readBody(request);
    const now = new Date().toISOString();
    if (body.entity === "course") {
      const code = String(body.code ?? "").trim().toUpperCase();
      const title = String(body.title ?? "").trim();
      const status = body.status ?? "draft";
      if (!["draft", "published"].includes(String(status)) || !/^#[0-9a-f]{6}$/i.test(String(body.color ?? "#8b5cf6"))) return json({ error: "Trạng thái hoặc màu khóa học không hợp lệ." }, 400);
      if (code.length > 32 || title.length > 160 || String(body.description ?? "").length > 4000) return json({ error: "Mã tối đa 32, tên 160 và mô tả 4.000 ký tự." }, 400);
      if (!code || !title) return Response.json({ error: "Vui lòng nhập mã và tên khóa học." }, { status: 400 });
      const exists = await db.prepare("SELECT id FROM courses WHERE code = ?").bind(code).first();
      if (exists) return Response.json({ error: "Mã khóa học đã tồn tại." }, { status: 409 });
      await db.batch([
        db.prepare(`INSERT INTO courses (code, title, description, color, status, created_by, position, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT MAX(position) + 1 FROM courses), 0), ?, ?)`)
          .bind(code, title, String(body.description ?? "").trim(), String(body.color ?? "#8b5cf6"), status, user.id, now, now),
        db.prepare("INSERT INTO admin_audit_events (actor_id, action, entity_type, entity_id, created_at) SELECT ?, 'course.create', 'course', CAST(id AS TEXT), ? FROM courses WHERE code = ?").bind(user.id, now, code),
      ]);
      return json({ ok: true });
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
    const { db, user } = await requireAdmin(request);
    const body = await readBody(request) as { entity?: Entity; id?: number; code?: string; title?: string; description?: string; color?: string; status?: "draft" | "published"; action?: string };
    if (!body.id || !body.entity) return Response.json({ error: "Thiếu nội dung cần cập nhật." }, { status: 400 });
    if (body.entity === "course") {
      if (!Number.isSafeInteger(body.id) || body.id! < 1) return json({ error: "Khóa học không hợp lệ." }, 400);
      const existing = await db.prepare("SELECT id FROM courses WHERE id = ?").bind(body.id).first();
      if (!existing) return json({ error: "Không tìm thấy khóa học." }, 404);
      if (body.action === "restore") {
        if (!await db.prepare("SELECT 1 FROM course_archives WHERE course_id = ?").bind(body.id).first()) return json({ error: "Khóa đã được khôi phục. Tải lại danh sách để kiểm tra trạng thái hiện tại." }, 409);
        await db.batch([
          db.prepare("DELETE FROM course_archives WHERE course_id = ?").bind(body.id),
          db.prepare("UPDATE courses SET status = 'draft', updated_at = ? WHERE id = ?").bind(new Date().toISOString(), body.id),
          audit(db, user.id, "course.restore", "course", body.id!),
        ]);
        return json({ ok: true });
      }
      if (await db.prepare("SELECT 1 FROM course_archives WHERE course_id = ?").bind(body.id).first()) return json({ error: "Khôi phục khóa học trước khi chỉnh sửa." }, 409);
      if (typeof body.code !== "string" || typeof body.title !== "string" || !body.title.trim() || !body.code.trim()
        || body.description !== undefined && typeof body.description !== "string" || body.code.length > 32 || body.title.length > 160 || String(body.description ?? "").length > 4000
        || !["draft", "published"].includes(body.status ?? "") || !/^#[0-9a-f]{6}$/i.test(body.color ?? "")) return json({ error: "Kiểm tra mã, tên, màu và trạng thái khóa học." }, 400);
      const duplicate = await db.prepare("SELECT id FROM courses WHERE code = ? AND id != ?").bind(body.code.trim().toUpperCase(), body.id).first();
      if (duplicate) return json({ error: "Mã khóa học đã tồn tại." }, 409);
      await db.batch([
        db.prepare(`UPDATE courses SET code = ?, title = ?, description = ?, color = ?, status = ?, updated_at = ? WHERE id = ?`)
          .bind(body.code.trim().toUpperCase(), body.title.trim(), body.description?.trim() ?? "", body.color, body.status, new Date().toISOString(), body.id),
        audit(db, user.id, body.status === "published" ? "course.publish" : "course.update", "course", body.id!),
      ]);
    } else if (body.entity === "quiz" && typeof body.title === "string" && body.title.trim()) {
      return json({ error: "Dùng trình soạn quiz để sửa, duyệt và xuất bản đúng quy trình." }, 400);
    } else return json({ error: "Nội dung cập nhật không hợp lệ." }, 400);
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
    const { db, user } = await requireAdmin(request);
    const body = await readBody(request);
    if (!["course", "quiz"].includes(String(body.entity)) || !Number.isSafeInteger(body.id) || Number(body.id) < 1) return json({ error: "Nội dung không hợp lệ." }, 400);
    if (body.entity === "course") {
      if (!await db.prepare("SELECT id FROM courses WHERE id = ?").bind(body.id).first()) return json({ error: "Không tìm thấy khóa học." }, 404);
      await db.batch([
        db.prepare("INSERT INTO course_archives (course_id, archived_by, archived_at) VALUES (?, ?, ?) ON CONFLICT(course_id) DO NOTHING").bind(body.id, user.id, new Date().toISOString()),
        db.prepare("UPDATE courses SET status = 'draft', updated_at = ? WHERE id = ?").bind(new Date().toISOString(), body.id),
        audit(db, user.id, "course.archive", "course", Number(body.id)),
      ]);
    } else {
      // Keep attempted quizzes and their dependent learning records intact.
      if (await db.prepare("SELECT 1 FROM course_quiz_attempts WHERE quiz_id = ? LIMIT 1").bind(body.id).first()) return json({ error: "Quiz có bài làm. Hãy ẩn quiz thay vì xóa lịch sử." }, 409);
      await db.batch([db.prepare("DELETE FROM course_quizzes WHERE id = ?").bind(body.id), audit(db, user.id, "quiz.delete", "quiz", Number(body.id))]);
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
