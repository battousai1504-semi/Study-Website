import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";
import { getDocumentBucket } from "@/db/runtime";

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return Response.json({ error: "Thiếu mã tài liệu." }, { status: 400 });
    const document = await db.prepare(`
      SELECT d.object_key AS objectKey, d.name, d.content_type AS contentType,
             d.is_visible_to_learners AS isVisibleToLearners, d.course_id AS courseId, c.status, EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id) AS isArchived
      FROM documents d JOIN courses c ON c.id = d.course_id WHERE d.id = ?
    `).bind(id).first<{ objectKey: string; name: string; contentType: string; isVisibleToLearners: number; courseId: number; status: "draft" | "published"; isArchived: number }>();
    if (!document) {
      return Response.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
    }
    if (user.role === "learner") {
      const access = await db.prepare(`
        SELECT 1 FROM enrollments
        WHERE user_id = ? AND course_id = ? AND (expires_at IS NULL OR expires_at > ?)
      `).bind(user.id, document.courseId, new Date().toISOString()).first();
      if (document.isArchived || document.status !== "published" || !document.isVisibleToLearners || !access) {
        return Response.json({ error: "Bạn không có quyền xem tài liệu này." }, { status: 403 });
      }
    }
    const object = await getDocumentBucket().get(document.objectKey);
    if (!object) return Response.json({ error: "Tệp tài liệu không còn tồn tại." }, { status: 404 });
    return new Response(await object.arrayBuffer(), {
      headers: {
        "content-type": document.contentType,
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(document.name)}`,
        "cache-control": "private, max-age=300",
      },
    });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể mở tài liệu." }, { status: 500 });
  }
}
