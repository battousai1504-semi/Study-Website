import { requireReadyUser } from "@/db/authz";
import { requireVisibleQuiz } from "@/db/access";
import { databaseQuotaResponse } from "@/lib/database-errors";
import { privateJson as json } from "@/lib/admin-workflows";
import { readStudySnapshot } from "@/app/lib/study-progress";

export async function GET(request: Request) {
  try {
    const quizId = Number(new URL(request.url).searchParams.get("quizId"));
    const { db, user } = await requireReadyUser(request);
    await requireVisibleQuiz(db, user.id, quizId);
    const saved = await db.prepare(`SELECT snapshot_json AS snapshotJson, revision, updated_at AS updatedAt
      FROM course_study_progress WHERE user_id = ? AND quiz_id = ?`).bind(user.id, quizId)
      .first<{ snapshotJson: string; revision: number; updatedAt: string }>();
    if (!saved) return json({ progress: null });
    const snapshot = readStudySnapshot(JSON.parse(saved.snapshotJson));
    if (!snapshot) return json({ error: "Bản lưu ôn tập không hợp lệ. Vui lòng liên hệ quản trị viên." }, 422);
    return json({ progress: { snapshot, revision: saved.revision, updatedAt: saved.updatedAt } });
  } catch (error) {
    if (error instanceof Response) return error;
    return databaseQuotaResponse(error) ?? json({ error: "Không thể tải tiến độ ôn tập." }, 500);
  }
}

export async function PUT(request: Request) {
  try {
    // Authenticate before parsing input, including outages/quota errors.
    const auth = await requireReadyUser(request);
    const raw = await request.text();
    if (raw.length > 250_000) return json({ error: "Bản lưu quá lớn." }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Bản lưu không hợp lệ." }, 400); }
    const snapshot = readStudySnapshot(body?.snapshot);
    if (!snapshot || !Number.isSafeInteger(body?.quizId) || body.quizId < 1 || !Number.isSafeInteger(body?.baseRevision) || body.baseRevision < 0) return json({ error: "Bản lưu không hợp lệ." }, 400);
    // Reuse the already authenticated session; do not scan question/option rows
    // per checkpoint. Self-study data never participates in official grading.
    await requireVisibleQuiz(auth.db, auth.user.id, body.quizId);
    const now = new Date().toISOString();
    // Compare-and-swap prevents a stale device/tab overwriting newer progress.
    const saved = await auth.db.prepare(`INSERT INTO course_study_progress (user_id, quiz_id, snapshot_json, revision, updated_at)
      SELECT ?, ?, ?, 1, ? WHERE ? = 0 OR EXISTS (SELECT 1 FROM course_study_progress WHERE user_id = ? AND quiz_id = ?)
      ON CONFLICT(user_id, quiz_id) DO UPDATE SET snapshot_json = excluded.snapshot_json,
        revision = course_study_progress.revision + 1, updated_at = excluded.updated_at
      WHERE course_study_progress.revision = ? RETURNING revision, updated_at AS updatedAt
    `).bind(auth.user.id, body.quizId, JSON.stringify(snapshot), now, body.baseRevision, auth.user.id, body.quizId, body.baseRevision)
      .first<{ revision: number; updatedAt: string }>();
    if (!saved) return json({ code: "STUDY_PROGRESS_CONFLICT", error: "Phiên khác đã lưu tiến độ mới hơn. Tải lại trang để lấy bản mới; bản trên thiết bị này vẫn được giữ." }, 409);
    return json(saved);
  } catch (error) {
    if (error instanceof Response) return error;
    return databaseQuotaResponse(error) ?? json({ error: "Chưa lưu được tiến độ ôn tập. Bản trên thiết bị vẫn được giữ." }, 500);
  }
}
