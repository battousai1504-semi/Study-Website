"use client";
import { useState, type FormEvent } from "react";
import AppDialog from "@/app/components/ui/AppDialog";
import { api } from "@/app/lib/api-client";

export default function NewQuizDialog({ courseId, onClose, onCreated }: { courseId: number; onClose: () => void; onCreated: (quizId: number) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const created = await api<{ quizId: number }>("/api/library/content", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ entity: "quiz", courseId, title: form.get("title"), durationMinutes: Number(form.get("durationMinutes")) || 0 }),
      });
      await onCreated(created.quizId);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa tạo được quiz."); setBusy(false); }
  }
  return <AppDialog title="Tự soạn quiz" onClose={onClose} busy={busy}>
    <form className="dialog-form" onSubmit={submit}>
      <label>Tên quiz<input name="title" maxLength={200} placeholder="Ví dụ: Chương 1 – Hệ xương" required disabled={busy} /></label>
      <label>Thời gian làm bài (phút)<input name="durationMinutes" type="number" min={0} max={600} placeholder="Để trống nếu không giới hạn" disabled={busy} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy}>{busy ? "Đang tạo…" : "Tạo và soạn câu hỏi"}</button></footer>
    </form>
  </AppDialog>;
}
