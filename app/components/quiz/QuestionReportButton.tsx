"use client";

import { useState, type FormEvent } from "react";
import type { LearnerQuestionReport, Question } from "@/app/types";
import { api } from "@/app/lib/api-client";

export const reportReasons = {
  wrong_answer: "Đáp án có vẻ sai", unclear: "Câu hỏi chưa rõ", missing_content: "Thiếu nội dung / hình / công thức",
  explanation: "Giải thích có vấn đề", other: "Vấn đề khác",
};

export function useQuestionReports(questions: Question[]) {
  const [reports, setReports] = useState<Record<number, LearnerQuestionReport | null>>(() => Object.fromEntries(questions.map((q) => [q.id, q.myReport ?? null])));
  return { reports, reported: (id: number, report: LearnerQuestionReport) => setReports((current) => ({ ...current, [id]: report })) };
}

export default function QuestionReportButton({ quizId, question, report, onReported, onEdit }: {
  quizId: number; question: Question; report: LearnerQuestionReport | null;
  onReported: (questionId: number, report: LearnerQuestionReport) => void;
  /** Given to the course owner, who fixes the question instead of reporting it. */
  onEdit?: (questionId: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const result = await api<{ report: LearnerQuestionReport }>("/api/question-reports", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ quizId, questionId: question.id, reason: form.get("reason"), details: String(form.get("details") ?? "") }),
      });
      onReported(question.id, result.report);
      setOpen(false);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa gửi được báo cáo."); }
    finally { setBusy(false); }
  }

  if (onEdit) return <div className="question-report" role="group" aria-label="Sửa câu hỏi">
    {!!question.openReportCount && <p className="question-report-warning">Có bạn học báo câu này có vấn đề.</p>}
    <button type="button" className="secondary" onClick={() => onEdit(question.id)}>✎ Sửa câu này</button>
  </div>;

  return <div className="question-report" role="group" aria-label="Báo câu hỏi sai">
    {(!!question.openReportCount || report?.status === "open") && <p className="question-report-warning">Câu này đang được báo có vấn đề, chủ khóa chưa kiểm tra xong. Đáp án có thể chưa đúng.</p>}
    {report?.status === "resolved" && <p role="status">{report.resolutionNote || "Chủ khóa đã xử lý báo cáo của bạn."}</p>}
    <button type="button" className="secondary" disabled={busy || report?.status === "open"} aria-expanded={open} onClick={() => setOpen(!open)}>
      {report?.status === "open" ? "Đã báo · chờ kiểm tra" : report?.status === "resolved" ? "Báo lại câu này" : "⚑ Báo câu sai"}
    </button>
    {open && <form onSubmit={submit}>
      <label>Lý do<select name="reason" defaultValue="wrong_answer" disabled={busy}>{Object.entries(reportReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Mô tả<textarea name="details" rows={3} maxLength={2000} disabled={busy} placeholder="Bạn thấy sai ở đâu? Gợi ý đáp án hoặc nội dung cần kiểm tra…" /></label>
      <small>Chủ khóa sẽ thấy báo cáo này. Đáp án và điểm của bạn không đổi ngay.</small>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="primary" disabled={busy}>{busy ? "Đang gửi…" : "Gửi báo cáo"}</button><button type="button" className="secondary" disabled={busy} onClick={() => setOpen(false)}>Hủy</button></div>
    </form>}
  </div>;
}
