import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const url = new URL(request.url);
    const courseId = Number(url.searchParams.get("courseId"));
    if (!courseId) return Response.json({ error: "Thiếu courseId." }, { status: 400 });

    const access = await db.prepare(`SELECT 1 FROM courses c WHERE c.id = ? AND c.status = 'published'
      AND NOT EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id)
      AND EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.user_id = ? AND (e.expires_at IS NULL OR e.expires_at > ?))`)
      .bind(courseId, user.id, new Date().toISOString()).first();
    if (!access) return Response.json({ error: "Bạn không có quyền học khóa này hoặc quyền đã hết hạn." }, { status: 403 });

    // Lấy tất cả flashcard của khoá học (đã published), kèm thông tin review của user hiện tại
    const flashcards = await db.prepare(`
      SELECT 
        f.id, f.front, f.back, 
        r.next_review_at AS nextReviewAt,
        r.interval_days AS intervalDays,
        r.ease_factor AS easeFactor
      FROM course_flashcards f
      LEFT JOIN course_flashcard_reviews r ON f.id = r.flashcard_id AND r.user_id = ?
      WHERE f.course_id = ? AND f.status = 'published'
      ORDER BY r.next_review_at ASC, f.position ASC
    `).bind(user.id, courseId).all();

    return Response.json({ flashcards: flashcards.results });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể lấy danh sách flashcard." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await request.json() as {
      flashcardId: number;
      difficulty: "again" | "hard" | "good" | "easy";
    };

    if (!body.flashcardId || !body.difficulty) {
      return Response.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
    }

    if (!["again", "hard", "good", "easy"].includes(body.difficulty)) return Response.json({ error: "Đánh giá không hợp lệ." }, { status: 400 });
    const access = await db.prepare(`SELECT 1 FROM course_flashcards f JOIN courses c ON c.id = f.course_id
      WHERE f.id = ? AND f.status = 'published' AND c.status = 'published'
      AND NOT EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id)
      AND EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.user_id = ? AND (e.expires_at IS NULL OR e.expires_at > ?))`)
      .bind(body.flashcardId, user.id, new Date().toISOString()).first();
    if (!access) return Response.json({ error: "Bạn không còn quyền học thẻ này." }, { status: 403 });

    // Lấy trạng thái hiện tại
    const current = await db.prepare(`
      SELECT interval_days, ease_factor FROM course_flashcard_reviews 
      WHERE user_id = ? AND flashcard_id = ?
    `).bind(user.id, body.flashcardId).first<{ interval_days: number; ease_factor: number }>();

    let interval = current?.interval_days ?? 0;
    let ease = current?.ease_factor ?? 250;

    switch (body.difficulty) {
      case "again":
        interval = 0;
        ease = Math.max(130, ease - 20);
        break;
      case "hard":
        interval = Math.max(1, Math.round(interval * 1.2));
        ease = Math.max(130, ease - 15);
        break;
      case "good":
        interval = Math.max(1, Math.round((interval === 0 ? 1 : interval * (ease / 100))));
        break;
      case "easy":
        interval = Math.max(4, Math.round((interval === 0 ? 4 : interval * (ease / 100) * 1.3)));
        ease = ease + 15;
        break;
    }

    const now = new Date();
    const nextReviewAt = new Date(now.getTime() + interval * 24 * 60 * 60 * 1000).toISOString();
    const lastReviewedAt = now.toISOString();

    if (current) {
      await db.prepare(`
        UPDATE course_flashcard_reviews 
        SET difficulty = ?, next_review_at = ?, last_reviewed_at = ?, interval_days = ?, ease_factor = ?
        WHERE user_id = ? AND flashcard_id = ?
      `).bind(body.difficulty, nextReviewAt, lastReviewedAt, interval, ease, user.id, body.flashcardId).run();
    } else {
      await db.prepare(`
        INSERT INTO course_flashcard_reviews (user_id, flashcard_id, difficulty, next_review_at, last_reviewed_at, interval_days, ease_factor)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(user.id, body.flashcardId, body.difficulty, nextReviewAt, lastReviewedAt, interval, ease).run();
    }

    return Response.json({ ok: true, nextReviewAt, interval });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Lưu kết quả thất bại." }, { status: 500 });
  }
}
