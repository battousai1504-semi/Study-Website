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
    await db.prepare(`
      INSERT INTO documents (id, course_id, object_key, name, size, content_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(id, courseId, objectKey, body.name.trim(), bytes.byteLength, body.contentType, createdAt).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể tải tài liệu lên." }, { status: 500 });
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
    await getDocumentBucket().delete(document.objectKey);
    await db.prepare("DELETE FROM documents WHERE id = ?").bind(body.id).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể xóa tài liệu." }, { status: 500 });
  }
}
