import { databaseQuotaResponse } from "@/lib/database-errors";
import { readBody } from "@/lib/admin-workflows";
import { requireAdmin } from "@/db/authz";

export async function GET(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const url = new URL(request.url);
    const courseId = Number(url.searchParams.get("courseId"));
    if (!courseId) return Response.json({ error: "Thiếu courseId." }, { status: 400 });

    const flashcards = await db.prepare("SELECT id, front, back, status, position FROM course_flashcards WHERE course_id = ? ORDER BY position ASC, id ASC")
      .bind(courseId).all();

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
    const { db } = await requireAdmin(request);
    const body = await readBody(request, 300_000) as { 
      courseId?: number; 
      flashcards?: Array<{ front: string; back: string }>;
      action?: "delete" | "status" | "edit" | "reorder" | "create";
      flashcardId?: number;
      front?: string;
      back?: string;
      status?: "draft" | "published";
      reorderedIds?: number[];
    };

    const now = new Date().toISOString();

    if (body.action === "delete" && body.flashcardId) {
      await db.prepare("DELETE FROM course_flashcards WHERE id = ?").bind(body.flashcardId).run();
      return Response.json({ ok: true });
    }

    if (body.action === "status" && body.flashcardId && body.status) {
      await db.prepare("UPDATE course_flashcards SET status = ?, updated_at = ? WHERE id = ?")
        .bind(body.status, now, body.flashcardId).run();
      return Response.json({ ok: true });
    }

    if (body.action === "edit" && body.flashcardId) {
      const front = String(body.front ?? "").trim();
      const back = String(body.back ?? "").trim();
      if (!front || !back) {
        return Response.json({ error: "Mặt trước và mặt sau không được để trống." }, { status: 400 });
      }
      await db.prepare(`
        UPDATE course_flashcards
        SET front = ?, back = ?, status = COALESCE(?, status), updated_at = ?
        WHERE id = ?
      `).bind(front, back, body.status ?? null, now, body.flashcardId).run();
      return Response.json({ ok: true });
    }

    if (body.action === "reorder" && Array.isArray(body.reorderedIds)) {
      const ids = body.reorderedIds.map(Number).filter(id => Number.isInteger(id) && id > 0);
      if (ids.length) {
        await db.batch(ids.map((id, index) => 
          db.prepare("UPDATE course_flashcards SET position = ?, updated_at = ? WHERE id = ?").bind(index, now, id)
        ));
      }
      return Response.json({ ok: true });
    }

    if (body.action === "create" && body.courseId) {
      const front = String(body.front ?? "").trim();
      const back = String(body.back ?? "").trim();
      if (!front || !back) {
        return Response.json({ error: "Mặt trước và mặt sau không được để trống." }, { status: 400 });
      }
      const created = await db.prepare(`
        INSERT INTO course_flashcards (course_id, front, back, status, position, created_at, updated_at)
        VALUES (?, ?, ?, ?, COALESCE((SELECT MAX(position) + 1 FROM course_flashcards WHERE course_id = ?), 0), ?, ?)
        RETURNING id
      `).bind(body.courseId, front, back, body.status ?? "published", body.courseId, now, now).first<{ id: number }>();
      return Response.json({ ok: true, id: created?.id });
    }

    if (!body.courseId || !Array.isArray(body.flashcards) || body.flashcards.length === 0) {
      return Response.json({ error: "Dữ liệu flashcard không hợp lệ." }, { status: 400 });
    }
    
    // Batch insert
    const stmts = body.flashcards.map((fc, index) => 
      db.prepare(`
        INSERT INTO course_flashcards (course_id, front, back, status, position, created_at, updated_at)
        VALUES (?, ?, ?, 'published', COALESCE((SELECT MAX(position) + 1 FROM course_flashcards WHERE course_id = ?), 0) + ?, ?, ?)
      `).bind(body.courseId, fc.front, fc.back, body.courseId, index, now, now)
    );

    await db.batch(stmts);

    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể lưu flashcard." }, { status: 500 });
  }
}
