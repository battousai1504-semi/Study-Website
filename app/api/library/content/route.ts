import { requireReadyUser } from "@/db/authz";
import { requireOwnedCourse, requireOwnedQuiz } from "@/db/access";
import type { D1DatabaseLike } from "@/db/runtime";
import { audit, failure, privateJson as json, readBody } from "@/lib/admin-workflows";

const COLOR = /^#[0-9a-f]{6}$/i;

/** Course codes became optional; the column is still unique, so an empty one is filled in. */
async function courseCode(db: D1DatabaseLike, value: unknown, title: string, ownId = 0) {
  const typed = String(value ?? "").trim().toUpperCase();
  if (typed.length > 32) throw json({ error: "Mã khóa học tối đa 32 ký tự." }, 400);
  if (typed) {
    if (await db.prepare("SELECT id FROM courses WHERE code = ? AND id != ?").bind(typed, ownId).first()) throw json({ error: "Mã khóa học đã được dùng. Hãy để trống để web tự đặt." }, 409);
    return typed;
  }
  const letters = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toUpperCase().match(/[A-Z0-9]+/g)?.map((word) => word[0]).join("").slice(0, 6) || "K";
  return `${letters}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

function courseFields(body: Record<string, unknown>) {
  const title = String(body.title ?? "").trim(), description = String(body.description ?? "").trim(), color = String(body.color ?? "#a5683d");
  if (!title) throw json({ error: "Vui lòng nhập tên khóa học." }, 400);
  if (title.length > 160 || description.length > 4000) throw json({ error: "Tên tối đa 160 ký tự, mô tả tối đa 4.000 ký tự." }, 400);
  if (!COLOR.test(color)) throw json({ error: "Màu khóa học không hợp lệ." }, 400);
  return { title, description, color };
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request), now = new Date().toISOString();
    if (body.entity === "course") {
      const { title, description, color } = courseFields(body), code = await courseCode(db, body.code, title);
      // New courses are always private; sharing is a separate, visible decision.
      const created = await db.prepare(`INSERT INTO courses (code, title, description, color, status, sharing, created_by, position, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'draft', 'private', ?, COALESCE((SELECT MAX(position) + 1 FROM courses), 0), ?, ?) RETURNING id`)
        .bind(code, title, description, color, user.id, now, now).first<{ id: number }>();
      await audit(db, user.id, "course.create", "course", created!.id).run();
      return json({ ok: true, courseId: created!.id });
    }
    if (body.entity === "quiz") {
      const course = await requireOwnedCourse(db, user.id, body.courseId);
      const title = String(body.title ?? "").trim();
      if (!title || title.length > 200) return json({ error: "Nhập tên quiz, tối đa 200 ký tự." }, 400);
      const duration = Math.max(0, Math.min(600, Math.floor(Number(body.durationMinutes) || 0)));
      const quiz = await db.prepare(`INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, created_at, updated_at)
        VALUES (?, ?, 'draft', 'manual', ?, ?, ?, ?) RETURNING id`).bind(course.id, title, user.id, duration, now, now).first<{ id: number }>();
      return json({ ok: true, quizId: quiz!.id });
    }
    return json({ error: "Loại nội dung không được hỗ trợ." }, 400);
  } catch (error) { return failure(error, "Không thể tạo nội dung."); }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request), now = new Date().toISOString();
    if (body.entity !== "course") return json({ error: "Nội dung cập nhật không hợp lệ." }, 400);
    if (body.action === "restore") {
      const course = await requireOwnedCourse(db, user.id, body.id, { archived: true });
      if (!course.isArchived) return json({ error: "Khóa học này không nằm trong mục lưu trữ." }, 409);
      // Restored courses come back private, so nothing is shared again by surprise.
      await db.batch([
        db.prepare("DELETE FROM course_archives WHERE course_id = ?").bind(course.id),
        db.prepare("UPDATE courses SET sharing = 'private', status = 'draft', updated_at = ? WHERE id = ?").bind(now, course.id),
        audit(db, user.id, "course.restore", "course", course.id),
      ]);
      return json({ ok: true });
    }
    const course = await requireOwnedCourse(db, user.id, body.id);
    const { title, description, color } = courseFields(body);
    const code = body.code === undefined ? null : await courseCode(db, body.code, title, course.id);
    await db.batch([
      db.prepare("UPDATE courses SET code = COALESCE(?, code), title = ?, description = ?, color = ?, updated_at = ? WHERE id = ?").bind(code, title, description, color, now, course.id),
      audit(db, user.id, "course.update", "course", course.id),
    ]);
    return json({ ok: true });
  } catch (error) { return failure(error, "Không thể cập nhật khóa học."); }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request), now = new Date().toISOString();
    if (body.entity === "course") {
      const course = await requireOwnedCourse(db, user.id, body.id);
      await db.batch([
        db.prepare("INSERT INTO course_archives (course_id, archived_by, archived_at) VALUES (?, ?, ?) ON CONFLICT(course_id) DO NOTHING").bind(course.id, user.id, now),
        db.prepare("UPDATE courses SET sharing = 'private', status = 'draft', updated_at = ? WHERE id = ?").bind(now, course.id),
        audit(db, user.id, "course.archive", "course", course.id),
      ]);
      return json({ ok: true });
    }
    if (body.entity === "quiz") {
      const quiz = await requireOwnedQuiz(db, user.id, body.id);
      // Other people's results are kept. The owner's own attempts go with the quiz, as the dialog says.
      const [removed] = await db.batch([
        db.prepare(`DELETE FROM course_quizzes WHERE id = ? AND NOT EXISTS (SELECT 1 FROM course_quiz_attempts WHERE quiz_id = ? AND user_id != ?) RETURNING id`).bind(quiz.id, quiz.id, user.id),
        db.prepare(`INSERT INTO admin_audit_events (actor_id, action, entity_type, entity_id, created_at) SELECT ?, 'quiz.delete', 'quiz', ?, ? WHERE NOT EXISTS (SELECT 1 FROM course_quizzes WHERE id = ?)`).bind(user.id, String(quiz.id), now, quiz.id),
      ]) as { results: unknown[] }[];
      if (!removed.results.length) return json({ error: "Đã có bạn học làm quiz này. Hãy ẩn quiz để giữ kết quả của họ." }, 409);
      return json({ ok: true });
    }
    return json({ error: "Nội dung không hợp lệ." }, 400);
  } catch (error) { return failure(error, "Không thể xóa nội dung."); }
}
