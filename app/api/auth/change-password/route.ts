import { databaseQuotaResponse } from "@/lib/database-errors";
import { currentSessionHash, requireUser } from "@/db/authz";
import { readBody } from "@/lib/admin-workflows";
import { checkLoginLimit, tooManyAttempts } from "@/lib/login-limits";
import { hashPassword, validatePassword, verifyPassword } from "@/db/password";

export async function POST(request: Request) {
  try {
    const { db, user } = await requireUser(request);
    const body = await readBody(request);
    if (typeof body.currentPassword !== "string" || typeof body.newPassword !== "string" || !body.currentPassword || !body.newPassword || body.currentPassword.length > 1024) {
      return Response.json({ error: "Vui lòng nhập đầy đủ mật khẩu." }, { status: 400 });
    }
    const validation = validatePassword(body.newPassword);
    if (validation) return Response.json({ error: validation }, { status: 400 });
    if (body.currentPassword === body.newPassword) {
      return Response.json({ error: "Mật khẩu mới phải khác mật khẩu hiện tại." }, { status: 400 });
    }
    const stored = await db.prepare(
      "SELECT password_hash AS passwordHash, password_salt AS passwordSalt FROM users WHERE id = ?",
    ).bind(user.id).first<{ passwordHash: string | null; passwordSalt: string | null }>();
    if (stored && !stored.passwordHash) return Response.json({ error: "Tài khoản này đăng nhập bằng Google nên không có mật khẩu riêng." }, { status: 409 });
    // Someone at a signed-in computer must not be able to guess the password here instead.
    const limit = await checkLoginLimit(db, request, user.username);
    if (limit.retryAfter) return tooManyAttempts(limit.retryAfter);
    if (!stored || !await verifyPassword(body.currentPassword, stored.passwordSalt!, stored.passwordHash!)) {
      return Response.json({ error: "Mật khẩu hiện tại không chính xác." }, { status: 400 });
    }
    await limit.release();
    const password = await hashPassword(body.newPassword);
    await db.batch([
      db.prepare("UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0, updated_at = ? WHERE id = ?")
        .bind(password.hash, password.salt, new Date().toISOString(), user.id),
      // Whoever knew the old password must not stay signed in elsewhere.
      db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(user.id, await currentSessionHash(request)),
    ]);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể đổi mật khẩu." }, { status: 500 });
  }
}
