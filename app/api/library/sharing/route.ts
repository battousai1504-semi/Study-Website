import { requireReadyUser } from "@/db/authz";
import { playableQuestion, requireOwnedCourse } from "@/db/access";
import { audit, failure, privateJson as json, readBody } from "@/lib/admin-workflows";

const MODES = ["private", "selected", "everyone"];

/** Who can open this course, plus the people it could be shared with. Only names leave the server. */
export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const course = await requireOwnedCourse(db, user.id, Number(new URL(request.url).searchParams.get("courseId")));
    const [people, hidden] = await Promise.all([
      db.prepare(`SELECT u.id, u.display_name AS displayName, EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = ? AND e.user_id = u.id) AS selected
        FROM users u WHERE u.id != ? AND u.username IS NOT NULL AND u.is_active = 1 AND u.approval = 'approved' ORDER BY u.display_name, u.id`)
        .bind(course.id, user.id).all<{ id: string; displayName: string; selected: number }>(),
      db.prepare("SELECT COUNT(*) AS total FROM course_quizzes WHERE course_id = ? AND kind != 'practice' AND is_archived = 0 AND status = 'draft'").bind(course.id).first<{ total: number }>(),
    ]);
    return json({ sharing: course.sharing, hiddenQuizCount: Number(hidden?.total ?? 0), people: people.results.map((person) => ({ ...person, selected: Boolean(person.selected) })) });
  } catch (error) { return failure(error, "Không tải được danh sách chia sẻ."); }
}

export async function PUT(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request);
    const course = await requireOwnedCourse(db, user.id, body.courseId);
    const sharing = String(body.sharing), userIds = [...new Set(Array.isArray(body.userIds) ? body.userIds.map(String) : [])];
    if (!MODES.includes(sharing) || userIds.length > 500) return json({ error: "Chế độ chia sẻ không hợp lệ." }, 400);
    if (sharing === "selected" && !userIds.length) return json({ error: "Chọn ít nhất một bạn, hoặc chuyển sang \"Chỉ mình tôi\"." }, 400);
    const now = new Date().toISOString(), chosen = JSON.stringify(userIds);
    await db.batch([
      db.prepare("UPDATE courses SET sharing = ?, status = ?, updated_at = ? WHERE id = ?").bind(sharing, sharing === "private" ? "draft" : "published", now, course.id),
      // The chosen list is kept when switching to another mode, so switching back does not lose it.
      ...(sharing === "selected" ? [
        db.prepare("DELETE FROM enrollments WHERE course_id = ? AND user_id NOT IN (SELECT value FROM json_each(?))").bind(course.id, chosen),
        db.prepare(`INSERT INTO enrollments (user_id, course_id, enrolled_at) SELECT u.id, ?, ? FROM users u
          WHERE u.id IN (SELECT value FROM json_each(?)) AND u.id != ? AND u.is_active = 1 AND u.approval = 'approved' ON CONFLICT(user_id, course_id) DO NOTHING`).bind(course.id, now, chosen, user.id),
      ] : []),
      ...(sharing !== "private" && body.showAllQuizzes === true ? [db.prepare(`UPDATE course_quizzes SET status = 'published', updated_at = ?
        WHERE course_id = ? AND kind != 'practice' AND is_archived = 0 AND status = 'draft' AND EXISTS (SELECT 1 FROM course_questions cq WHERE cq.quiz_id = course_quizzes.id AND ${playableQuestion("cq")})`).bind(now, course.id)] : []),
      audit(db, user.id, `course.share.${sharing}`, "course", course.id),
    ]);
    return json({ ok: true, sharing });
  } catch (error) { return failure(error, "Chưa lưu được chế độ chia sẻ."); }
}
