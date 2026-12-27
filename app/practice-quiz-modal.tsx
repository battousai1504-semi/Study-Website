"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { FormEvent, useEffect, useState } from "react";
import AppDialog from "@/app/components/ui/AppDialog";

type Chapter = { id: number; title: string };
type Counts = { chapters: { chapterId: number | null; questionCount: number }[] };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export type PracticeMode = "scored" | "study";

export default function PracticeQuizModal({
  courseId,
  courseTitle,
  chapters,
  onClose,
  onComplete,
}: {
  courseId: number;
  courseTitle: string;
  chapters: Chapter[];
  onClose: () => void;
  onComplete: (quizId: number, message: string, mode: PracticeMode) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<PracticeMode>("study");
  const [selectedChapters, setSelectedChapters] = useState<Set<number>>(new Set());
  const [requested, setRequested] = useState(20);
  const [counts, setCounts] = useState<Map<number | null, number> | null>(null);

  useEffect(() => {
    let closed = false;
    request<Counts>(`/api/learner/practice-quizzes?courseId=${courseId}`).then((loaded) => {
      if (closed) return;
      const next = new Map(loaded.chapters.map((chapter) => [chapter.chapterId, chapter.questionCount]));
      setCounts(next);
      setRequested((current) => Math.min(current, Math.max(1, sum([...next.values()]))));
    }).catch((caught) => { if (!closed) setError(caught instanceof Error ? caught.message : "Không đếm được số câu."); });
    return () => { closed = true; };
  }, [courseId]);

  // The server draws only reviewed questions without open reports, which is exactly what
  // these counts measure. No chapter selected means the whole course.
  const total = sum([...counts?.values() ?? []]);
  const available = selectedChapters.size ? sum([...selectedChapters].map((id) => counts?.get(id) ?? 0)) : total;
  const actual = Math.min(Math.max(1, requested || 1), 200, available);

  function toggleChapter(id: number) {
    setSelectedChapters((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await request<{ quizId: number; questionCount: number }>("/api/learner/practice-quizzes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          chapterIds: [...selectedChapters],
          questionCount: actual,
          durationMinutes: mode === "study" ? 0 : Number(form.get("durationMinutes")),
        }),
      });
      await onComplete(result.quizId, `Đã tạo đề ${result.questionCount} câu.`, mode);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể tạo đề luyện tập.");
    } finally {
      setBusy(false);
    }
  }

  return <AppDialog title="Tạo đề luyện tập" onClose={onClose} busy={busy} className="practice-dialog">
    <form className="modal practice-modal" onSubmit={submit}>
      <p className="dialog-hint">{courseTitle}{counts && ` · có ${total} câu để luyện`}</p>
      <fieldset className="practice-modes" disabled={busy}>
        <legend>Cách học</legend>
        <label className={mode === "study" ? "practice-mode selected" : "practice-mode"}>
          <input type="radio" name="practiceMode" value="study" checked={mode === "study"} onChange={() => setMode("study")} />
          <span><strong>Ôn tập</strong><small>Thấy đáp án và giải thích ngay sau mỗi câu. Không tính điểm.</small></span>
        </label>
        <label className={mode === "scored" ? "practice-mode selected" : "practice-mode"}>
          <input type="radio" name="practiceMode" value="scored" checked={mode === "scored"} onChange={() => setMode("scored")} />
          <span><strong>Làm bài có điểm</strong><small>Nộp bài mới thấy điểm và đáp án. Kết quả lưu vào Tiến độ.</small></span>
        </label>
      </fieldset>
      <div className="field-row">
        <label>Số câu hỏi<input name="questionCount" type="number" min="1" max="200" value={requested || ""} onChange={(event) => setRequested(Math.floor(Number(event.target.value)))} required /></label>
        <label>Thời gian<select name="durationMinutes" defaultValue="20" disabled={mode === "study"}><option value="0">Không giới hạn</option><option value="10">10 phút</option><option value="20">20 phút</option><option value="30">30 phút</option><option value="45">45 phút</option><option value="60">60 phút</option><option value="90">90 phút</option></select>{mode === "study" && <small className="practice-hint">Ôn tập không tính giờ.</small>}</label>
      </div>
      <p className={counts && actual < requested ? "practice-summary limited" : "practice-summary"} role="status">
        {!counts ? error ? "" : "Đang đếm câu hỏi…" : available
          ? actual < requested
            ? `Phần bạn chọn chỉ có ${available} câu nên đề sẽ có ${actual} câu.`
            : `Đề sẽ có ${actual} câu, lấy ngẫu nhiên trong ${available} câu.`
          : "Phần bạn chọn chưa có câu nào dùng được. Hãy chọn thêm chương khác."}
      </p>
      <section className="chapter-picker" aria-labelledby="chapter-picker-title"><div className="chapter-picker-head"><div><strong id="chapter-picker-title">Chọn chương</strong><small>Có thể chọn nhiều chương</small></div><span>Không chọn = tất cả</span></div><div className="chapter-options">{chapters.filter((chapter) => counts?.get(chapter.id)).map((chapter) => <label className="chapter-option" key={chapter.id}><input type="checkbox" name="chapterId" value={chapter.id} checked={selectedChapters.has(chapter.id)} onChange={() => toggleChapter(chapter.id)} /><span className="chapter-option-copy"><strong>{chapter.title}</strong></span><span className="chapter-count"><strong>{counts?.get(chapter.id)}</strong><small>câu</small></span></label>)}</div></section>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy || !available}>{busy ? "Đang tạo đề..." : mode === "study" ? "Bắt đầu ôn" : "Bắt đầu làm"}</button></div>
    </form>
  </AppDialog>;
}
