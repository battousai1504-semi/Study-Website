import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";
import { getDocumentBucket } from "@/db/runtime";

export async function POST(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as {
      courseId?: number;
      name?: string;
      contentType?: string;
      base64?: string;
      isVisibleToLearners?: boolean;
    };
    const courseId = Number(body.courseId);
    if (!courseId) return Response.json({ error: "Vui lòng chọn khóa học." }, { status: 400 });
    const course = await db.prepare("SELECT id FROM courses WHERE id = ?").bind(courseId).first();
    if (!course) return Response.json({ error: "Không tìm thấy khóa học." }, { status: 404 });
    if (!body.name?.trim() || body.contentType !== "application/pdf" || !body.base64) {
      return Response.json({ error: "Chỉ chấp nhận tệp PDF." }, { status: 400 });
    }
    let bytes: Uint8Array;
    try {
      const binary = atob(body.base64);
      bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } catch {
      return Response.json({ error: "Dữ liệu PDF không hợp lệ." }, { status: 400 });
    }
    if (bytes.byteLength > 20 * 1024 * 1024) {
      return Response.json({ error: "Tệp vượt quá giới hạn 20 MB." }, { status: 413 });
    }
    const id = crypto.randomUUID();
    const objectKey = `courses/${courseId}/documents/${id}.pdf`;
    const createdAt = new Date().toISOString();
    const fileBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(fileBuffer).set(bytes);
    await getDocumentBucket().put(objectKey, fileBuffer, {
      httpMetadata: { contentType: "application/pdf" },
    });
    try {
      await db.prepare(`
        INSERT INTO documents (id, course_id, object_key, name, size, content_type, is_visible_to_learners, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(id, courseId, objectKey, body.name.trim(), bytes.byteLength, body.contentType, body.isVisibleToLearners === false ? 0 : 1, createdAt).run();
    } catch (error) {
      await getDocumentBucket().delete(objectKey).catch(() => console.error("Unable to clean up unregistered PDF upload"));
      throw error;
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tải tài liệu lên." }, { status: 500 });
  }
}

// What deleting this PDF would affect. Source links on quizzes, bank sources and questions are
// cleared by the database (ON DELETE SET NULL), so the PDF cross-check is lost for them.
export async function GET(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return Response.json({ error: "Thiếu tài liệu cần kiểm tra." }, { status: 400 });
    const document = await db.prepare("SELECT id, name FROM documents WHERE id = ?").bind(id).first<{ id: string; name: string }>();
    if (!document) return Response.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
    const impact = await db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM course_quizzes q WHERE q.source_document_id = ? AND q.kind != 'practice') AS quizCount,
        (SELECT COUNT(*) FROM course_quizzes q WHERE q.source_document_id = ? AND q.kind != 'practice'
           AND EXISTS (SELECT 1 FROM course_quiz_attempts a WHERE a.quiz_id = q.id)) AS attemptedQuizCount,
        (SELECT COUNT(*) FROM question_bank_items b WHERE b.source_document_id = ?) AS bankCount
    `).bind(id, id, id).first<{ quizCount: number; attemptedQuizCount: number; bankCount: number }>();
    return Response.json({ name: document.name, quizCount: impact?.quizCount ?? 0, attemptedQuizCount: impact?.attemptedQuizCount ?? 0, bankCount: impact?.bankCount ?? 0 }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể kiểm tra tác động của tài liệu." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { id?: string; isVisibleToLearners?: boolean };
    if (!body.id || typeof body.isVisibleToLearners !== "boolean") {
      return Response.json({ error: "Thiếu tài liệu hoặc trạng thái hiển thị." }, { status: 400 });
    }
    const updated = await db.prepare(`
      UPDATE documents SET is_visible_to_learners = ? WHERE id = ? RETURNING id
    `).bind(body.isVisibleToLearners ? 1 : 0, body.id).first();
    if (!updated) return Response.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể đổi trạng thái tài liệu." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { id?: string };
    if (!body.id) return Response.json({ error: "Thiếu tài liệu cần xóa." }, { status: 400 });
    const document = await db.prepare("SELECT object_key AS objectKey FROM documents WHERE id = ?")
      .bind(body.id).first<{ objectKey: string }>();
    if (!document) return Response.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
    await db.prepare("DELETE FROM documents WHERE id = ?").bind(body.id).run();
    await getDocumentBucket().delete(document.objectKey)
      .catch(() => console.error("Unable to clean up deleted document file"));
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể xóa tài liệu." }, { status: 500 });
  }
}
