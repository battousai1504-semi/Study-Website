import type { D1DatabaseLike } from "@/db/runtime";
import { hashSessionToken } from "@/db/password";

export const normalizeUsername = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";
export const validUsername = (value: string) => /^[a-z0-9._-]{4,32}$/.test(value);
export const validName = (value: unknown): value is string => typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 80;

const SIGNUPS_PER_HOUR = 5;
const MAX_PENDING = 50;

/** Anyone on the internet can reach the sign-up form, so limit one address and the size of the waiting list. */
export async function signupBlocked(db: D1DatabaseLike, request: Request): Promise<string | null> {
  const pending = await db.prepare("SELECT COUNT(*) AS total FROM users WHERE approval = 'pending'").first<{ total: number }>();
  if (Number(pending?.total ?? 0) >= MAX_PENDING) return "Đang có nhiều yêu cầu chờ duyệt. Hãy nhắn cho chủ web rồi thử lại sau.";
  const now = Date.now(), key = await hashSessionToken(`signup-ip:${request.headers.get("cf-connecting-ip") ?? "local-or-unknown"}`);
  const allowed = await db.prepare(`INSERT INTO login_rate_limits (key, attempts, expires_at, operation_id) VALUES (?, 1, ?, ?)
    ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END, operation_id = excluded.operation_id
    WHERE expires_at <= ? OR attempts < ${SIGNUPS_PER_HOUR} RETURNING attempts`)
    .bind(key, now + 3_600_000, crypto.randomUUID(), now, now, now).first();
  return allowed ? null : "Bạn đã gửi nhiều yêu cầu tạo tài khoản. Hãy thử lại sau một giờ.";
}
