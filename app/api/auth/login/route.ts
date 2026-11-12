import { createSession, type AppRole } from "@/db/authz";
import { verifyPassword } from "@/db/password";
import { getDatabase } from "@/db/runtime";
import { DEFAULT_ADMIN_USERNAME, ensureDefaultAdmin } from "@/db/setup";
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
    const body = await request.json() as { username?: string; password?: string; role?: AppRole };
    const username = body.username?.trim().toLowerCase() ?? "";
    if (!username || !body.password || !["admin", "learner"].includes(body.role ?? "")) {
      return Response.json({ error: "Vui lòng nhập đầy đủ tài khoản và mật khẩu." }, { status: 400 });
    }
    const db = getDatabase();
    let user = await findUser(db, username);
    if (!user && username === DEFAULT_ADMIN_USERNAME && body.role === "admin") {
      await ensureDefaultAdmin(db);
      user = await findUser(db, username);
    }
    const valid = user?.passwordHash && user.passwordSalt
      ? await verifyPassword(body.password, user.passwordSalt, user.passwordHash)
      : false;
    if (!user || !valid || !user.isActive || user.role !== body.role) {
      return Response.json({ error: "Tài khoản, mật khẩu hoặc vai trò không chính xác." }, { status: 401 });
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
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể đăng nhập lúc này." }, { status: 500 });
  }
}
