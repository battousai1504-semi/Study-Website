"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import QuestionReports from "@/app/components/admin/QuestionReports";
import DeleteQuestionsDialog from "@/app/components/modals/DeleteQuestionsDialog";
import QuestionBankPicker from "@/app/components/modals/QuestionBankPicker";
import { confirmDiscardUnsaved, setUnsavedChanges } from "@/app/lib/unsaved-guard";

type Question = {
  id: number;
  prompt: string;
  explanation: string;
  options: string[];
  answer?: number;
  answers?: number[];
  sourcePage?: number | null;
  sourceDocumentId?: string | null;
  sourceNumber?: number | null;
  confidence?: number;
  reviewStatus?: "ready" | "needs_review";
  warnings?: string[];
  chapterId?: number | null;
  chapterTitle?: string | null;
  bankQuestionId?: number | null;
  openReportCount?: number;
};

type Quiz = {
  id: number;
  courseId?: number;
  title: string;
  status: "draft" | "published";
  attemptCount: number;
  importStatus?: "processing" | "review" | "failed" | null;
  importWarningCount?: number | null;
  questions: Question[];
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

export default function QuizEditor({ quiz, chapters, onBack, onRefresh, onOpenCopy, onNotice }: {
  quiz: Quiz;
  chapters: { id: number; title: string; questionCount: number }[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onOpenCopy: (quizId: number) => void;
  onNotice: (message: string) => void;
}) {
  const firstWarning = quiz.questions.find((question) => question.reviewStatus === "needs_review");
  const [selectedId, setSelectedId] = useState<number | null>(firstWarning?.id ?? quiz.questions[0]?.id ?? null);
  const [filter, setFilter] = useState<"all" | "warning">("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [optionCounts, setOptionCounts] = useState<Record<number, number>>({});
  const [aiAnswers, setAiAnswers] = useState<Record<number, number[]>>({});
  const [aiExplanation, setAiExplanation] = useState<Record<number, string>>({});
  const [solvingId, setSolvingId] = useState<number | null>(null);
  const [aiError, setAiError] = useState("");
  const [dirtyQuestionIds, setDirtyQuestionIds] = useState<Set<number>>(new Set());
  const [reviewSelection, setReviewSelection] = useState<Set<number>>(new Set());
  const [reviewRejected, setReviewRejected] = useState<{ id: number; sourceNumber: number | null; reason: string }[]>([]);
  const [showReports, setShowReports] = useState(false);
  const [deleteSelection, setDeleteSelection] = useState<number[] | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [navigatorExpanded, setNavigatorExpanded] = useState(false);
  const [questionDrafts, setQuestionDrafts] = useState<Record<number, { prompt: string; options: string[]; chapterId: string }>>({});
  const navigator = useRef<HTMLDivElement>(null);
  const editorPanel = useRef<HTMLElement>(null);

  useEffect(() => { window.scrollTo(0, 0); }, [quiz.id]);

  // Warn before reload/close and register the unsaved state for in-app navigation.
  useEffect(() => {
    setUnsavedChanges(dirtyQuestionIds.size > 0);
    if (!dirtyQuestionIds.size) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyQuestionIds]);
  useEffect(() => () => setUnsavedChanges(false), []);

  const [showBankModal, setShowBankModal] = useState(false);
  const [bankMode, setBankMode] = useState<"pick" | "manage">("pick");

  const activeSelectedId = selectedId && quiz.questions.some((question) => question.id === selectedId)
    ? selectedId
    : quiz.questions[0]?.id ?? null;
  const selected = quiz.questions.find((question) => question.id === activeSelectedId) ?? null;
  const selectedIndex = selected ? quiz.questions.findIndex((question) => question.id === selected.id) : -1;
  const optionCount = selected ? optionCounts[selected.id] ?? selected.options.length : 0;
  const selectedDraft = selected ? questionDrafts[selected.id] : undefined;

  useEffect(() => {
    const list = navigator.current;
    const active = list?.querySelector<HTMLElement>(".question-index-button.active");
    if (!list || !active) return;
    const container = list.getBoundingClientRect(), item = active.getBoundingClientRect();
    if (item.top < container.top) list.scrollTop -= container.top - item.top;
    else if (item.bottom > container.bottom) list.scrollTop += item.bottom - container.bottom;
  }, [activeSelectedId]);

  function rememberQuestion(event: FormEvent<HTMLFormElement>) {
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    setQuestionDrafts((previous) => ({ ...previous, [selected.id]: {
      prompt: String(form.get("prompt") ?? ""), chapterId: String(form.get("chapterId") ?? ""),
      options: Array.from({ length: optionCount }, (_, index) => String(form.get(`option-${index}`) ?? "")),
    } }));
    setDirtyQuestionIds((previous) => new Set([...previous, selected.id]));
  }
  
  const filtered = useMemo(() => quiz.questions.filter((question) => {
    const matchesFilter = filter === "all" || question.reviewStatus === "needs_review";
    const needle = search.trim().toLocaleLowerCase("vi");
    return matchesFilter && (!needle || question.prompt.toLocaleLowerCase("vi").includes(needle) || String(question.sourceNumber ?? "").includes(needle));
  }), [filter, quiz.questions, search]);
  
  const warningCount = quiz.questions.filter((question) => question.reviewStatus === "needs_review").length;
  const selectedReviewIds = quiz.questions.filter((q) => q.reviewStatus === "needs_review" && reviewSelection.has(q.id)).map((q) => q.id);
  const visibleReviewIds = filtered.filter((q) => q.reviewStatus === "needs_review").map((q) => q.id);
  const visibleSelectedCount = visibleReviewIds.filter((id) => reviewSelection.has(id)).length;
  const allVisibleSelected = visibleReviewIds.length > 0 && visibleSelectedCount === visibleReviewIds.length;
  const activeRejected = reviewRejected.filter((item) => quiz.questions.some((q) => q.id === item.id && q.reviewStatus === "needs_review"));

  function toggleAllVisible() {
    setReviewSelection((previous) => {
      const next = new Set(previous);
      for (const id of visibleReviewIds) { if (allVisibleSelected) next.delete(id); else next.add(id); }
      return next;
    });
  }

  function askDelete(ids: number[]) {
    if (busy || !ids.length) return;
    setDeleteError("");
    setDeleteSelection(ids);
  }

  async function deleteQuestions() {
    if (busy || !deleteSelection?.length) return;
    setBusy(true); setDeleteError(""); setError("");
    try {
      const result = await request<{ deletedIds: number[] }>("/api/admin/quizzes", {
        method: "DELETE", headers: { "content-type": "application/json" },
        body: JSON.stringify({ quizId: quiz.id, questionIds: deleteSelection }),
      });
      const removed = new Set(result.deletedIds);
      setReviewSelection((previous) => new Set([...previous].filter((id) => !removed.has(id))));
      setDirtyQuestionIds((previous) => new Set([...previous].filter((id) => !removed.has(id))));
      setQuestionDrafts((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => !removed.has(Number(id)))));
      setReviewRejected((previous) => previous.filter((item) => !removed.has(item.id)));
      if (selected && removed.has(selected.id)) {
        const next = quiz.questions.slice(selectedIndex + 1).find((q) => !removed.has(q.id))
          ?? quiz.questions.find((q) => !removed.has(q.id));
        setSelectedId(next?.id ?? null);
      }
      setDeleteSelection(null);
      onNotice(`Đã xóa ${result.deletedIds.length} câu khỏi quiz. Câu gốc trong ngân hàng vẫn được giữ.`);
      try { await onRefresh(); }
      catch { setError("Đã xóa câu thành công nhưng chưa tải lại được danh sách. Hãy tải lại trang."); }
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : "Chưa xóa được câu hỏi. Vui lòng thử lại.");
    } finally { setBusy(false); }
  }

  async function approveSelected() {
    if (busy || !selectedReviewIds.length) return;
    const dirty = quiz.questions.find((q) => dirtyQuestionIds.has(q.id));
    if (dirty) {
      setSelectedId(dirty.id);
      setError("Câu đang mở có thay đổi chưa lưu. Hãy Lưu & xác nhận câu hỏi trước khi duyệt hàng loạt."); return;
    }
    setBusy(true); setError(""); setReviewRejected([]);
    try {
      const result = await request<{ approvedIds: number[]; rejected: typeof reviewRejected }>("/api/admin/quizzes", {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ quizId: quiz.id, action: "approve-many", questionIds: selectedReviewIds }),
      });
      setReviewSelection(new Set(result.rejected.map((q) => q.id)));
      setReviewRejected(result.rejected);
      await onRefresh();
      onNotice(`Đã duyệt ${result.approvedIds.length} câu.${result.rejected.length ? ` Còn ${result.rejected.length} câu cần sửa trước khi duyệt.` : ""}`);
      if (result.rejected.length) setSelectedId(result.rejected[0].id);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không thể duyệt các câu đã chọn."); }
    finally { setBusy(false); }
  }

  async function perform(method: string, body: unknown, success: string) {
    setBusy(true); setError("");
    try {
      const payload = await request<{ quizId?: number; questionId?: number }>("/api/admin/quizzes", {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      await onRefresh();
      if (payload.questionId) setSelectedId(payload.questionId);
      if (payload.quizId) onOpenCopy(payload.quizId);
      onNotice(success);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể cập nhật quiz.");
      return false;
    } finally { setBusy(false); }
  }

  async function solveWithAI(e: React.MouseEvent<HTMLButtonElement>) {
    if (!selected || busy) return;
    const formEl = e.currentTarget.closest("form");
    if (!formEl) {
      setError("Không tìm thấy form dữ liệu.");
      return;
    }
    const form = new FormData(formEl);
    const prompt = String(form.get("prompt") ?? "").trim();
    const options = Array.from({ length: optionCount }, (_, index) => String(form.get(`option-${index}`) ?? "").trim());
    if (!prompt || options.length < 2 || options.some((option) => !option)) {
      setAiError("Hãy nhập nội dung câu hỏi và ít nhất 2 lựa chọn đầy đủ trước khi giải."); return;
    }
    setBusy(true); setSolvingId(selected.id); setError(""); setAiError("");
    try {
      const payload = await request<{ correctIndices: number[]; explanation: string; fallbackUsed?: boolean }>("/api/admin/ai/solve-question", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({ prompt, options }),
      });
      
      setAiAnswers(prev => ({ ...prev, [selected.id]: payload.correctIndices }));
      setAiExplanation(prev => ({ ...prev, [selected.id]: payload.explanation }));
      setDirtyQuestionIds((previous) => new Set([...previous, selected.id]));
      onNotice(`AI đã giải xong${payload.fallbackUsed ? " bằng model dự phòng" : ""}. Kiểm tra đáp án và nhấn Lưu để xác nhận.`);
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Lỗi kết nối AI. Vui lòng thử lại.";
      setAiError(msg);
    } finally { setBusy(false); setSolvingId(null); }
  }

  async function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    const success = await perform("PATCH", {
      quizId: quiz.id,
      action: "question",
      questionId: selected.id,
      prompt: form.get("prompt"),
      explanation: form.get("explanation"),
      options: Array.from({ length: optionCount }, (_, index) => String(form.get(`option-${index}`))),
      answers: form.getAll("answers").map(Number),
      chapterId: Number(form.get("chapterId")) || null,
    }, "Đã lưu và xác nhận câu hỏi.");

    // Sau khi lưu thành công, tự động nhảy sang câu cần duyệt tiếp theo
    if (success) {
      setDirtyQuestionIds((previous) => { const next = new Set(previous); next.delete(selected.id); return next; });
      setQuestionDrafts((previous) => { const next = { ...previous }; delete next[selected.id]; return next; });
      const currentIndex = quiz.questions.findIndex(q => q.id === selected.id);
      const nextReview = quiz.questions.find(
        (q, i) => i > currentIndex && q.reviewStatus === "needs_review" && q.id !== selected.id
      );
      const fallback = quiz.questions.find(
        (q, i) => i <= currentIndex && q.reviewStatus === "needs_review" && q.id !== selected.id
      );
      const next = nextReview ?? fallback;
      if (next) setSelectedId(next.id);
    }
  }

  async function approveQuestion(questionId: number) {
    if (dirtyQuestionIds.has(questionId)) { setError("Câu này có thay đổi chưa lưu. Hãy dùng Lưu & xác nhận câu hỏi."); return; }
    const success = await perform("PATCH", {
      quizId: quiz.id,
      action: "approve",
      questionId,
    }, "✓ Đã xác nhận đạt yêu cầu cho câu hỏi.");

    if (success) {
      const currentIndex = quiz.questions.findIndex(q => q.id === questionId);
      const nextReview = quiz.questions.find(
        (q, i) => i > currentIndex && q.reviewStatus === "needs_review" && q.id !== questionId
      );
      const fallback = quiz.questions.find(
        (q, i) => i <= currentIndex && q.reviewStatus === "needs_review" && q.id !== questionId
      );
      const next = nextReview ?? fallback;
      if (next) setSelectedId(next.id);
    }
  }

  async function moveQuestion(questionId: number, direction: -1 | 1) {
    await perform("PATCH", {
      quizId: quiz.id,
      action: "move",
      questionId,
      direction,
    }, direction === -1 ? "Đã chuyển câu hỏi lên trên." : "Đã chuyển câu hỏi xuống dưới.");
  }

  async function saveTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await perform("PATCH", { quizId: quiz.id, action: "meta", title: form.get("title") }, "Đã đổi tên quiz.");
  }

  async function addFromBank(ids: number[]) {
    setBusy(true);
    try {
      const result = await request<{ addedCount: number; questionId?: number }>("/api/admin/quizzes", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ quizId: quiz.id, action: "add-from-bank", bankQuestionIds: ids }),
      });
      try {
        await onRefresh();
        if (result.questionId) setSelectedId(result.questionId);
        onNotice(`Đã thêm ${result.addedCount} câu từ ngân hàng. Quiz đang ở bản nháp; kiểm tra trước khi xuất bản.`);
      } catch {
        onNotice(`Đã thêm ${result.addedCount} câu nhưng chưa tải lại được danh sách. Hãy tải lại trang, không thêm lại.`);
      }
    } finally { setBusy(false); }
  }

  const effectiveAnswers = selected
    ? (aiAnswers[selected.id] !== undefined ? aiAnswers[selected.id] : (selected.answers ?? []))
    : [];
  const effectiveExplanation = selected
    ? (aiExplanation[selected.id] !== undefined ? aiExplanation[selected.id] : selected.explanation)
    : "";

  return (
    <>
      <button className="back-button" disabled={busy} onClick={() => { if (confirmDiscardUnsaved()) onBack(); }}>← Trở về khóa học</button>
      <section className="editor-heading">
        <form onSubmit={saveTitle}>
          <span className="eyebrow">TRÌNH DUYỆT QUIZ</span>
          <input name="title" defaultValue={quiz.title} aria-label="Tên quiz" />
          <button className="secondary" disabled={busy}>Lưu tên</button>
        </form>
        <div className="editor-actions">
          <span className={`quiz-status ${quiz.status}`}>{quiz.status === "published" ? "Đang mở" : "Bản nháp"}</span>
          {quiz.status === "published" ? (
            <button className="secondary" disabled={busy} onClick={() => perform("PATCH", { quizId: quiz.id, action: "unpublish" }, "Đã chuyển quiz về bản nháp.")}>
              Ẩn quiz
            </button>
          ) : (
            <button className="primary" disabled={busy || !quiz.questions.length || warningCount > 0} title={warningCount ? "Duyệt hết câu hỏi trước khi xuất bản" : undefined} onClick={() => perform("PATCH", { quizId: quiz.id, action: "publish" }, "Quiz đã được xuất bản cho learner.")}>
              Xuất bản quiz
            </button>
          )}
        </div>
      </section>

      <div className="editor-summary">
        <span><strong>{quiz.questions.length}</strong> câu hỏi</span>
        <span className={warningCount ? "has-warning" : ""}><strong>{warningCount}</strong> cần duyệt</span>
        <span><strong>{quiz.attemptCount}</strong> lượt làm</span>
      </div>
      {!quiz.attemptCount && <div className="editor-add-actions" aria-label="Thêm câu hỏi vào quiz">
        <button type="button" className="secondary bank-picker-open" disabled={busy || !quiz.courseId} onClick={() => { setBankMode("pick"); setShowBankModal(true); }}>Thêm câu từ ngân hàng</button>
        <button type="button" className="secondary add-question" disabled={busy} onClick={() => perform("POST", { quizId: quiz.id, action: "add" }, "Đã thêm câu hỏi mới.")}>＋ Thêm câu hỏi trống</button>
      </div>}
      {dirtyQuestionIds.size > 0 && <p className="editor-draft-status" role="status">Có {dirtyQuestionIds.size} câu đang sửa chưa lưu. Chuyển câu vẫn giữ bản nháp trong editor này; hãy lưu trước khi rời trang.</p>}

      {quiz.attemptCount > 0 && (
        <div className="editor-lock">
          <span>⌁</span>
          <p><strong>Quiz đã có bài làm nên nội dung được khóa.</strong><br />Tạo một bản sao nháp để sửa mà không làm thay đổi lịch sử kết quả.</p>
          <button className="secondary" disabled={busy} onClick={() => perform("POST", { quizId: quiz.id, action: "duplicate-quiz" }, "Đã tạo bản sao để chỉnh sửa.")}>
            Tạo bản sao
          </button>
        </div>
      )}

      {error && <div className="form-error editor-error">{error}</div>}
      {quiz.questions.some((question) => question.openReportCount) && <details className="editor-report-queue" open={showReports} onToggle={(event) => setShowReports(event.currentTarget.open)}>
        <summary>Có báo cáo learner cần đối chiếu · Mở danh sách báo cáo</summary>
        {showReports && <QuestionReports key={quiz.questions.map((q) => `${q.id}:${q.openReportCount ?? 0}`).join(",")} quizId={quiz.id} onResolved={onRefresh} />}
      </details>}

      <button type="button" className="secondary editor-navigator-toggle" aria-controls="quiz-question-navigator" aria-expanded={navigatorExpanded}
        onClick={() => setNavigatorExpanded((open) => !open)}>{navigatorExpanded ? "Ẩn danh sách câu hỏi" : `Danh sách câu hỏi · Câu ${selectedIndex + 1} / ${quiz.questions.length}`}</button>
      <div className="quiz-editor-layout" data-navigator-open={navigatorExpanded}>
        <aside id="quiz-question-navigator" className="question-navigator">
          <div className="navigator-tools">
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm câu hỏi..." />
            <div>
              <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Tất cả</button>
              <button className={filter === "warning" ? "active warning" : ""} onClick={() => setFilter("warning")}>Cần duyệt ({warningCount})</button>
            </div>
          </div>

          {!quiz.attemptCount && <div className="bulk-review-tools">
            <label><input type="checkbox" aria-label="Chọn tất cả câu cần duyệt đang hiển thị"
              ref={(node) => { if (node) node.indeterminate = visibleSelectedCount > 0 && !allVisibleSelected; }}
              checked={allVisibleSelected} disabled={busy || !visibleReviewIds.length} onChange={toggleAllVisible} />
              Chọn tất cả đang hiển thị ({visibleReviewIds.length})</label>
            <span>Đã chọn {selectedReviewIds.length} câu{selectedReviewIds.length > visibleSelectedCount ? ` · ${selectedReviewIds.length - visibleSelectedCount} câu ngoài bộ lọc` : ""}</span>
            <button className="primary" disabled={busy || !selectedReviewIds.length} onClick={approveSelected}>Duyệt {selectedReviewIds.length} câu đã chọn</button>
            <button type="button" className="danger-button" disabled={busy || !selectedReviewIds.length} onClick={() => askDelete(selectedReviewIds)}>Xóa {selectedReviewIds.length} câu đã chọn</button>
            {!!selectedReviewIds.length && <button className="text-button" disabled={busy} onClick={() => { setReviewSelection(new Set()); setReviewRejected([]); }}>Bỏ chọn tất cả</button>}
            {!!activeRejected.length && <div className="bulk-review-rejected" role="status"><strong>Các câu chưa đủ điều kiện duyệt:</strong>
              <ul>{activeRejected.map((q) => <li key={q.id}><button type="button" disabled={busy} onClick={() => { setSelectedId(q.id); setAiError(""); }}>Câu {q.sourceNumber ?? quiz.questions.findIndex((item) => item.id === q.id) + 1}: {q.reason}</button></li>)}</ul>
            </div>}
          </div>}

          <div className="question-index-list" ref={navigator}>
            {filtered.map((question) => {
              const position = quiz.questions.findIndex((item) => item.id === question.id) + 1;
              return (
                <div key={question.id} className={`question-index-row ${!quiz.attemptCount ? "selectable" : ""}`}>
                  {!quiz.attemptCount && <input type="checkbox" aria-label={`Chọn câu ${position} để duyệt hoặc xóa`}
                    checked={question.reviewStatus === "needs_review" && reviewSelection.has(question.id)} disabled={busy || question.reviewStatus !== "needs_review"}
                    onChange={(event) => { const checked = event.target.checked; setReviewSelection((previous) => { const next = new Set(previous); if (checked) next.add(question.id); else next.delete(question.id); return next; }); }} />}
                <button
                  className={`question-index-button ${selected?.id === question.id ? "active" : ""} ${question.reviewStatus === "needs_review" ? "warning" : ""}`}
                  disabled={busy}
                  onClick={() => {
                    setSelectedId(question.id); setAiError(""); setNavigatorExpanded(false);
                    if (window.matchMedia("(max-width: 780px)").matches) requestAnimationFrame(() => {
                      editorPanel.current?.scrollIntoView({ block: "start" });
                      editorPanel.current?.focus({ preventScroll: true });
                    });
                  }}
                >
                  <span>{position}</span>
                  <div>
                    <strong>{question.prompt}</strong>
                    <small>{question.sourcePage ? `Trang ${question.sourcePage}` : "Câu thủ công"}</small>
                  </div>
                  <i>{question.reviewStatus === "needs_review" ? "!" : "✓"}</i>
                </button></div>
              );
            })}
          </div>

        </aside>

        <section className="question-editor-panel" ref={editorPanel} tabIndex={-1} aria-label="Chỉnh sửa câu hỏi">
          {selected ? (
            <form key={selected.id} onSubmit={saveQuestion} onChange={rememberQuestion}>
              <div className="question-editor-meta">
                <div>
                  <span className="eyebrow">CÂU {selectedIndex + 1} / {quiz.questions.length}</span>
                  <small>{selected.sourcePage ? `Nguồn: trang ${selected.sourcePage}${selected.sourceNumber ? ` · câu ${selected.sourceNumber}` : ""}` : "Câu hỏi được thêm thủ công"}</small>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className={selected.reviewStatus === "needs_review" ? "confidence warning" : "confidence"}>
                    {selected.reviewStatus === "needs_review" ? "Cần duyệt" : `${selected.confidence ?? 100}% tin cậy`}
                  </span>
                  {!quiz.attemptCount && (
                    <div style={{ display: 'inline-flex', gap: '4px' }}>
                      <button
                        type="button"
                        className="secondary"
                        style={{ padding: '2px 8px', fontSize: '0.8rem' }}
                        disabled={busy || selectedIndex === 0}
                        title="Di chuyển lên trên"
                        onClick={() => moveQuestion(selected.id, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        style={{ padding: '2px 8px', fontSize: '0.8rem' }}
                        disabled={busy || selectedIndex === quiz.questions.length - 1}
                        title="Di chuyển xuống dưới"
                        onClick={() => moveQuestion(selected.id, 1)}
                      >
                        ↓
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {selected.warnings?.length ? (
                <div className="question-warnings">
                  {selected.warnings.map((warning) => <span key={warning}>! {warning}</span>)}
                </div>
              ) : null}

              {selected.sourceDocumentId && <p><a href={`/api/documents?id=${encodeURIComponent(selected.sourceDocumentId)}#page=${selected.sourcePage ?? 1}`} target="_blank" rel="noreferrer">Đối chiếu PDF tại trang nguồn ↗</a></p>}

              {selected.reviewStatus === "needs_review" && !quiz.attemptCount && (
                <div className="question-review-banner">
                  <span>Câu này cần xem lại. Kiểm tra nội dung, đáp án và xác nhận nếu đã chính xác.</span>
                  <button
                    type="button"
                    className="approve-question-button"
                    disabled={busy}
                    onClick={() => approveQuestion(selected.id)}
                  >
                    ✓ Duyệt đạt câu này
                  </button>
                </div>
              )}

              <label>
                Chương
                <select name="chapterId" defaultValue={selectedDraft?.chapterId ?? selected.chapterId ?? ""} disabled={busy || quiz.attemptCount > 0}>
                  <option value="">Chưa phân chương</option>
                  {chapters.map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>{chapter.title} · {chapter.questionCount} câu</option>
                  ))}
                </select>
              </label>

              <label>
                Nội dung câu hỏi
                <textarea name="prompt" defaultValue={selectedDraft?.prompt ?? selected.prompt} rows={5} required disabled={busy || quiz.attemptCount > 0} />
              </label>

              <div className="editor-option-head">
                <strong>Các câu trả lời</strong>
                <small>{optionCount}/8 lựa chọn (Tick ô để chọn đáp án đúng)</small>
              </div>

              <div className="editor-option-list">
                {Array.from({ length: optionCount }, (_, index) => {
                  const isChecked = effectiveAnswers.includes(index);
                  return (
                    <label key={`${selected.id}-${index}`} className={isChecked ? "correct" : ""}>
                      <input
                        name="answers"
                        type="checkbox"
                        value={index}
                        checked={isChecked}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAiAnswers(prev => {
                            const curr = prev[selected.id] ?? selected.answers ?? [];
                            if (checked) return { ...prev, [selected.id]: [...curr, index] };
                            else return { ...prev, [selected.id]: curr.filter(i => i !== index) };
                          });
                        }}
                        disabled={busy || quiz.attemptCount > 0}
                      />
                      <span>{String.fromCharCode(65 + index)}</span>
                      <input
                        name={`option-${index}`}
                        defaultValue={selectedDraft?.options[index] ?? selected.options[index] ?? ""}
                        placeholder={`Nhập đáp án ${String.fromCharCode(65 + index)}`}
                        required
                        disabled={busy || quiz.attemptCount > 0}
                      />
                    </label>
                  );
                })}
              </div>

              <label>
                Giải thích khi xem đáp án
                <textarea
                  name="explanation"
                  value={effectiveExplanation}
                  onChange={e => setAiExplanation(prev => ({ ...prev, [selected.id]: e.target.value }))}
                  rows={3}
                  disabled={busy || quiz.attemptCount > 0}
                  placeholder="Không bắt buộc"
                />
              </label>

              {!quiz.attemptCount && (
                <div className="question-editor-actions">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="secondary add-answer-option"
                      disabled={busy || optionCount >= 8}
                      onClick={() => setOptionCounts((current) => ({ ...current, [selected.id]: Math.min(8, optionCount + 1) }))}
                    >
                      ＋ Thêm câu trả lời
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => perform("POST", { quizId: quiz.id, action: "duplicate-question", questionId: selected.id }, "Đã nhân bản câu hỏi.")}
                    >
                      Nhân bản
                    </button>
                    <button type="button" className="ai-solve-btn" disabled={busy} onClick={solveWithAI}>
                      {solvingId === selected.id ? "AI đang giải…" : "✨ Giải bằng AI"}
                    </button>
                    <button
                      type="button"
                      className="danger-link"
                      disabled={busy}
                      onClick={() => askDelete([selected.id])}
                    >
                      Xóa câu
                    </button>
                  </div>
                  <button className="primary" disabled={busy}>
                    {busy ? "Đang xử lý..." : "Lưu & xác nhận câu hỏi"}
                  </button>
                </div>
              )}
              {aiError && <p className="form-error" role="alert">{aiError}</p>}
            </form>
          ) : (
            <div className="empty-state">
              <span>✦</span>
              <strong>Quiz chưa có câu hỏi</strong>
              <p>Thêm câu hỏi mới hoặc lấy từ Ngân hàng câu hỏi để bắt đầu.</p>
            </div>
          )}
        </section>
      </div>

      {/* Modal: Chọn câu hỏi từ Ngân hàng câu hỏi */}
      {deleteSelection && <DeleteQuestionsDialog
        questions={quiz.questions.filter((q) => deleteSelection.includes(q.id))}
        hiddenCount={deleteSelection.filter((id) => !filtered.some((q) => q.id === id)).length}
        dirtyCount={deleteSelection.filter((id) => dirtyQuestionIds.has(id)).length}
        published={quiz.status === "published"} busy={busy} error={deleteError}
        onCancel={() => { if (!busy) setDeleteSelection(null); }} onConfirm={() => { void deleteQuestions(); }}
      />}
      {showBankModal && quiz.courseId && <QuestionBankPicker key={bankMode} mode={bankMode} onChanged={onRefresh} onManage={() => setBankMode("manage")} courseId={quiz.courseId} quizId={quiz.id}
        chapters={chapters} onClose={() => setShowBankModal(false)} onAdd={addFromBank} />}
    </>
  );
}
