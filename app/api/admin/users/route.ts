import { requireAdmin } from "@/db/authz";
import { hashPassword } from "@/db/password";
import { normalizeUsername, validName, validUsername } from "@/lib/accounts";
import { audit, failure, privateJson as json, readBody, temporaryPassword } from "@/lib/admin-workflows";

type Member = { id: string; username: string; approval: "approved" | "pending" | "rejected"; hasGoogle: number };

/** The site owner sees only when someone last studied and how many quizzes they finished, never answers or scores. */
export async function GET(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const members = await db.prepare(`SELECT u.id, u.username, u.display_name AS displayName, u.must_change_password AS mustChangePassword, u.is_active AS isActive,
        u.approval, u.request_note AS requestNote, u.created_at AS createdAt, u.google_sub IS NOT NULL AS hasGoogle, CASE WHEN u.google_sub IS NOT NULL THEN u.email END AS email,
        (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.user_id = u.id) AS attemptCount,
        NULLIF(MAX(COALESCE((SELECT MAX(a.submitted_at) FROM course_quiz_attempts a WHERE a.user_id = u.id), ''),
          COALESCE((SELECT MAX(p.updated_at) FROM course_study_progress p WHERE p.user_id = u.id), ''),
          COALESCE((SELECT MAX(d.updated_at) FROM course_quiz_drafts d WHERE d.user_id = u.id), '')), '') AS lastStudyAt
      FROM users u WHERE u.role = 'learner' AND u.username IS NOT NULL ORDER BY u.created_at DESC, u.id`)
      .all<Record<string, unknown>>();
    return json({ members: members.results.map((member) => ({ ...member, mustChangePassword: Boolean(member.mustChangePassword), isActive: Boolean(member.isActive), hasGoogle: Boolean(member.hasGoogle) })) });
  } catch (error) { return failure(error, "Không tải được danh sách bạn học."); }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireAdmin(request), body = await readBody(request);
    const username = normalizeUsername(body.username);
    if (!validName(body.displayName)) return json({ error: "Tên hiển thị cần 2–80 ký tự." }, 400);
    if (!validUsername(username)) return json({ error: "Tên đăng nhập cần 4–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới." }, 400);
    if (await db.prepare("SELECT id FROM users WHERE username = ?").bind(username).first()) return json({ error: "Tên đăng nhập đã được sử dụng." }, 409);
    const plain = temporaryPassword(), password = await hashPassword(plain), id = crypto.randomUUID(), now = new Date().toISOString();
    await db.batch([
      db.prepare(`INSERT INTO users (id, email, username, display_name, role, password_hash, password_salt, must_change_password, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'learner', ?, ?, 1, 1, ?, ?)`).bind(id, `${username}@studyflow.local`, username, body.displayName.trim(), password.hash, password.salt, now, now),
      audit(db, user.id, "learner.create", "learner", id),
    ]);
    return json({ ok: true, userId: id, username, temporaryPassword: plain });
  } catch (error) { return failure(error, "Không thể tạo tài khoản. Hãy thử lại."); }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireAdmin(request), body = await readBody(request);
    const member = typeof body.userId === "string" ? await db.prepare("SELECT id, username, approval, google_sub IS NOT NULL AS hasGoogle FROM users WHERE id = ? AND role = 'learner'")
      .bind(body.userId).first<Member>() : null;
    if (!member) return json({ error: "Không tìm thấy tài khoản này." }, 404);
    const now = new Date().toISOString(), log = (action: string) => audit(db, user.id, action, "learner", member.id);
    if (body.action === "approve" || body.action === "reject") {
      if (body.action === "reject" && member.approval === "approved") return json({ error: "Tài khoản đã được duyệt. Hãy khóa tài khoản nếu không muốn cho dùng nữa." }, 409);
      await db.batch([
        db.prepare("UPDATE users SET approval = ?, updated_at = ? WHERE id = ?").bind(body.action === "approve" ? "approved" : "rejected", now, member.id),
        log(`learner.${body.action}`),
      ]);
      return json({ ok: true });
    }
    if (member.approval !== "approved") return json({ error: "Hãy duyệt tài khoản này trước." }, 409);
    if (body.action === "reset-password") {
      const plain = temporaryPassword(), password = await hashPassword(plain);
      await db.batch([
        db.prepare("UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1, updated_at = ? WHERE id = ?").bind(password.hash, password.salt, now, member.id),
        db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(member.id), log("learner.reset"),
      ]);
      return json({ ok: true, username: member.username, temporaryPassword: plain });
    }
    if (body.action === "set-active") {
      if (typeof body.isActive !== "boolean") return json({ error: "Trạng thái không hợp lệ." }, 400);
      // Sessions stay so an open tab can say why it stopped working; a locked session cannot read anything.
      await db.batch([db.prepare("UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?").bind(body.isActive ? 1 : 0, now, member.id), log(body.isActive ? "learner.unlock" : "learner.lock")]);
      return json({ ok: true });
    }
    if (body.action !== undefined) return json({ error: "Thao tác không hợp lệ." }, 400);
    const username = normalizeUsername(body.username);
    if (!validUsername(username) || !validName(body.displayName)) return json({ error: "Kiểm tra tên hiển thị (2–80 ký tự) và tên đăng nhập (4–32 ký tự)." }, 400);
    if (await db.prepare("SELECT id FROM users WHERE username = ? AND id != ?").bind(username, member.id).first()) return json({ error: "Tên đăng nhập đã được sử dụng." }, 409);
    await db.batch([
      db.prepare("UPDATE users SET username = ?, email = CASE WHEN google_sub IS NULL THEN ? ELSE email END, display_name = ?, updated_at = ? WHERE id = ?")
        .bind(username, `${username}@studyflow.local`, body.displayName.trim(), now, member.id), log("learner.update"),
    ]);
    return json({ ok: true });
  } catch (error) { return failure(error, "Không thể cập nhật tài khoản. Hãy thử lại."); }
}

/** Only accounts without any study history or content can be removed; the others are locked instead. */
export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireAdmin(request), body = await readBody(request);
    const id = typeof body.userId === "string" ? body.userId : "";
    const [removed] = await db.batch([
      db.prepare(`DELETE FROM users WHERE id = ? AND role = 'learner'
        AND NOT EXISTS (SELECT 1 FROM course_quiz_attempts WHERE user_id = users.id) AND NOT EXISTS (SELECT 1 FROM course_study_progress WHERE user_id = users.id)
        AND NOT EXISTS (SELECT 1 FROM course_quiz_drafts WHERE user_id = users.id) AND NOT EXISTS (SELECT 1 FROM course_question_reports WHERE user_id = users.id)
        AND NOT EXISTS (SELECT 1 FROM courses WHERE created_by = users.id) AND NOT EXISTS (SELECT 1 FROM quiz_import_jobs WHERE created_by = users.id) RETURNING id`).bind(id),
      db.prepare("INSERT INTO admin_audit_events (actor_id, action, entity_type, entity_id, created_at) SELECT ?, 'learner.delete', 'learner', ?, ? WHERE changes() > 0").bind(user.id, id, new Date().toISOString()),
    ]) as { results: unknown[] }[];
    return removed.results.length ? json({ ok: true }) : json({ error: "Tài khoản này đã có bài làm hoặc nội dung riêng nên không xóa được. Bạn có thể khóa tài khoản." }, 409);
  } catch (error) { return failure(error, "Chưa xóa được tài khoản."); }
}
