import { requireReadyUser } from "@/db/authz";
import { denied, requireOwnedCourse } from "@/db/access";
import { getDocumentBucket, type D1DatabaseLike } from "@/db/runtime";
import { failure, privateJson as json } from "@/lib/admin-workflows";
import { FRIEND_STORAGE_BYTES, MAX_PDF_BYTES } from "@/lib/limits";

async function ownedDocument(db: D1DatabaseLike, userId: string, id: unknown) {
  const document = typeof id === "string" && id ? await db.prepare(`SELECT d.id, d.name, d.object_key AS objectKey
    FROM documents d JOIN courses c ON c.id = d.course_id WHERE d.id = ? AND c.created_by = ?`)
    .bind(id, userId).first<{ id: string; name: string; objectKey: string }>() : null;
  return document ?? denied("Không tìm thấy tài liệu này trong các khóa của bạn.");
}

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const params = new URL(request.url).searchParams, name = (params.get("name") ?? "").trim().slice(0, 200);
    const course = await requireOwnedCourse(db, user.id, Number(params.get("courseId")));
    // R2 stores a stream only when its length is known in advance.
    const size = Number(request.headers.get("content-length"));
    if (!name || request.headers.get("content-type") !== "application/pdf") return json({ error: "Chỉ nhận tệp PDF. Hãy tải lại trang rồi thử lại." }, 400);
    if (!request.body || !(size > 0)) return json({ error: "Tệp PDF bị lỗi trong lúc gửi. Hãy thử lại." }, 400);
    if (size > MAX_PDF_BYTES) return json({ error: "Tệp vượt quá giới hạn 20 MB." }, 413);
    if (user.role !== "admin") {
      const used = await db.prepare("SELECT COALESCE(SUM(d.size), 0) AS total FROM documents d JOIN courses c ON c.id = d.course_id WHERE c.created_by = ?")
        .bind(user.id).first<{ total: number }>();
      if (Number(used?.total ?? 0) + size > FRIEND_STORAGE_BYTES) {
        return json({ error: `Bạn đã dùng ${Math.round(Number(used?.total ?? 0) / 1048576)} MB trong 300 MB. Hãy xóa bớt tài liệu cũ rồi tải lại.`, code: "STORAGE_LIMIT" }, 413);
      }
    }
    const id = crypto.randomUUID(), objectKey = `courses/${course.id}/documents/${id}.pdf`, bucket = getDocumentBucket();
    // Streamed straight to storage: holding the file here runs out of memory at about 10 MB.
    await bucket.put(objectKey, request.body, { httpMetadata: { contentType: "application/pdf" } });
    try {
      const start = await bucket.get(objectKey, { range: { offset: 0, length: 1024 } });
      if (!start || !new TextDecoder("latin1").decode(await start.arrayBuffer()).includes("%PDF-")) denied("Tệp này không phải PDF hợp lệ.", 400);
      await db.prepare(`INSERT INTO documents (id, course_id, object_key, name, size, content_type, is_visible_to_learners, created_at)
        VALUES (?, ?, ?, ?, ?, 'application/pdf', 1, ?)`)
        .bind(id, course.id, objectKey, name, size, new Date().toISOString()).run();
    } catch (error) {
      await bucket.delete(objectKey).catch(() => console.error("Unable to clean up unregistered PDF upload"));
      throw error;
    }
    return json({ ok: true, id });
  } catch (error) { return failure(error, "Không thể tải tài liệu lên."); }
}

/** What deleting this PDF would affect. Quizzes, questions and results stay; only their link to the page is lost. */
export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const document = await ownedDocument(db, user.id, new URL(request.url).searchParams.get("id"));
    const impact = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM course_quizzes q WHERE q.source_document_id = ? AND q.kind != 'practice' AND q.is_archived = 0) AS quizCount,
        (SELECT COUNT(*) FROM course_quizzes q WHERE q.source_document_id = ? AND q.kind != 'practice' AND q.is_archived = 0
          AND EXISTS (SELECT 1 FROM course_quiz_attempts a WHERE a.quiz_id = q.id)) AS attemptedQuizCount,
        (SELECT COUNT(*) FROM question_bank_items b WHERE b.source_document_id = ?) AS bankCount`)
      .bind(document.id, document.id, document.id).first<{ quizCount: number; attemptedQuizCount: number; bankCount: number }>();
    return json({ name: document.name, quizCount: impact?.quizCount ?? 0, attemptedQuizCount: impact?.attemptedQuizCount ?? 0, bankCount: impact?.bankCount ?? 0 });
  } catch (error) { return failure(error, "Không thể kiểm tra tác động của tài liệu."); }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await request.json().catch(() => null) as { id?: string; isVisibleToLearners?: boolean } | null;
    if (typeof body?.isVisibleToLearners !== "boolean") return json({ error: "Thiếu trạng thái hiển thị của tài liệu." }, 400);
    const document = await ownedDocument(db, user.id, body.id);
    await db.prepare("UPDATE documents SET is_visible_to_learners = ? WHERE id = ?").bind(body.isVisibleToLearners ? 1 : 0, document.id).run();
    return json({ ok: true });
  } catch (error) { return failure(error, "Không thể đổi trạng thái tài liệu."); }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await request.json().catch(() => null) as { id?: string } | null;
    const document = await ownedDocument(db, user.id, body?.id);
    // quiz_import_jobs.document_id cascades to the job only; quizzes keep their questions and results.
    await db.prepare("DELETE FROM documents WHERE id = ?").bind(document.id).run();
    await getDocumentBucket().delete(document.objectKey).catch(() => console.error("Unable to clean up deleted document file"));
    return json({ ok: true });
  } catch (error) { return failure(error, "Không thể xóa tài liệu."); }
}
