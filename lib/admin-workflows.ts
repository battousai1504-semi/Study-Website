import type { D1DatabaseLike } from "@/db/runtime";

export const privateJson = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
export function audit(db: D1DatabaseLike, actor: string, action: string, entity: string, id: string | number) {
  return db.prepare("INSERT INTO admin_audit_events (actor_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(actor, action, entity, String(id), new Date().toISOString());
}
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 64_000) throw privateJson({ error: "Yêu cầu quá dài." }, 413);
  try { const body = JSON.parse(text); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* Return a client error, not a server failure. */ }
  throw privateJson({ error: "Dữ liệu gửi lên không hợp lệ." }, 400);
}
export function temporaryPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return "Sf9!" + Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
}
export function accessDate(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Ngày hết hạn không hợp lệ.");
  const parsed = new Date(`${value}T23:59:59.999+07:00`);
  if (Number.isNaN(parsed.getTime()) || new Date(parsed.getTime() + 7 * 3600_000).toISOString().slice(0, 10) !== value) throw new Error("Ngày hết hạn không tồn tại.");
  return parsed.toISOString();
}
