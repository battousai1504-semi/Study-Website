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
    const limitValue = String(form.get("limit") ?? "20");
    const limit = limitValue === "all" ? undefined : Number(limitValue);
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
        limit,
        randomize: form.get("randomize") === "on",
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
      const batchSize = 40;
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
      await onComplete(started.quizId, `Đã tạo quiz nháp với ${parsed.questions.length} câu${warningCount ? ` · ${warningCount} câu cần duyệt` : ""}.`);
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
      <div className="modal-head"><div><span className="eyebrow">PDF → QUIZ NHÁP</span><h2>Tạo quiz tự động</h2></div><button type="button" disabled={busy} onClick={onClose}>×</button></div>
      <div className="selected-course">Khóa học: <strong>{courseTitle}</strong><br />Nguồn: <strong>{sourceDocument.name}</strong></div>
      <label>Tên quiz<input name="title" defaultValue={`Quiz từ ${sourceDocument.name.replace(/\.pdf$/i, "")}`} required disabled={busy} /></label>
      <div className="field-row page-range"><label>Từ trang<input name="startPage" type="number" min="1" defaultValue="1" disabled={busy} /></label><label>Đến trang<input name="endPage" type="number" min="1" placeholder="Đến cuối tài liệu" disabled={busy} /></label></div>
      <label>Số câu đưa vào quiz<select name="limit" defaultValue="20" disabled={busy}><option value="10">10 câu</option><option value="20">20 câu</option><option value="50">50 câu</option><option value="100">100 câu</option><option value="300">300 câu</option><option value="all">Tất cả câu trong phạm vi</option></select></label>
      <label className="check-field"><input name="randomize" type="checkbox" disabled={busy} /> Chọn ngẫu nhiên câu hỏi trong phạm vi</label>
      <div className="import-note"><span>✦</span><p>Đáp án in đậm sẽ được nhận diện tự động. Quiz luôn ở trạng thái nháp để Admin duyệt trước khi learner nhìn thấy.</p></div>
      {(busy || progress > 0) && <div className="import-progress" aria-live="polite"><div><span style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong><small>{progressText}</small></div>}
      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy}>{busy ? "Đang tạo quiz..." : "Tạo quiz từ PDF"}</button></div>
    </form>
  </div>;
}
