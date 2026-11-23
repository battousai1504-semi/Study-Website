import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";
import { accessDate, privateJson as json, readBody } from "@/lib/admin-workflows";
function fail(e: unknown) { return e instanceof Response ? e : databaseQuotaResponse(e) ?? json({ error: "Chưa cập nhật được quyền học. Hãy thử lại." }, 500); }
export async function GET(request: Request) {
  try {
    const { db } = await requireAdmin(request), id = new URL(request.url).searchParams.get("userId");
    if (!id || !await db.prepare("SELECT id FROM users WHERE id = ? AND role = 'learner'").bind(id).first()) return json({ error: "Không tìm thấy học viên." }, 404);
    const snapshot = await db.prepare(`SELECT COALESCE((SELECT revision FROM learner_access_versions WHERE user_id = ?), 0) AS revision,
      COALESCE((SELECT json_group_array(json_object('courseId', course_id, 'expiresAt', expires_at)) FROM enrollments WHERE user_id = ?), '[]') AS access`)
      .bind(id, id).first<{ revision: number; access: string }>();
    return json({ access: JSON.parse(snapshot?.access ?? "[]"), revision: snapshot?.revision ?? 0 });
  } catch (e) { return fail(e); }
}
export async function PUT(request: Request) {
  try {
    const { db, user } = await requireAdmin(request), body = await readBody(request);
    if (typeof body.userId !== "string" || !Array.isArray(body.access) || body.access.length > 200 || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0) return json({ error: "Danh sách quyền không hợp lệ. Tải lại trước khi lưu." }, 400);
    if (!await db.prepare("SELECT id FROM users WHERE id = ? AND role = 'learner'").bind(body.userId).first()) return json({ error: "Không tìm thấy học viên." }, 404);
    const unique = new Map<number, string | null>();
    try {
      for (const item of body.access) {
        if (!item || !Number.isSafeInteger(item.courseId) || item.courseId < 1 || unique.has(item.courseId)) throw new Error("Khóa học không hợp lệ hoặc bị lặp.");
        unique.set(item.courseId, accessDate(item.expiresAt));
      }
    } catch (e) { return json({ error: e instanceof Error ? e.message : "Ngày hết hạn không hợp lệ." }, 400); }
    const old = await db.prepare("SELECT course_id AS courseId, enrolled_at AS enrolledAt FROM enrollments WHERE user_id = ?").bind(body.userId).all<{ courseId: number; enrolledAt: string }>();
    const originalDates = new Map(old.results.map((a) => [a.courseId, a.enrolledAt]));
    if (unique.size) {
      // Existing archived grants are retained until explicitly revoked. New grants to archived courses are refused.
      const found = await db.prepare(`SELECT c.id FROM courses c WHERE c.id IN (SELECT value FROM json_each(?))
        AND (NOT EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id) OR EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.course_id = c.id))`)
        .bind(JSON.stringify([...unique.keys()]), body.userId).all();
      if (found.results.length !== unique.size) return json({ error: "Có khóa học đã lưu trữ hoặc không còn tồn tại. Tải lại để đối chiếu." }, 409);
    }
    const op = crypto.randomUUID(), now = new Date().toISOString(), id = body.userId;
    const eligible = `(SELECT COUNT(*) FROM courses c WHERE c.id IN (SELECT value FROM json_each(?))
      AND (NOT EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id) OR EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.user_id = ?))) = ?`;
    const courseIds = JSON.stringify([...unique.keys()]);
    const guard = "EXISTS (SELECT 1 FROM learner_access_versions WHERE user_id = ? AND operation_id = ?)";
    const results = await db.batch([
      db.prepare(`INSERT INTO learner_access_versions (user_id, revision, operation_id) SELECT ?, 1, ? WHERE ? = 0 AND ${eligible}
        ON CONFLICT(user_id) DO UPDATE SET revision = revision + 1, operation_id = excluded.operation_id WHERE revision = ? RETURNING revision`)
        .bind(id, op, body.revision, courseIds, id, unique.size, body.revision),
      // Also handle existing versions > 0 (the INSERT SELECT above deliberately inserts only revision zero).
      db.prepare(`UPDATE learner_access_versions SET revision = revision + 1, operation_id = ? WHERE user_id = ? AND revision = ? AND operation_id != ? AND ${eligible} RETURNING revision`).bind(op, id, body.revision, op, courseIds, id, unique.size),
      db.prepare(`DELETE FROM enrollments WHERE user_id = ? AND ${guard}`).bind(id, id, op),
      ...[...unique].map(([courseId, expiresAt]) => db.prepare(`INSERT INTO enrollments (user_id, course_id, enrolled_at, expires_at) SELECT ?, ?, ?, ? WHERE ${guard}`)
        .bind(id, courseId, originalDates.get(courseId) ?? now, expiresAt, id, op)),
      db.prepare(`INSERT INTO admin_audit_events (actor_id, action, entity_type, entity_id, created_at) SELECT ?, 'access.update', 'access', ?, ? WHERE ${guard}`).bind(user.id, id, now, id, op),
    ]) as { results?: { revision: number }[] }[];
    const changed = [...(results[0].results ?? []), ...(results[1].results ?? [])];
    if (!changed.length) return json({ error: "Quyền học đã được thay đổi ở phiên khác. Tải lại danh sách và kiểm tra lại trước khi lưu.", code: "ACCESS_CONFLICT" }, 409);
    return json({ ok: true, granted: unique.size, revision: changed[0].revision });
  } catch (e) { return fail(e); }
}
