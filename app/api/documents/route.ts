import { requireReadyUser } from "@/db/authz";
import { getDocumentBucket } from "@/db/runtime";

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return Response.json({ error: "Thiếu mã tài liệu." }, { status: 400 });
    const document = await db.prepare(`
      SELECT d.object_key AS objectKey, d.name, d.content_type AS contentType, c.status
      FROM documents d JOIN courses c ON c.id = d.course_id WHERE d.id = ?
    `).bind(id).first<{ objectKey: string; name: string; contentType: string; status: "draft" | "published" }>();
    if (!document || (user.role === "learner" && document.status !== "published")) {
      return Response.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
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
    console.error(error);
    return Response.json({ error: "Không thể mở tài liệu." }, { status: 500 });
  }
}
