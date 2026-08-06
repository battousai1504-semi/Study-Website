"use client";

import { FormEvent, useState } from "react";
import { parseQuizPdf } from "@/lib/pdf-quiz-parser";

type SourceDocument = { id: string; name: string };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

export default function QuizImportModal({
  courseId,
  courseTitle,
  sourceDocument,
  onClose,
  onComplete,
}: {
  courseId: number;
  courseTitle: string;
  sourceDocument: SourceDocument;
  onClose: () => void;
  onComplete: (quizId: number, message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("Sẵn sàng đọc tài liệu");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const startPage = Math.max(1, Number(form.get("startPage")) || 1);
    const endPageValue = Number(form.get("endPage"));
    let jobId: string | null = null;
    setBusy(true);
    setError("");
    setProgress(2);
    try {
      setProgressText("Đang tải PDF để phân tích...");
      const pdfResponse = await fetch(`/api/documents?id=${encodeURIComponent(sourceDocument.id)}`);
      if (!pdfResponse.ok) throw new Error("Không thể mở tài liệu PDF.");
      const parsed = await parseQuizPdf(new Uint8Array(await pdfResponse.arrayBuffer()), {
        startPage,
        endPage: endPageValue > 0 ? endPageValue : undefined,
        onProgress: ({ processedPages, totalPages, detectedQuestions }) => {
          setProgress(Math.max(3, Math.round((processedPages / totalPages) * 68)));
          setProgressText(`Đã đọc ${processedPages}/${totalPages} trang · tìm thấy ${detectedQuestions} câu`);
        },
      });
      if (!parsed.questions.length) throw new Error("Không tìm thấy câu hỏi trong phạm vi trang đã chọn.");

      const started = await request<{ jobId: string; quizId: number }>("/api/admin/quiz-imports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          documentId: sourceDocument.id,
          title,
          totalPages: parsed.endPage - parsed.startPage + 1,
        }),
      });
      jobId = started.jobId;
      const batchSize = 15;
      for (let offset = 0; offset < parsed.questions.length; offset += batchSize) {
        const batch = parsed.questions.slice(offset, offset + batchSize);
        const complete = offset + batch.length >= parsed.questions.length;
        setProgressText(`Đang lưu câu ${offset + 1}–${offset + batch.length}/${parsed.questions.length}...`);
        await request("/api/admin/quiz-imports", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jobId,
            offset,
            questions: batch.map((question) => ({
              prompt: question.prompt,
              explanation: question.explanation,
              options: question.options.map((option) => ({ content: option.content, isCorrect: option.isCorrect })),
              sourcePage: question.sourcePage,
              sourceNumber: question.sourceNumber,
              chapterTitle: question.chapterTitle,
              confidence: Math.round(question.confidence * 100),
              reviewStatus: question.reviewStatus,
              warnings: question.warnings,
            })),
            progress: 70 + Math.round(((offset + batch.length) / parsed.questions.length) * 29),
            processedPages: parsed.endPage - parsed.startPage + 1,
            totalPages: parsed.endPage - parsed.startPage + 1,
            complete,
          }),
        });
      }
      setProgress(100);
      const warningCount = parsed.questions.filter((question) => question.reviewStatus === "needs_review").length;
      const chapterCount = new Set(parsed.questions.map((question) => question.chapterTitle)).size;
      await onComplete(started.quizId, `Đã cập nhật ${parsed.questions.length} câu trong ngân hàng theo ${chapterCount} chương và tạo quiz đầy đủ hiện hành${warningCount ? ` · ${warningCount} câu cần duyệt` : ""}.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Không thể tạo quiz từ PDF.";
      setError(message);
      if (jobId) {
        await request("/api/admin/quiz-imports", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jobId, failed: true, error: message }),
        }).catch(() => undefined);
      }
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <form className="modal import-modal" onSubmit={submit}>
      <div className="modal-head"><div><span className="eyebrow">PDF → NGÂN HÀNG CÂU HỎI</span><h2>Tạo câu hỏi và quiz đầy đủ</h2></div><button type="button" disabled={busy} onClick={onClose}>×</button></div>
      <div className="selected-course">Khóa học: <strong>{courseTitle}</strong><br />Nguồn: <strong>{sourceDocument.name}</strong></div>
      <label>Tên quiz<input name="title" defaultValue={`Quiz từ ${sourceDocument.name.replace(/\.pdf$/i, "")}`} required disabled={busy} /></label>
      <div className="field-row page-range"><label>Từ trang<input name="startPage" type="number" min="1" defaultValue="1" disabled={busy} /></label><label>Đến trang<input name="endPage" type="number" min="1" placeholder="Đến cuối tài liệu" disabled={busy} /></label></div>
      <div className="selected-course">Lần xử lý thành công mới sẽ thay thế bộ câu hỏi cũ của chính PDF này và tạo một quiz đầy đủ hiện hành. Learner có thể tự tạo đề ngắn hơn từ ngân hàng sau khi Admin xuất bản.</div>
      <div className="import-note"><span>✦</span><p>Hệ thống nhận diện chương, câu hỏi và đáp án in đậm. Câu thiếu cấu trúc vẫn được lưu với trang nguồn và đưa vào mục “Cần duyệt” để Admin bổ sung, không làm dừng cả đợt import.</p></div>
      {(busy || progress > 0) && <div className="import-progress" aria-live="polite"><div><span style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong><small>{progressText}</small></div>}
      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy}>{busy ? "Đang tạo câu hỏi..." : "Tạo câu hỏi & quiz đầy đủ"}</button></div>
    </form>
  </div>;
}
