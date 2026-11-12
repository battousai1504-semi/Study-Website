import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";

type AccessInput = { courseId?: number; expiresAt?: string | null };

function expiryAtEndOfDay(value: unknown) {
  const date = String(value ?? "").trim();
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Ngày hết hạn không hợp lệ.");
  const parsed = new Date(`${date}T23:59:59.999+07:00`);
  if (Number.isNaN(parsed.getTime())) throw new Error("Ngày hết hạn không hợp lệ.");
  return parsed.toISOString();
}

export async function PUT(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { userId?: string; access?: AccessInput[] };
    if (!body.userId || !Array.isArray(body.access)) {
      return Response.json({ error: "Thiếu học viên hoặc danh sách khóa học." }, { status: 400 });
    }
    const learner = await db.prepare("SELECT id FROM users WHERE id = ? AND role = 'learner'")
      .bind(body.userId).first();
    if (!learner) return Response.json({ error: "Không tìm thấy học viên." }, { status: 404 });

    const unique = new Map<number, string | null>();
    try {
      for (const item of body.access.slice(0, 200)) {
        const courseId = Number(item.courseId);
        if (!Number.isInteger(courseId) || courseId <= 0) throw new Error("Khóa học không hợp lệ.");
        unique.set(courseId, expiryAtEndOfDay(item.expiresAt));
      }
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "Dữ liệu thời hạn không hợp lệ." }, { status: 400 });
    }

    if (unique.size) {
      const courseIds = [...unique.keys()];
      const courses = await db.prepare(`SELECT COUNT(*) AS total FROM courses WHERE id IN (SELECT value FROM json_each(?))`)
        .bind(JSON.stringify(courseIds)).first<{ total: number }>();
      if (Number(courses?.total ?? 0) !== courseIds.length) {
        return Response.json({ error: "Có khóa học không còn tồn tại." }, { status: 400 });
      }
    }

    const existing = await db.prepare(`
      SELECT course_id AS courseId, enrolled_at AS enrolledAt FROM enrollments WHERE user_id = ?
    `).bind(body.userId).all<{ courseId: number; enrolledAt: string }>();
    const originalDates = new Map(existing.results.map((item) => [item.courseId, item.enrolledAt]));
    const enrolledAt = new Date().toISOString();
    await db.batch([
      db.prepare("DELETE FROM enrollments WHERE user_id = ?").bind(body.userId),
      ...[...unique.entries()].map(([courseId, expiresAt]) => db.prepare(`
        INSERT INTO enrollments (user_id, course_id, enrolled_at, expires_at) VALUES (?, ?, ?, ?)
      `).bind(body.userId, courseId, originalDates.get(courseId) ?? enrolledAt, expiresAt)),
    ]);
    return Response.json({ ok: true, granted: unique.size });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể cập nhật quyền khóa học." }, { status: 500 });
  }
}
