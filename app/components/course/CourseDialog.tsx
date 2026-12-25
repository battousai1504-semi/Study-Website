"use client";
import { useState, type FormEvent } from "react";
import type { Course } from "@/app/types";
import AppDialog from "@/app/components/ui/AppDialog";
import { api } from "@/app/lib/api-client";
import { courseColor } from "@/app/lib/format";

const COLORS = ["#a5683d", "#7c5cd6", "#3b82f6", "#0ea5a4", "#22a06b", "#e08c1a", "#dc5566", "#c2529f", "#64748b"];

/** Create or edit a course. Only the name is needed; everything else has a default. */
export default function CourseDialog({ course, onClose, onSaved }: { course: Course | null; onClose: () => void; onSaved: (courseId: number) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [color, setColor] = useState(course?.color ?? COLORS[0]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const saved = await api<{ courseId?: number }>("/api/library/content", {
        method: course ? "PATCH" : "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ entity: "course", ...(course ? { id: course.id } : {}), title: form.get("title"), description: form.get("description"), color }),
      });
      await onSaved(course?.id ?? saved.courseId!);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa lưu được khóa học."); setBusy(false); }
  }
  return <AppDialog title={course ? "Sửa khóa học" : "Tạo khóa học"} onClose={onClose} busy={busy}>
    <form className="dialog-form" onSubmit={submit}>
      <label>Tên khóa học<input name="title" defaultValue={course?.title} maxLength={160} placeholder="Ví dụ: Giải phẫu học kỳ 2" required disabled={busy} /></label>
      <label>Mô tả <small>(không bắt buộc)</small><textarea name="description" defaultValue={course?.description} rows={2} maxLength={4000} disabled={busy} /></label>
      <fieldset className="color-picker" disabled={busy}><legend>Màu</legend>
        {[...new Set([...COLORS, color])].map((value) => <label key={value} style={{ "--swatch": courseColor(value) } as React.CSSProperties}><input type="radio" name="color" value={value} checked={color === value} onChange={() => setColor(value)} aria-label={`Màu ${value}`} /><span /></label>)}
      </fieldset>
      {!course && <p className="dialog-hint">Khóa mới chỉ mình bạn thấy. Bạn chia sẻ cho bạn học sau, trong trang khóa học.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy}>{busy ? "Đang lưu…" : course ? "Lưu" : "Tạo khóa học"}</button></footer>
    </form>
  </AppDialog>;
}
