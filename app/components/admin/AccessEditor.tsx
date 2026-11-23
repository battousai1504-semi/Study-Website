"use client";
import { useEffect, useState } from "react";
import type { Course, Learner } from "@/app/types";
import { api, ApiError } from "@/app/lib/api-client";
import AppDialog from "@/app/components/ui/AppDialog";
type Grant = { courseId: number; expiresAt: string | null };
const localDate = (iso: string | null) => iso ? new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : "";
export default function AccessEditor({ learner, courses, onClose, onSaved }: { learner: Learner; courses: Course[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [openedAt] = useState(() => Date.now());
  const [base, setBase] = useState<Grant[] | null>(null), [draft, setDraft] = useState<Record<number, string>>({}), [revision, setRevision] = useState(0);
  const [error, setError] = useState(""), [conflict, setConflict] = useState(false), [busy, setBusy] = useState(false), [retry, setRetry] = useState(0), [review, setReview] = useState(false), [discard, setDiscard] = useState(false);
  useEffect(() => {
    let current = true;
    api<{ access: Grant[]; revision: number }>(`/api/admin/course-access?userId=${encodeURIComponent(learner.id)}`).then((r) => { if (current) { setBase(r.access); setDraft(Object.fromEntries(r.access.map((a) => [a.courseId, localDate(a.expiresAt)]))); setRevision(r.revision); setError(""); setConflict(false); setReview(false); } }).catch((e) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [learner.id, retry]);
  const original = Object.fromEntries((base ?? []).map((a) => [a.courseId, localDate(a.expiresAt)]));
  const changes = courses.flatMap((c) => {
    const before = Object.hasOwn(original, c.id), after = Object.hasOwn(draft, c.id);
    if (before === after && (!after || original[c.id] === draft[c.id])) return [];
    return [{ course: c, action: !after ? "Thu hồi" : !before ? "Cấp mới" : "Đổi hạn", date: draft[c.id] }];
  });
  async function save() {
    setBusy(true); setError("");
    try {
      await api("/api/admin/course-access", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: learner.id, revision, access: Object.entries(draft).map(([id, date]) => ({ courseId: Number(id), expiresAt: date || null })) }) });
    } catch (e) { setError(e instanceof Error ? e.message : "Chưa lưu được."); setConflict(e instanceof ApiError && e.status === 409); setBusy(false); return; }
    // A refresh failure after a successful write must not invite a second write.
    await onSaved();
  }
  return <AppDialog title={`Quyền học của ${learner.displayName}`} onClose={() => changes.length ? setDiscard(true) : onClose()} busy={busy} className="access-dialog">
    <p>@{learner.username} · Ngày hết hạn tính đến <strong>23:59 giờ Việt Nam (UTC+7)</strong>. Để trống nghĩa là không thời hạn.</p>
    {!base && !error && <p role="status">Đang tải quyền hiện tại…</p>}
    {error && <div className="form-error" role="alert">{error}<button className="secondary" disabled={busy} onClick={() => { setBase(null); setRetry((n) => n + 1); }}>Tải lại quyền hiện tại</button></div>}
    {base && !review && <form onSubmit={(e) => { e.preventDefault(); setReview(true); }}>
      <fieldset disabled={busy || conflict} className="admin-fields access-rows">
        {courses.map((c) => { const checked = Object.hasOwn(draft, c.id), access = base.find((a) => a.courseId === c.id); return <div className="access-row" key={c.id}>
          <label className="check-row"><input type="checkbox" checked={checked} disabled={c.isArchived && !checked} onChange={(e) => setDraft((d) => { const next = { ...d }; if (e.target.checked) next[c.id] = ""; else delete next[c.id]; return next; })} /><span><strong>{c.title}</strong><small>{c.isArchived ? "Đã lưu trữ · không cấp mới" : c.status === "draft" ? "Đang ẩn · chưa thể vào học" : "Đang mở"}{access?.expiresAt && new Date(access.expiresAt).getTime() < openedAt ? " · Quyền đã hết hạn" : ""}</small></span></label>
          <label>Ngày hết hạn<input type="date" aria-label={`Ngày hết hạn ${c.title}`} value={draft[c.id] ?? ""} disabled={!checked} onChange={(e) => setDraft((d) => ({ ...d, [c.id]: e.target.value }))} /><small>{checked ? draft[c.id] ? `Đến hết ${draft[c.id].split("-").reverse().join("/")} (ngày/tháng/năm)` : "Không thời hạn" : "Chưa cấp quyền"}</small></label>
        </div>; })}
        {!courses.length && <p>Chưa có khóa học. Tạo khóa học trước khi cấp quyền.</p>}
      </fieldset>
      <footer className="dialog-actions"><button type="button" className="secondary" onClick={() => changes.length ? setDiscard(true) : onClose()}>Hủy</button><button className="primary" disabled={!changes.length || conflict}>Xem {changes.length} thay đổi</button></footer>
    </form>}
    {base && review && <><h3>Kiểm tra trước khi lưu</h3><ul className="access-diff">{changes.map((d) => <li key={d.course.id}><strong>{d.action}: {d.course.title}</strong><span>{d.action === "Thu hồi" ? "Mất quyền truy cập; lịch sử kết quả vẫn giữ." : d.date ? `Đến hết ${d.date} (giờ Việt Nam)` : "Không thời hạn"}</span></li>)}</ul><footer className="dialog-actions"><button className="secondary" disabled={busy} onClick={() => setReview(false)}>Quay lại chỉnh sửa</button><button className="primary" disabled={busy || conflict} onClick={() => void save()}>{busy ? "Đang lưu…" : "Xác nhận lưu quyền"}</button></footer></>}
    {discard && <AppDialog title="Bỏ thay đổi quyền chưa lưu?" onClose={() => setDiscard(false)}><p>Quyền hiện tại chưa bị thay đổi.</p><footer className="dialog-actions"><button className="secondary" onClick={() => setDiscard(false)}>Tiếp tục chỉnh sửa</button><button className="primary" onClick={onClose}>Bỏ thay đổi</button></footer></AppDialog>}
  </AppDialog>;
}
