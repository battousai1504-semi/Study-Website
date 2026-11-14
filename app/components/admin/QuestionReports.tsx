"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "@/app/lib/api-client";
import { reportReasons } from "@/app/components/quiz/QuestionReportButton";
import type { LearnerQuestionReport } from "@/app/types";

type Report = LearnerQuestionReport & {
  questionId: number; revision: number; updatedAt: string; learnerName: string; learnerUsername: string;
  quizTitle: string; courseTitle: string; courseId: number; editQuizId: number | null;
  snapshot: { prompt: string; explanation: string; sourcePage: number | null; sourceDocumentId: string | null; options: { content: string; isCorrect: number }[] };
};
type Page = { reports: Report[]; nextCursor: string | null };

export default function QuestionReports({ quizId, onOpenQuiz, onResolved }: {
  quizId?: number; onOpenQuiz?: (quizId: number, courseId: number) => void; onResolved: () => Promise<void>;
}) {
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState<Page>({ reports: [], nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const fetchPage = useCallback((cursor?: string, signal?: AbortSignal) => {
      const params = new URLSearchParams({ status });
      if (quizId) params.set("quizId", String(quizId));
      if (cursor) params.set("cursor", cursor);
      return api<Page>(`/api/admin/question-reports?${params}`, { signal });
  }, [quizId, status]);

  const load = useCallback(async (cursor?: string) => {
    setLoading(true); setError("");
    try {
      const next = await fetchPage(cursor);
      setPage((previous) => ({ ...next, reports: cursor ? [...previous.reports, ...next.reports] : next.reports }));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không tải được báo cáo."); }
    finally { setLoading(false); }
  }, [fetchPage]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPage(undefined, controller.signal).then((next) => {
      if (!controller.signal.aborted) { setPage(next); setLoading(false); }
    }).catch((caught) => {
      if (!controller.signal.aborted) { setError(caught instanceof Error ? caught.message : "Không tải được báo cáo."); setLoading(false); }
    });
    return () => controller.abort();
  }, [fetchPage]);

  async function resolve(event: FormEvent<HTMLFormElement>, report: Report) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("resolution") ?? "").trim();
    setBusyId(report.id); setError("");
    try {
      await api("/api/admin/question-reports", { method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: report.id, expectedRevision: report.revision, resolutionNote: note }) });
      await load();
      await onResolved();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa lưu được kết quả duyệt."); }
    finally { setBusyId(null); }
  }

  return <section className="panel reports-panel" aria-label="Báo cáo câu hỏi cần duyệt">
    <div className="panel-head"><div><span className="eyebrow">LEARNER GỬI · GIÁO VIÊN ĐỐI CHIẾU</span><h2>Báo cáo câu hỏi</h2></div>
      <div className="item-actions"><select aria-label="Trạng thái báo cáo" value={status} onChange={(event) => { setLoading(true); setError(""); setPage({ reports: [], nextCursor: null }); setStatus(event.target.value); }} disabled={!!busyId}><option value="open">Cần duyệt</option><option value="resolved">Đã duyệt</option></select><button className="secondary" disabled={loading || !!busyId} onClick={() => { void load(); }}>Làm mới</button></div>
    </div>
    <p>Đối chiếu nội dung, đáp án và giải thích trước khi ghi kết quả duyệt. Câu bị báo cáo được tạm loại khỏi đề cá nhân tạo mới. Quiz đã có lượt làm cần tạo bản sao để sửa; bản cũ không tự được thay thế.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading && <p role="status">Đang tải báo cáo…</p>}
    {!loading && !page.reports.length && <p>Không có báo cáo trong danh sách này.</p>}
    {page.reports.map((report) => <article className="report-card" key={report.id}>
      <p className="eyebrow">{report.courseTitle} · {report.quizTitle}</p>
      <h3>{report.snapshot.prompt}</h3>
      <p><strong>{reportReasons[report.reason]}</strong> · {report.learnerName || report.learnerUsername} · {new Date(report.updatedAt).toLocaleString("vi-VN")}</p>
      {report.details && <p className="report-text">{report.details}</p>}
      <details><summary>Nội dung learner gặp lúc báo cáo</summary><ol type="A">{report.snapshot.options.map((option, index) => <li key={index}>{option.content}{option.isCorrect ? " ✓ (đáp án đang được gán)" : ""}</li>)}</ol><div className="explanation">{report.snapshot.explanation || "Chưa có giải thích."}</div></details>
      <div className="item-actions">
        {onOpenQuiz && report.editQuizId && <button className="secondary" onClick={() => onOpenQuiz(report.editQuizId!, report.courseId)}>Mở quiz để xem / sửa</button>}
        {report.snapshot.sourceDocumentId && <a href={`/api/documents?id=${encodeURIComponent(report.snapshot.sourceDocumentId)}#page=${report.snapshot.sourcePage ?? 1}`} target="_blank" rel="noreferrer">Đối chiếu PDF ↗</a>}
      </div>
      {report.status === "open" ? <form onSubmit={(event) => { void resolve(event, report); }}>
        <label>Kết quả đối chiếu<textarea name="resolution" required minLength={5} maxLength={2000} rows={2} placeholder="Nêu câu đúng vì sao, hoặc đã sửa ở bản nào. Nếu cần thay quiz cũ, hãy ẩn bản cũ và xuất bản bản đã sửa." disabled={!!busyId} /></label>
        <button className="primary" disabled={!!busyId}>{busyId === report.id ? "Đang lưu…" : "Xác nhận đã duyệt báo cáo"}</button>
      </form> : <p className="report-text"><strong>Kết quả duyệt:</strong> {report.resolutionNote}</p>}
    </article>)}
    {page.nextCursor && <button className="secondary" disabled={loading || !!busyId} onClick={() => { void load(page.nextCursor!); }}>Xem thêm báo cáo</button>}
  </section>;
}
