import { hashPassword, validatePassword } from "@/db/password";
import { getDatabase, getGoogleCredentials } from "@/db/runtime";
import { normalizeUsername, signupBlocked, validName, validUsername } from "@/lib/accounts";
import { failure, privateJson as json, readBody } from "@/lib/admin-workflows";

/** Tells the login screen whether to offer Google sign-in. */
export async function GET() {
  return json({ google: Boolean(getGoogleCredentials()) });
}

/** Self sign-up. The account can do nothing until the site owner approves it. */
export async function POST(request: Request) {
  try {
    const body = await readBody(request), username = normalizeUsername(body.username);
    if (!validName(body.displayName)) return json({ error: "Tên của bạn cần 2–80 ký tự.", field: "displayName" }, 400);
    if (!validUsername(username)) return json({ error: "Tên đăng nhập cần 4–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.", field: "username" }, 400);
    if (typeof body.password !== "string" || body.password.length > 1024) return json({ error: "Mật khẩu không hợp lệ.", field: "password" }, 400);
    const weak = validatePassword(body.password);
    if (weak) return json({ error: weak, field: "password" }, 400);
    const db = getDatabase(), blocked = await signupBlocked(db, request);
    if (blocked) return json({ error: blocked }, 429);
    const password = await hashPassword(body.password), now = new Date().toISOString();
    const created = await db.prepare(`INSERT INTO users (id, email, username, display_name, role, password_hash, password_salt, must_change_password, is_active, approval, request_note, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'learner', ?, ?, 0, 1, 'pending', ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`)
      .bind(crypto.randomUUID(), `${username}@studyflow.local`, username, body.displayName.trim(), password.hash, password.salt, String(body.note ?? "").trim().slice(0, 300), now, now).first();
    if (!created) return json({ error: "Tên đăng nhập này đã có người dùng. Hãy chọn tên khác.", field: "username" }, 409);
    return json({ ok: true, status: "pending" });
  } catch (error) { return failure(error, "Chưa gửi được yêu cầu tạo tài khoản. Hãy thử lại."); }
}
