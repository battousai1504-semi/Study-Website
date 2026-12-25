"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/app/lib/api-client";
import { reportReasons } from "@/app/components/quiz/QuestionReportButton";
import type { LearnerQuestionReport } from "@/app/types";
import Empty from "@/app/components/ui/Empty";
import { formatDateTime } from "@/app/lib/format";

type Report = LearnerQuestionReport & {
  questionId: number; revision: number; updatedAt: string; learnerName: string; learnerUsername: string;
  quizTitle: string; courseTitle: string; courseId: number; editQuizId: number | null; editQuestionId: number;
  snapshot: { prompt: string; explanation: string; sourcePage: number | null; sourceDocumentId: string | null; options: { content: string; isCorrect: number }[] };
};
type Page = { reports: Report[]; nextCursor: string | null };

export default function QuestionReports({ onOpenQuiz, onResolved }: {
  onOpenQuiz: (quizId: number, courseId: number, questionId: number) => void; onResolved: () => Promise<void>;
}) {
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState<Page>({ reports: [], nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const fetchPage = useCallback((cursor?: string, signal?: AbortSignal) => {
      const params = new URLSearchParams({ status });
      if (cursor) params.set("cursor", cursor);
      return api<Page>(`/api/library/question-reports?${params}`, { signal });
  }, [status]);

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

  async function markCorrect(report: Report) {
    setBusyId(report.id); setError("");
    try {
      await api("/api/library/question-reports", { method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: report.id, expectedRevision: report.revision, outcome: "correct" }) });
      await load();
      await onResolved();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa lưu được."); }
    finally { setBusyId(null); }
  }

  return <section className="reports-panel" aria-label="Câu hỏi bị báo sai">
    <div className="admin-filters"><label>Hiển thị<select value={status} onChange={(event) => { setLoading(true); setError(""); setPage({ reports: [], nextCursor: null }); setStatus(event.target.value); }} disabled={!!busyId}><option value="open">Chờ kiểm tra</option><option value="resolved">Đã xử lý</option></select></label></div>
    {error && <p className="form-error" role="alert">{error} <button type="button" onClick={() => { void load(); }}>Tải lại</button></p>}
    {loading && <p role="status">Đang tải báo cáo…</p>}
    {!loading && !page.reports.length && <Empty title={status === "open" ? "Không có câu nào chờ kiểm tra" : "Chưa có báo cáo nào được xử lý"} copy="Khi bạn học báo một câu sai trong khóa của bạn, câu đó hiện ở đây." />}
    {page.reports.map((report) => <article className="panel report-card" key={report.id}>
      <p className="report-source">{report.courseTitle} · {report.quizTitle}</p>
      <h2>{report.snapshot.prompt}</h2>
      <p><strong>{reportReasons[report.reason]}</strong> · {report.learnerName || report.learnerUsername} · {formatDateTime(report.updatedAt)}</p>
      {report.details && <p className="report-text">“{report.details}”</p>}
      <details><summary>Xem đáp án lúc bị báo</summary><ol type="A">{report.snapshot.options.map((option, index) => <li key={index}>{option.content}{option.isCorrect ? " ✓" : ""}</li>)}</ol><div className="explanation">{report.snapshot.explanation || "Chưa có giải thích."}</div></details>
      {report.status === "open" ? <div className="card-buttons">
        {report.editQuizId && <button className="primary" disabled={!!busyId} onClick={() => onOpenQuiz(report.editQuizId!, report.courseId, report.editQuestionId)}>Sửa câu này</button>}
        <button type="button" className="secondary" disabled={!!busyId} onClick={() => { void markCorrect(report); }}>{busyId === report.id ? "Đang lưu…" : "Đáp án đã đúng"}</button>
        {report.snapshot.sourceDocumentId && <a className="text-link" href={`/api/documents?id=${encodeURIComponent(report.snapshot.sourceDocumentId)}#page=${report.snapshot.sourcePage ?? 1}`} target="_blank" rel="noreferrer">Mở PDF trang {report.snapshot.sourcePage ?? 1} ↗</a>}
      </div> : <p className="report-text">{report.resolutionNote || "Đã xử lý."}</p>}
    </article>)}
    {page.nextCursor && <button className="secondary" disabled={loading || !!busyId} onClick={() => { void load(page.nextCursor!); }}>Xem thêm</button>}
  </section>;
}
