import { requireAdmin } from "@/db/authz";
import { getDocumentBucket } from "@/db/runtime";

export async function POST(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const bucket = getDocumentBucket();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.type !== "application/pdf") return Response.json({ error: "Chỉ chấp nhận tệp PDF." }, { status: 400 });
    if (file.size > 20 * 1024 * 1024) return Response.json({ error: "Tệp vượt quá giới hạn 20 MB." }, { status: 413 });
    const id = crypto.randomUUID();
    const objectKey = `documents/${id}.pdf`;
    const createdAt = new Date().toISOString();
    await bucket.put(objectKey, await file.arrayBuffer(), { httpMetadata: { contentType: "application/pdf" } });
    await db.prepare("INSERT INTO documents (id, object_key, name, size, content_type, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, objectKey, file.name, file.size, file.type, createdAt).run();
    return Response.json({ id, name: file.name, size: file.size, createdAt: new Date(createdAt).toLocaleDateString("vi-VN") });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Không thể tải tài liệu lên." }, { status: 500 });
  }
}
