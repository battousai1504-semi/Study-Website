"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { FormEvent, useState } from "react";

type Chapter = { id: number; title: string; questionCount: number };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

export default function PracticeQuizModal({
  courseId,
  courseTitle,
  chapters,
  totalQuestions,
  onClose,
  onComplete,
}: {
  courseId: number;
  courseTitle: string;
  chapters: Chapter[];
  totalQuestions: number;
  onClose: () => void;
  onComplete: (quizId: number, message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const chapterIds = form.getAll("chapterId").map(Number);
    setBusy(true);
    setError("");
    try {
      const result = await request<{ quizId: number; questionCount: number }>("/api/learner/practice-quizzes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          chapterIds,
          questionCount: Number(form.get("questionCount")),
          durationMinutes: Number(form.get("durationMinutes")),
        }),
      });
      await onComplete(result.quizId, `Đã tạo đề luyện tập ${result.questionCount} câu theo lựa chọn của bạn.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể tạo đề luyện tập.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <form className="modal practice-modal" onSubmit={submit}>
      <div className="modal-head"><div><span className="eyebrow">TẠO ĐỀ CÁ NHÂN</span><h2>Luyện tập theo mục tiêu</h2></div><button type="button" disabled={busy} onClick={onClose}>×</button></div>
      <div className="selected-course">Khóa học: <strong>{courseTitle}</strong><br />Ngân hàng hiện có: <strong>{totalQuestions} câu đã phân chương</strong></div>
      <div className="field-row"><label>Số câu hỏi<input name="questionCount" type="number" min="1" max={Math.min(200, Math.max(1, totalQuestions))} defaultValue={Math.min(20, Math.max(1, totalQuestions))} required /></label><label>Thời gian<select name="durationMinutes" defaultValue="20"><option value="0">Không giới hạn</option><option value="10">10 phút</option><option value="20">20 phút</option><option value="30">30 phút</option><option value="45">45 phút</option><option value="60">60 phút</option><option value="90">90 phút</option></select></label></div>
      <section className="chapter-picker" aria-labelledby="chapter-picker-title"><div className="chapter-picker-head"><div><strong id="chapter-picker-title">Chọn chương</strong><small>Có thể chọn nhiều chương</small></div><span>Không chọn = tất cả</span></div><div className="chapter-options">{chapters.map((chapter) => <label className="chapter-option" key={chapter.id}><input type="checkbox" name="chapterId" value={chapter.id} /><span className="chapter-option-copy"><strong>{chapter.title}</strong><small>Nội dung ôn tập trong chương này</small></span><span className="chapter-count"><strong>{chapter.questionCount}</strong><small>câu</small></span></label>)}</div></section>
      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy || !totalQuestions}>{busy ? "Đang tạo đề..." : "Tạo đề & làm ngay →"}</button></div>
    </form>
  </div>;
}
