import type { D1DatabaseLike } from "@/db/runtime";
import { hashSessionToken } from "@/db/password";
export async function checkLoginLimit(db: D1DatabaseLike, request: Request, username: string) {
  const ip = request.headers.get("cf-connecting-ip") ?? "local-or-unknown", now = Date.now(), expires = now + 600_000, op = crypto.randomUUID();
  const [ipKey, pairKey] = await Promise.all([hashSessionToken(`login-ip:${ip}`), hashSessionToken(`login-pair:${ip}:${username}`)]);
  // Claim the IP bucket first. A blocked IP cannot create new username buckets or amplify D1 writes.
  const result = await db.batch([
    db.prepare(`INSERT INTO login_rate_limits (key, attempts, expires_at, operation_id) VALUES (?, 1, ?, ?)
      ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END, operation_id = excluded.operation_id
      WHERE expires_at <= ? OR attempts < 40 RETURNING attempts`).bind(ipKey, expires, op, now, now, now),
    db.prepare(`INSERT INTO login_rate_limits (key, attempts, expires_at, operation_id) SELECT ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM login_rate_limits WHERE key = ? AND operation_id = ?)
      ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END, operation_id = excluded.operation_id
      WHERE expires_at <= ? OR attempts < 10 RETURNING attempts`).bind(pairKey, expires, op, ipKey, op, now, now, now),
  ]) as { results?: { attempts: number }[] }[];
  if (result.some((r) => !r.results?.length)) {
    const blocked = await db.prepare("SELECT MAX(expires_at) AS until FROM login_rate_limits WHERE key IN (?, ?)").bind(ipKey, pairKey).first<{ until: number }>();
    return Math.max(1, Math.ceil(((blocked?.until ?? expires) - now) / 1000));
  }
  // Bounded expiry cleanup; never sweep the entire table on a login.
  await db.prepare("DELETE FROM login_rate_limits WHERE key IN (SELECT key FROM login_rate_limits WHERE expires_at <= ? ORDER BY expires_at LIMIT 20)").bind(now).run();
  return 0;
}
