import { requireAdmin } from "@/db/authz";
import { hashPassword, validatePassword } from "@/db/password";

function normalizedUsername(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function validateUsername(username: string) {
  return /^[a-z0-9._-]{4,32}$/.test(username)
    ? null
    : "Tên đăng nhập cần 4–32 ký tự, chỉ gồm chữ thường, số, dấu chấm, gạch ngang hoặc gạch dưới.";
}

export async function POST(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { username?: string; displayName?: string; password?: string };
    const username = normalizedUsername(body.username);
    const displayName = body.displayName?.trim() ?? "";
    const usernameError = validateUsername(username);
    const passwordError = validatePassword(body.password ?? "");
    if (usernameError || passwordError || !displayName) {
      return Response.json({ error: usernameError ?? passwordError ?? "Vui lòng nhập tên học viên." }, { status: 400 });
    }
    const exists = await db.prepare("SELECT id FROM users WHERE username = ?").bind(username).first();
    if (exists) return Response.json({ error: "Tên đăng nhập này đã được sử dụng." }, { status: 409 });
    const password = await hashPassword(body.password!);
    const now = new Date().toISOString();
    await db.prepare(`
      INSERT INTO users (id, email, username, display_name, role, password_hash, password_salt,
                         must_change_password, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'learner', ?, ?, 1, 1, ?, ?)
    `).bind(
      crypto.randomUUID(),
      `${username}@studyflow.local`,
      username,
      displayName,
      password.hash,
      password.salt,
      now,
      now,
    ).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể tạo tài khoản học viên." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as {
      userId?: string;
      username?: string;
      displayName?: string;
      password?: string;
      isActive?: boolean;
    };
    if (!body.userId) return Response.json({ error: "Thiếu học viên cần cập nhật." }, { status: 400 });
    const learner = await db.prepare("SELECT id FROM users WHERE id = ? AND role = 'learner'")
      .bind(body.userId).first();
    if (!learner) return Response.json({ error: "Không tìm thấy học viên." }, { status: 404 });

    if (body.username !== undefined) {
      const username = normalizedUsername(body.username);
      const validation = validateUsername(username);
      if (validation) return Response.json({ error: validation }, { status: 400 });
      const exists = await db.prepare("SELECT id FROM users WHERE username = ? AND id != ?")
        .bind(username, body.userId).first();
      if (exists) return Response.json({ error: "Tên đăng nhập này đã được sử dụng." }, { status: 409 });
      await db.prepare("UPDATE users SET username = ?, email = ?, updated_at = ? WHERE id = ?")
        .bind(username, `${username}@studyflow.local`, new Date().toISOString(), body.userId).run();
    }
    if (body.displayName?.trim()) {
      await db.prepare("UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?")
        .bind(body.displayName.trim(), new Date().toISOString(), body.userId).run();
    }
    if (body.password) {
      const validation = validatePassword(body.password);
      if (validation) return Response.json({ error: validation }, { status: 400 });
      const password = await hashPassword(body.password);
      await db.prepare(`
        UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1,
                         updated_at = ? WHERE id = ?
      `).bind(password.hash, password.salt, new Date().toISOString(), body.userId).run();
      await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(body.userId).run();
    }
    if (typeof body.isActive === "boolean") {
      await db.prepare("UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?")
        .bind(body.isActive ? 1 : 0, new Date().toISOString(), body.userId).run();
      if (!body.isActive) await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(body.userId).run();
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể cập nhật học viên." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { userId?: string };
    if (!body.userId) return Response.json({ error: "Thiếu học viên cần xóa." }, { status: 400 });
    await db.prepare("DELETE FROM users WHERE id = ? AND role = 'learner'").bind(body.userId).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể xóa học viên." }, { status: 500 });
  }
}
