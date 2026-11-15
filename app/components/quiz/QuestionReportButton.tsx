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

export default function QuestionReportButton({ quizId, question, report, onReported }: {
  quizId: number; question: Question; report: LearnerQuestionReport | null;
  onReported: (questionId: number, report: LearnerQuestionReport) => void;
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

  return <section className="question-report" aria-label="Báo cáo câu hỏi">
    {(!!question.openReportCount || report?.status === "open") && <p className="question-report-warning">Câu này có báo cáo đang chờ giáo viên đối chiếu. Hãy kiểm tra lại tài liệu nếu thấy đáp án chưa hợp lý.</p>}
    {report?.status === "resolved" && <p role="status">Giáo viên đã duyệt báo cáo.{report.resolutionNote && <> {report.resolutionNote}</>}</p>}
    <button type="button" className="secondary" disabled={busy || report?.status === "open"} aria-expanded={open} onClick={() => setOpen(!open)}>
      {report?.status === "open" ? "Đã báo cáo · chờ duyệt" : report?.status === "resolved" ? "Báo cáo lại câu này" : "⚑ Báo câu hỏi có vấn đề"}
    </button>
    {open && <form onSubmit={submit}>
      <label>Lý do<select name="reason" defaultValue="wrong_answer" disabled={busy}>{Object.entries(reportReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Mô tả<textarea name="details" rows={3} maxLength={2000} disabled={busy} placeholder="Bạn thấy sai ở đâu? Gợi ý đáp án hoặc nội dung cần kiểm tra…" /></label>
      <small>Báo cáo sẽ đưa câu vào danh sách cần duyệt; không thay đổi đáp án hay điểm của bạn.</small>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="item-actions"><button className="primary" disabled={busy}>{busy ? "Đang gửi…" : "Gửi giáo viên"}</button><button type="button" className="secondary" disabled={busy} onClick={() => setOpen(false)}>Hủy</button></div>
    </form>}
  </section>;
}
