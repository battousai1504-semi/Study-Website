import { createSession, type AppRole } from "@/db/authz";
import { verifyPassword } from "@/db/password";
import { getDatabase } from "@/db/runtime";
import { checkLoginLimit } from "@/lib/login-limits";
import { readBody } from "@/lib/admin-workflows";
import { databaseQuotaResponse } from "@/lib/database-errors";

type LoginUser = {
  id: string;
  username: string;
  displayName: string;
  role: AppRole;
  passwordHash: string | null;
  passwordSalt: string | null;
  mustChangePassword: number;
  isActive: number;
};

async function findUser(db: ReturnType<typeof getDatabase>, username: string) {
  return db.prepare(`
    SELECT id, username, display_name AS displayName, role, password_hash AS passwordHash,
           password_salt AS passwordSalt, must_change_password AS mustChangePassword, is_active AS isActive
    FROM users WHERE username = ?
  `).bind(username).first<LoginUser>();
}

export async function POST(request: Request) {
  try {
    const body = await readBody(request) as { username?: string; password?: string; role?: AppRole };
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    if (!username || username.length > 80 || typeof body.password !== "string" || !body.password || body.password.length > 1024) {
      return Response.json({ error: "Vui lòng nhập đầy đủ tài khoản và mật khẩu." }, { status: 400 });
    }
    const db = getDatabase();
    const retry = await checkLoginLimit(db, request, username);
    if (retry) return Response.json({ error: `Bạn đã thử đăng nhập nhiều lần. Thử lại sau ${Math.ceil(retry / 60)} phút.`, code: "LOGIN_RATE_LIMIT" }, { status: 429, headers: { "Retry-After": String(retry), "Cache-Control": "no-store" } });
    const user = await findUser(db, username);
    // Use the same password derivation for unknown users to reduce account-enumeration timing differences.
    const valid = await verifyPassword(body.password, user?.passwordSalt ?? "AAAAAAAAAAAAAAAAAAAAAA==", user?.passwordHash ?? "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
    if (!user || !valid || !user.isActive) {
      return Response.json({ error: "Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản không khả dụng." }, { status: 401 });
    }
    const cookie = await createSession(request, db, user.id);
    return Response.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        mustChangePassword: Boolean(user.mustChangePassword),
      },
    }, { headers: { "set-cookie": cookie } });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể đăng nhập lúc này." }, { status: 500 });
  }
}
