import type { D1DatabaseLike } from "@/db/runtime";
import { hashSessionToken } from "@/db/password";

const WINDOW = 600_000;

/**
 * Count one password attempt before the password is checked, so parallel guesses cannot slip through.
 * Limits per 10 minutes: one address, one address on one account, and one account from everywhere.
 * Call `release` when the password was right: a whole class behind one Wi-Fi address must not lock itself out.
 */
export async function checkLoginLimit(db: D1DatabaseLike, request: Request, username: string) {
  const ip = request.headers.get("cf-connecting-ip") ?? "local-or-unknown", now = Date.now(), op = crypto.randomUUID();
  const names = [[`login-ip:${ip}`, 40], [`login-pair:${ip}:${username}`, 10], [`login-user:${username}`, 50]] as const;
  const buckets = await Promise.all(names.map(async ([name, limit]) => ({ key: await hashSessionToken(name), limit })));
  const keys = JSON.stringify(buckets.map((bucket) => bucket.key));
  // Each bucket is claimed only after the one before it. A blocked address cannot create new buckets or use up an account's attempts.
  const result = await db.batch(buckets.map(({ key, limit }, index) => db.prepare(`INSERT INTO login_rate_limits (key, attempts, expires_at, operation_id)
      SELECT ?, 1, ?, ? WHERE ${index ? "EXISTS (SELECT 1 FROM login_rate_limits WHERE key = ? AND operation_id = ?)" : "1"}
      ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END, operation_id = excluded.operation_id
      WHERE expires_at <= ? OR attempts < ? RETURNING attempts`)
    .bind(key, now + WINDOW, op, ...(index ? [buckets[index - 1].key, op] : []), now, now, now, limit))) as { results?: { attempts: number }[] }[];
  if (result.some((r) => !r.results?.length)) {
    const blocked = await db.prepare("SELECT MAX(expires_at) AS until FROM login_rate_limits WHERE key IN (SELECT value FROM json_each(?))").bind(keys).first<{ until: number }>();
    return { retryAfter: Math.max(1, Math.ceil(((blocked?.until ?? now + WINDOW) - now) / 1000)), release: async () => {} };
  }
  // Bounded expiry cleanup; never sweep the entire table on a login.
  await db.prepare("DELETE FROM login_rate_limits WHERE key IN (SELECT key FROM login_rate_limits WHERE expires_at <= ? ORDER BY expires_at LIMIT 20)").bind(now).run();
  return { retryAfter: 0, release: async () => { await db.prepare("UPDATE login_rate_limits SET attempts = attempts - 1 WHERE attempts > 0 AND key IN (SELECT value FROM json_each(?))").bind(keys).run(); } };
}

export const tooManyAttempts = (retryAfter: number) => Response.json({ error: `Bạn đã nhập sai mật khẩu nhiều lần. Thử lại sau ${Math.ceil(retryAfter / 60)} phút.`, code: "LOGIN_RATE_LIMIT" },
  { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } });
