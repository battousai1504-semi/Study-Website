import { hashSessionToken } from "./password";
import { getDatabase, type D1DatabaseLike } from "./runtime";

export type AppRole = "admin" | "learner";
export type AppUser = {
  id: string;
  username: string;
  displayName: string;
  role: AppRole;
  mustChangePassword: boolean;
};

const COOKIE_NAME = "studyflow_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7;

function cookieValue(request: Request, name: string) {
  const cookie = request.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

function sessionCookie(request: Request, token: string, maxAge = SESSION_SECONDS) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function createSession(request: Request, db: D1DatabaseLike, userId: string) {
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const tokenHash = await hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString();
  await db.batch([
    db.prepare(
      "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), userId, tokenHash, expiresAt, now.toISOString()),
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now.toISOString()),
  ]);
  return sessionCookie(request, token);
}

export async function destroySession(request: Request) {
  const db = getDatabase();
  const token = cookieValue(request, COOKIE_NAME);
  if (token) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await hashSessionToken(token)).run();
  }
  return sessionCookie(request, "", 0);
}

/** Hash of the session making this request, so "sign out other devices" can keep it. */
export async function currentSessionHash(request: Request) {
  return hashSessionToken(cookieValue(request, COOKIE_NAME) ?? "");
}

export async function currentUser(request: Request): Promise<{ db: D1DatabaseLike; user: AppUser } | null> {
  const db = getDatabase();
  const token = cookieValue(request, COOKIE_NAME);
  if (!token) return null;
  const user = await db.prepare(`
    SELECT u.id, u.username, u.display_name AS displayName, u.role,
           u.must_change_password AS mustChangePassword
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1 AND u.approval = 'approved'
  `).bind(await hashSessionToken(token), new Date().toISOString()).first<{
    id: string;
    username: string;
    displayName: string;
    role: AppRole;
    mustChangePassword: number;
  }>();
  if (!user) return null;
  return { db, user: { ...user, mustChangePassword: Boolean(user.mustChangePassword) } };
}

function errorResponse(message: string, status: number, code?: string) {
  return new Response(JSON.stringify({ error: message, ...(code ? { code } : {}) }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export async function requireUser(request: Request) {
  const auth = await currentUser(request);
  if (auth) return auth;
  // A tab that was open when the account was locked deserves the real reason.
  const token = cookieValue(request, COOKIE_NAME);
  const locked = token && await getDatabase().prepare("SELECT 1 AS found FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND u.is_active = 0")
    .bind(await hashSessionToken(token)).first();
  if (locked) throw errorResponse("Tài khoản của bạn đang bị khóa. Hãy liên hệ chủ web.", 401, "ACCOUNT_LOCKED");
  throw errorResponse("Vui lòng đăng nhập để tiếp tục.", 401);
}

export async function requireReadyUser(request: Request) {
  const auth = await requireUser(request);
  if (auth.user.mustChangePassword) throw errorResponse("Bạn cần đổi mật khẩu trước khi tiếp tục.", 403);
  return auth;
}

export async function requireAdmin(request: Request) {
  const auth = await requireReadyUser(request);
  if (auth.user.role !== "admin") throw errorResponse("Bạn không có quyền quản trị.", 403);
  return auth;
}
