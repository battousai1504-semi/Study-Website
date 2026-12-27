"use client";
import { useState, type FormEvent } from "react";
import AppDialog from "@/app/components/ui/AppDialog";
import { api } from "@/app/lib/api-client";
import type { Chapter, Course } from "@/app/types";

/** Add, rename, order and delete the chapters of one course. Questions are moved, never deleted. */
export default function ChaptersDialog({ course, counts, onClose, onChanged }: { course: Course; counts: Record<number, number>; onClose: () => void; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [names, setNames] = useState<Record<number, string>>({}), [added, setAdded] = useState("");
  const [deleting, setDeleting] = useState<Chapter | null>(null), [moveTo, setMoveTo] = useState("");
  const chapters = course.chapters;

  async function send(method: string, body: Record<string, unknown>, done: string) {
    if (busy) return false;
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/api/library/content", { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ entity: "chapter", ...body }) });
      await onChanged(); setNotice(done);
      return true;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa lưu được."); return false; }
    finally { setBusy(false); }
  }
  async function add(event: FormEvent) { event.preventDefault(); if (await send("POST", { courseId: course.id, title: added }, "Đã thêm chương.")) setAdded(""); }
  async function rename(event: FormEvent, chapter: Chapter) {
    event.preventDefault();
    if (await send("PATCH", { id: chapter.id, title: names[chapter.id] }, "Đã đổi tên chương.")) setNames((previous) => { const next = { ...previous }; delete next[chapter.id]; return next; });
  }
  async function remove() { if (deleting && await send("DELETE", { id: deleting.id, moveTo: moveTo ? Number(moveTo) : null }, `Đã xóa chương “${deleting.title}”.`)) setDeleting(null); }

  return <AppDialog title="Quản lý chương" onClose={onClose} busy={busy} className="chapters-dialog">
    <div className="dialog-form">
      <p className="dialog-hint">Chương giúp lọc câu hỏi, tạo đề luyện tập và xem mình yếu phần nào.</p>
      {chapters.length ? <ol className="chapter-list">{chapters.map((chapter, index) => {
        const name = names[chapter.id] ?? chapter.title, renamed = name.trim() !== chapter.title;
        return <li key={chapter.id}>
          <form onSubmit={(event) => void rename(event, chapter)}>
            <input aria-label={`Tên chương ${index + 1}`} value={name} maxLength={180} disabled={busy} onChange={(event) => setNames({ ...names, [chapter.id]: event.target.value })} />
            {renamed ? <button className="primary" disabled={busy || !name.trim()}>Lưu tên</button> : <span className="muted">{counts[chapter.id] ?? 0} câu</span>}
            <button type="button" className="icon-button" aria-label={`Đưa “${chapter.title}” lên`} disabled={busy || !index} onClick={() => void send("PATCH", { id: chapter.id, direction: -1 }, "Đã đổi thứ tự.")}>↑</button>
            <button type="button" className="icon-button" aria-label={`Đưa “${chapter.title}” xuống`} disabled={busy || index === chapters.length - 1} onClick={() => void send("PATCH", { id: chapter.id, direction: 1 }, "Đã đổi thứ tự.")}>↓</button>
            <button type="button" className="text-button danger" aria-label={`Xóa “${chapter.title}”`} disabled={busy} onClick={() => { setDeleting(chapter); setMoveTo(""); setError(""); setNotice(""); }}>Xóa</button>
          </form>
          {deleting?.id === chapter.id && <div className="chapter-delete" role="group" aria-label={`Xóa “${chapter.title}”`}>
            <label>Chuyển câu hỏi của chương này sang<select value={moveTo} disabled={busy} onChange={(event) => setMoveTo(event.target.value)}><option value="">Không thuộc chương nào</option>{chapters.filter((item) => item.id !== chapter.id).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
            <div><button type="button" className="danger-button" disabled={busy} onClick={() => void remove()}>Xóa chương</button><button type="button" className="secondary" disabled={busy} onClick={() => setDeleting(null)}>Hủy</button></div>
            <small>Không câu hỏi nào bị xóa.</small>
          </div>}
        </li>;
      })}</ol> : <p>Khóa này chưa có chương nào.</p>}
      <form className="chapter-add" onSubmit={(event) => void add(event)}>
        <label>Thêm chương<input value={added} maxLength={180} disabled={busy} placeholder="Ví dụ: Chương 3 – Hệ cơ" onChange={(event) => setAdded(event.target.value)} /></label>
        <button className="secondary" disabled={busy || !added.trim()}>Thêm</button>
      </form>
      {error ? <p className="form-error" role="alert">{error}</p> : <p className="muted" role="status">{notice}</p>}
      <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Xong</button></footer>
    </div>
  </AppDialog>;
}
