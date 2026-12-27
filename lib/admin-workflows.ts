import type { D1DatabaseLike } from "@/db/runtime";
import { databaseQuotaResponse } from "@/lib/database-errors";

export const privateJson = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
export function audit(db: D1DatabaseLike, actor: string, action: string, entity: string, id: string | number) {
  return db.prepare("INSERT INTO admin_audit_events (actor_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(actor, action, entity, String(id), new Date().toISOString());
}
/** `limit` is raised only where a real request is longer: a full quiz of 1,500 questions, or a batch of imported ones. */
export async function readBody(request: Request, limit = 64_000): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > limit) throw privateJson({ error: "Yêu cầu quá dài." }, 413);
  try { const body = JSON.parse(text); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* Return a client error, not a server failure. */ }
  throw privateJson({ error: "Dữ liệu gửi lên không hợp lệ." }, 400);
}
/** Three readable groups, e.g. "Kmp4-Rtx7-Hwz9". No look-alike characters; replaced at first sign-in. */
export function temporaryPassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", lower = "abcdefghijkmnpqrstuvwxyz", digits = "23456789";
  const pick = (alphabet: string) => alphabet[crypto.getRandomValues(new Uint32Array(1))[0] % alphabet.length];
  return [0, 1, 2].map(() => pick(upper) + pick(lower) + pick(lower) + pick(digits)).join("-");
}
/** Turn anything thrown inside a route into a response: our own Response, the daily quota, or a plain message. */
export function failure(error: unknown, message: string) {
  if (error instanceof Response) return error;
  const quota = databaseQuotaResponse(error);
  if (quota) return quota;
  console.error(error);
  return privateJson({ error: message }, 500);
}
