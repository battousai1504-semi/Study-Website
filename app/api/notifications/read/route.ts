import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const text = await request.text();
    if (text.length > 20_000) {
      return Response.json({ error: "Danh sách thông báo quá lớn." }, { status: 413 });
    }
    let body: unknown;
    try { body = JSON.parse(text); } catch {
      return Response.json({ error: "Dữ liệu thông báo không hợp lệ." }, { status: 400 });
    }
    const ids = body && typeof body === "object" && "notificationIds" in body ? body.notificationIds : null;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || ids.some((id) =>
      typeof id !== "string" || id.length > 160 || !/^(?:quiz-\d+|(?:admin-)?hist-[a-zA-Z0-9_-]+|admin-warnings(?:-[a-zA-Z0-9_-]+)?|admin-report-[a-zA-Z0-9_-]+-[1-9]\d*)$/.test(id)
    )) {
      return Response.json({ error: "Danh sách thông báo không hợp lệ." }, { status: 400 });
    }
    const notificationIds = [...new Set(ids)] as string[];
    const now = new Date().toISOString();
    await db.batch(notificationIds.map((id) => db.prepare(`
      INSERT INTO user_notification_reads (user_id, notification_id, read_at)
      VALUES (?, ?, ?) ON CONFLICT(user_id, notification_id) DO NOTHING
    `).bind(user.id, id, now)));
    return Response.json({ readNotificationIds: notificationIds }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error("Unable to save notification read state", error);
    return Response.json({ error: "Chưa lưu được trạng thái đã đọc. Vui lòng thử lại." }, { status: 500 });
  }
}
