import { requireReadyUser } from "@/db/authz";
import { COURSE_VISIBLE, courseVisibleArgs } from "@/db/access";
import { getDocumentBucket } from "@/db/runtime";
import { failure, privateJson as json } from "@/lib/admin-workflows";

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return json({ error: "Thiếu mã tài liệu." }, 400);
    // The owner may read documents of an archived course; others need the course shared and the document not kept private.
    const document = await db.prepare(`SELECT d.object_key AS objectKey, d.name, d.content_type AS contentType
      FROM documents d JOIN courses c ON c.id = d.course_id
      WHERE d.id = ? AND (c.created_by = ? OR (d.is_visible_to_learners = 1 AND ${COURSE_VISIBLE}))`)
      .bind(id, user.id, ...courseVisibleArgs(user.id)).first<{ objectKey: string; name: string; contentType: string }>();
    if (!document) return json({ error: "Tài liệu không tồn tại hoặc không được chia sẻ với bạn." }, 404);
    const object = await getDocumentBucket().get(document.objectKey);
    if (!object) return json({ error: "Tệp tài liệu không còn tồn tại." }, 404);
    return new Response(await object.arrayBuffer(), {
      headers: {
        "content-type": document.contentType,
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(document.name)}`,
        "cache-control": "private, max-age=300",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) { return failure(error, "Không thể mở tài liệu."); }
}
