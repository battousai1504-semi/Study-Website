import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";
import { hashPassword } from "@/db/password";
import { audit, privateJson as json, readBody, temporaryPassword } from "@/lib/admin-workflows";
const normalize = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";
const validUsername = (v: string) => /^[a-z0-9._-]{4,32}$/.test(v);
const validName = (v: unknown): v is string => typeof v === "string" && v.trim().length >= 2 && v.trim().length <= 80;
function failure(e: unknown, message: string) { return e instanceof Response ? e : databaseQuotaResponse(e) ?? json({ error: message }, 500); }
export async function POST(request: Request) {
  try {
    const { db, user } = await requireAdmin(request), body = await readBody(request);
    const username = normalize(body.username), displayName = body.displayName;
    if (!validUsername(username)) return json({ error: "Tên đăng nhập cần 4–32 ký tự: chữ thường, số, dấu chấm, gạch ngang hoặc gạch dưới." }, 400);
    if (!validName(displayName)) return json({ error: "Tên hiển thị cần 2–80 ký tự." }, 400);
    if (await db.prepare("SELECT id FROM users WHERE username = ?").bind(username).first()) return json({ error: "Tên đăng nhập đã được sử dụng." }, 409);
    const plain = temporaryPassword(), password = await hashPassword(plain), id = crypto.randomUUID(), now = new Date().toISOString();
    await db.batch([
      db.prepare(`INSERT INTO users (id, email, username, display_name, role, password_hash, password_salt, must_change_password, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'learner', ?, ?, 1, 1, ?, ?)`)
        .bind(id, `${username}@studyflow.local`, username, displayName.trim(), password.hash, password.salt, now, now),
      audit(db, user.id, "learner.create", "learner", id),
    ]);
    return json({ ok: true, userId: id, username, temporaryPassword: plain });
  } catch (e) { return failure(e, "Không thể tạo học viên. Hãy thử lại."); }
}
export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireAdmin(request), body = await readBody(request);
    if (typeof body.userId !== "string") return json({ error: "Thiếu học viên." }, 400);
    const learner = await db.prepare("SELECT id, username FROM users WHERE id = ? AND role = 'learner'").bind(body.userId).first<{ id: string; username: string }>();
    if (!learner) return json({ error: "Không tìm thấy học viên." }, 404);
    const statements = [], now = new Date().toISOString();
    let plain: string | undefined;
    if (body.action === "reset-password") {
      plain = temporaryPassword(); const password = await hashPassword(plain);
      statements.push(db.prepare("UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1, updated_at = ? WHERE id = ?").bind(password.hash, password.salt, now, learner.id));
      statements.push(db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(learner.id));
    } else if (body.action === "set-active") {
      if (typeof body.isActive !== "boolean") return json({ error: "Trạng thái không hợp lệ." }, 400);
      statements.push(db.prepare("UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?").bind(body.isActive ? 1 : 0, now, learner.id));
      if (!body.isActive) statements.push(db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(learner.id));
    } else {
      if (body.action || body.resetPassword || body.isActive !== undefined) return json({ error: "Dùng thao tác đặt lại mật khẩu hoặc khóa/mở riêng." }, 400);
      const username = normalize(body.username);
      if (!validUsername(username) || !validName(body.displayName)) return json({ error: "Kiểm tra tên hiển thị (2–80) và tên đăng nhập (4–32 ký tự)." }, 400);
      if (await db.prepare("SELECT id FROM users WHERE username = ? AND id != ?").bind(username, learner.id).first()) return json({ error: "Tên đăng nhập đã được sử dụng." }, 409);
      statements.push(db.prepare("UPDATE users SET username = ?, email = ?, display_name = ?, updated_at = ? WHERE id = ?").bind(username, `${username}@studyflow.local`, body.displayName.trim(), now, learner.id));
    }
    statements.push(audit(db, user.id, body.action === "reset-password" ? "learner.reset" : body.action === "set-active" ? body.isActive ? "learner.unlock" : "learner.lock" : "learner.update", "learner", learner.id));
    await db.batch(statements);
    return json({ ok: true, username: learner.username, ...(plain ? { temporaryPassword: plain } : {}) });
  } catch (e) { return failure(e, "Không thể cập nhật học viên. Hãy thử lại."); }
}
export async function DELETE(request: Request) {
  // Legacy callers must never cascade-delete a learner's attempts and reports.
  try {
    await requireAdmin(request);
    return json({ error: "Để giữ lịch sử học tập, hãy khóa tài khoản thay vì xóa vĩnh viễn." }, 409);
  } catch (e) { return failure(e, "Chưa hoàn tất thao tác."); }
}
