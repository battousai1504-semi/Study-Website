import { requireAdmin } from "@/db/authz";
import { databaseQuotaResponse } from "@/lib/database-errors";
import { privateJson as json } from "@/lib/admin-workflows";
export async function GET(request: Request) {
  try {
    const { db } = await requireAdmin(request), url = new URL(request.url);
    const cursor = Number(url.searchParams.get("cursor") || 0), action = url.searchParams.get("action") || "all";
    if (!Number.isSafeInteger(cursor) || cursor < 0 || !["all", "course", "learner", "access", "quiz"].includes(action)) return json({ error: "Bộ lọc không hợp lệ." }, 400);
    const conditions: string[] = [], params: (string | number)[] = [];
    if (cursor) { conditions.push("a.id < ?"); params.push(cursor); }
    if (action !== "all") { conditions.push("a.entity_type = ?"); params.push(action); }
    const rows = await db.prepare(`SELECT a.id, a.action, a.entity_type AS entityType, a.entity_id AS entityId,
      a.created_at AS createdAt, u.display_name AS actorName FROM admin_audit_events a LEFT JOIN users u ON u.id = a.actor_id
      ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""} ORDER BY a.id DESC LIMIT 26`)
      .bind(...params).all<{ id: number }>();
    return json({ events: rows.results.slice(0, 25), nextCursor: rows.results.length > 25 ? rows.results[24].id : null });
  } catch (e) { if (e instanceof Response) return e; return databaseQuotaResponse(e) ?? json({ error: "Chưa tải được nhật ký. Hãy thử lại." }, 500); }
}
