import { requireReadyUser } from "@/db/authz";
import { BANK_ITEM_REPORTED, isId, PRACTICE_BANK_ITEM, requireVisibleCourse } from "@/db/access";
import { failure, privateJson as json, readBody } from "@/lib/admin-workflows";
import { createPracticeQuiz } from "@/lib/practice-quiz";
import { normalizePrompt } from "@/lib/wrong-questions";

/** How many questions a new practice quiz can draw from, per chapter (null: no chapter). */
export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const course = await requireVisibleCourse(db, user.id, Number(new URL(request.url).searchParams.get("courseId")));
    const chapters = await db.prepare(`SELECT b.chapter_id AS chapterId, COUNT(*) AS questionCount FROM question_bank_items b JOIN courses c ON c.id = b.course_id
      WHERE b.course_id = ? AND ${PRACTICE_BANK_ITEM} AND NOT ${BANK_ITEM_REPORTED} GROUP BY b.chapter_id`)
      .bind(course.id, user.id).all<{ chapterId: number | null; questionCount: number }>();
    return json({ chapters: chapters.results });
  } catch (error) { return failure(error, "Không thể đếm số câu để luyện."); }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request);
    const course = await requireVisibleCourse(db, user.id, body.courseId);
    const questionCount = Math.max(1, Math.min(200, Math.floor(Number(body.questionCount) || 20)));
    const durationMinutes = Math.max(0, Math.min(180, Math.floor(Number(body.durationMinutes) || 0)));
    const chapterIds = [...new Set((Array.isArray(body.chapterIds) ? body.chapterIds : []).map(Number).filter(isId))].slice(0, 50);
    if (chapterIds.length) {
      const valid = await db.prepare("SELECT COUNT(*) AS total FROM chapters WHERE course_id = ? AND id IN (SELECT value FROM json_each(?))")
        .bind(course.id, JSON.stringify(chapterIds)).first<{ total: number }>();
      if (Number(valid?.total ?? 0) !== chapterIds.length) return json({ error: "Có chương không thuộc khóa học này." }, 400);
    }
    const found = await db.prepare(`SELECT b.id, b.prompt FROM question_bank_items b JOIN courses c ON c.id = b.course_id
      WHERE b.course_id = ? AND ${PRACTICE_BANK_ITEM} AND NOT ${BANK_ITEM_REPORTED}
      ${chapterIds.length ? "AND b.chapter_id IN (SELECT value FROM json_each(?))" : ""} ORDER BY RANDOM()`)
      .bind(course.id, user.id, ...(chapterIds.length ? [JSON.stringify(chapterIds)] : [])).all<{ id: number; prompt: string }>();
    // Importing the same PDF twice leaves equal questions in the bank; ask each once.
    const byPrompt = new Map(found.results.map((item) => [normalizePrompt(item.prompt), item.id]));
    const items = [...byPrompt.values()].slice(0, questionCount).map((id) => ({ bankQuestionId: id }));
    if (!items.length) return json({ error: "Chưa có câu hỏi sẵn sàng trong phạm vi chương bạn chọn." }, 422);
    const quizId = await createPracticeQuiz(db, { userId: user.id, courseId: course.id, durationMinutes, title: `Luyện tập ${course.title} · ${items.length} câu`, items });
    return json({ quizId, questionCount: items.length });
  } catch (error) { return failure(error, "Không thể tạo đề luyện tập."); }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request);
    if (!isId(body.quizId)) return json({ error: "Quiz không hợp lệ." }, 400);
    const hidden = await db.prepare(`UPDATE course_quizzes SET is_archived = 1, updated_at = ?
      WHERE id = ? AND kind = 'practice' AND created_by = ? AND is_archived = 0 RETURNING id`)
      .bind(new Date().toISOString(), body.quizId, user.id).first();
    return hidden ? json({ success: true }) : json({ error: "Không tìm thấy đề luyện tập của bạn." }, 404);
  } catch (error) { return failure(error, "Không thể xóa đề luyện tập."); }
}
