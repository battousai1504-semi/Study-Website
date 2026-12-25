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
  approval: "approved" | "pending" | "rejected";
};

async function findUser(db: ReturnType<typeof getDatabase>, username: string) {
  return db.prepare(`
    SELECT id, username, display_name AS displayName, role, password_hash AS passwordHash,
           password_salt AS passwordSalt, must_change_password AS mustChangePassword, is_active AS isActive, approval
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
    if (!user || !valid) return Response.json({ error: "Tên đăng nhập hoặc mật khẩu không đúng." }, { status: 401 });
    // The reason is given only to someone who knows the password.
    if (user.approval === "pending") return Response.json({ error: "Tài khoản của bạn đang chờ chủ web duyệt.", code: "ACCOUNT_PENDING" }, { status: 403 });
    if (user.approval === "rejected") return Response.json({ error: "Yêu cầu tạo tài khoản này không được duyệt.", code: "ACCOUNT_REJECTED" }, { status: 403 });
    if (!user.isActive) return Response.json({ error: "Tài khoản của bạn đang bị khóa. Hãy liên hệ chủ web.", code: "ACCOUNT_LOCKED" }, { status: 403 });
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
