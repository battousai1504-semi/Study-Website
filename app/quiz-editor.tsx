"use client";

import { FormEvent, useMemo, useState } from "react";
import QuestionReports from "@/app/components/admin/QuestionReports";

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

type BankQuestion = {
  id: number;
  courseId: number;
  chapterId: number | null;
  chapterTitle: string | null;
  prompt: string;
  explanation: string;
  sourcePage: number | null;
  sourceNumber: number | null;
  confidence: number;
  reviewStatus: string;
  warnings: string[];
  options: { content: string; isCorrect: boolean }[];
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
  const [selectedId, setSelectedId] = useState(firstWarning?.id ?? quiz.questions[0]?.id ?? null);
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

  // Question bank picker state
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankQuestions, setBankQuestions] = useState<BankQuestion[]>([]);
  const [loadingBank, setLoadingBank] = useState(false);
  const [bankChapterFilter, setBankChapterFilter] = useState<number | "all">("all");
  const [bankSearch, setBankSearch] = useState("");
  const [selectedBankIds, setSelectedBankIds] = useState<Set<number>>(new Set());

  const activeSelectedId = selectedId && quiz.questions.some((question) => question.id === selectedId)
    ? selectedId
    : quiz.questions[0]?.id ?? null;
  const selected = quiz.questions.find((question) => question.id === activeSelectedId) ?? null;
  const selectedIndex = selected ? quiz.questions.findIndex((question) => question.id === selected.id) : -1;
  const optionCount = selected ? optionCounts[selected.id] ?? selected.options.length : 0;
  
  const filtered = useMemo(() => quiz.questions.filter((question) => {
    const matchesFilter = filter === "all" || question.reviewStatus === "needs_review";
    const needle = search.trim().toLocaleLowerCase("vi");
    return matchesFilter && (!needle || question.prompt.toLocaleLowerCase("vi").includes(needle) || String(question.sourceNumber ?? "").includes(needle));
  }), [filter, quiz.questions, search]);
  
  const warningCount = quiz.questions.filter((question) => question.reviewStatus === "needs_review").length;
  const selectedReviewIds = quiz.questions.filter((q) => q.reviewStatus === "needs_review" && !q.openReportCount && reviewSelection.has(q.id)).map((q) => q.id);
  const visibleReviewIds = filtered.filter((q) => q.reviewStatus === "needs_review" && !q.openReportCount).map((q) => q.id);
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

  // Open bank question picker modal
  async function openBankPicker() {
    setShowBankModal(true);
    setSelectedBankIds(new Set());
    setLoadingBank(true);
    setError("");
    try {
      const courseId = quiz.courseId;
      if (!courseId) throw new Error("Không xác định được khóa học.");
      const res = await request<{ questions: BankQuestion[] }>(`/api/admin/question-bank?courseId=${courseId}`);
      // Filter out bank items already in this quiz
      const existingBankIds = new Set(quiz.questions.map(q => q.bankQuestionId).filter(Boolean));
      setBankQuestions(res.questions.filter(q => !existingBankIds.has(q.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải ngân hàng câu hỏi.");
    } finally {
      setLoadingBank(false);
    }
  }

  async function addSelectedFromBank() {
    if (selectedBankIds.size === 0) return;
    const success = await perform("POST", {
      quizId: quiz.id,
      action: "add-from-bank",
      bankQuestionIds: Array.from(selectedBankIds),
    }, `Đã thêm thành công ${selectedBankIds.size} câu hỏi từ ngân hàng vào quiz.`);
    if (success) {
      setShowBankModal(false);
    }
  }

  const effectiveAnswers = selected
    ? (aiAnswers[selected.id] !== undefined ? aiAnswers[selected.id] : (selected.answers ?? []))
    : [];
  const effectiveExplanation = selected
    ? (aiExplanation[selected.id] !== undefined ? aiExplanation[selected.id] : selected.explanation)
    : "";

  const filteredBankQuestions = useMemo(() => {
    return bankQuestions.filter(q => {
      const matchChapter = bankChapterFilter === "all" || q.chapterId === bankChapterFilter;
      const needle = bankSearch.trim().toLowerCase();
      const matchSearch = !needle || q.prompt.toLowerCase().includes(needle);
      return matchChapter && matchSearch;
    });
  }, [bankQuestions, bankChapterFilter, bankSearch]);

  return (
    <>
      <button className="back-button" disabled={busy} onClick={onBack}>← Trở về khóa học</button>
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
        {showReports && <QuestionReports quizId={quiz.id} onResolved={onRefresh} />}
      </details>}

      <div className="quiz-editor-layout">
        <aside className="question-navigator">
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
            {!!selectedReviewIds.length && <button className="text-button" disabled={busy} onClick={() => { setReviewSelection(new Set()); setReviewRejected([]); }}>Bỏ chọn tất cả</button>}
            {!!activeRejected.length && <div className="bulk-review-rejected" role="status"><strong>Các câu chưa đủ điều kiện duyệt:</strong>
              <ul>{activeRejected.map((q) => <li key={q.id}><button type="button" disabled={busy} onClick={() => { setSelectedId(q.id); setAiError(""); }}>Câu {q.sourceNumber ?? quiz.questions.findIndex((item) => item.id === q.id) + 1}: {q.reason}</button></li>)}</ul>
            </div>}
          </div>}

          <div className="question-index-list">
            {filtered.map((question) => {
              const position = quiz.questions.findIndex((item) => item.id === question.id) + 1;
              return (
                <div key={question.id} className={`question-index-row ${!quiz.attemptCount ? "selectable" : ""}`}>
                  {!quiz.attemptCount && <input type="checkbox" aria-label={`Chọn câu ${position} để duyệt`}
                    checked={question.reviewStatus === "needs_review" && reviewSelection.has(question.id)} disabled={busy || question.reviewStatus !== "needs_review" || !!question.openReportCount}
                    onChange={(event) => { const checked = event.target.checked; setReviewSelection((previous) => { const next = new Set(previous); if (checked) next.add(question.id); else next.delete(question.id); return next; }); }} />}
                <button
                  className={`question-index-button ${selected?.id === question.id ? "active" : ""} ${question.reviewStatus === "needs_review" ? "warning" : ""}`}
                  disabled={busy}
                  onClick={() => { setSelectedId(question.id); setAiError(""); }}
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

          {!quiz.attemptCount && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              <button className="secondary wide add-question" disabled={busy} onClick={() => perform("POST", { quizId: quiz.id, action: "add" }, "Đã thêm câu hỏi mới.")}>
                ＋ Thêm câu hỏi trống
              </button>
              <button className="secondary wide" style={{ borderColor: 'var(--brand)', color: 'var(--brand)' }} disabled={busy} onClick={openBankPicker}>
                📥 Chọn từ Ngân hàng câu hỏi
              </button>
            </div>
          )}
        </aside>

        <section className="question-editor-panel">
          {selected ? (
            <form key={selected.id} onSubmit={saveQuestion} onChange={() => setDirtyQuestionIds((previous) => new Set([...previous, selected.id]))}>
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

              {selected.reviewStatus === "needs_review" && !selected.openReportCount && !quiz.attemptCount && (
                <div style={{ padding: '0.75rem', background: 'rgba(234, 179, 8, 0.1)', border: '1px solid rgba(234, 179, 8, 0.3)', borderRadius: '6px', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.9rem', color: '#eab308' }}>⚠️ Câu này đang được đánh dấu cần xem lại. Bạn có thể kiểm tra nội dung hoặc duyệt nhanh nếu đã chính xác.</span>
                  <button
                    type="button"
                    style={{ background: '#16a34a', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}
                    disabled={busy}
                    onClick={() => approveQuestion(selected.id)}
                  >
                    ✓ Duyệt đạt câu này
                  </button>
                </div>
              )}

              <label>
                Chương
                <select name="chapterId" defaultValue={selected.chapterId ?? ""} disabled={busy || quiz.attemptCount > 0}>
                  <option value="">Chưa phân chương</option>
                  {chapters.map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>{chapter.title} · {chapter.questionCount} câu</option>
                  ))}
                </select>
              </label>

              <label>
                Nội dung câu hỏi
                <textarea name="prompt" defaultValue={selected.prompt} rows={5} required disabled={busy || quiz.attemptCount > 0} />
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
                        defaultValue={selected.options[index] ?? ""}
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
                      onClick={() => {
                        if (confirm("Xóa câu hỏi này khỏi quiz?")) perform("DELETE", { quizId: quiz.id, questionId: selected.id }, "Đã xóa câu hỏi.");
                      }}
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
      {showBankModal && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowBankModal(false); }}>
          <div className="modal" style={{ maxWidth: '850px', width: '92%', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
            <div className="modal-head">
              <div>
                <span className="eyebrow">NGÂN HÀNG CÂU HỎI KHÓA HỌC</span>
                <h2>Chọn câu hỏi thêm vào Quiz</h2>
              </div>
              <button type="button" onClick={() => setShowBankModal(false)}>×</button>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Tìm nội dung câu hỏi..."
                value={bankSearch}
                onChange={e => setBankSearch(e.target.value)}
                style={{ flex: 1, minWidth: '220px' }}
              />
              <select
                value={bankChapterFilter}
                onChange={e => setBankChapterFilter(e.target.value === "all" ? "all" : Number(e.target.value))}
                style={{ width: 'auto' }}
              >
                <option value="all">Tất cả các chương</option>
                {chapters.map(ch => (
                  <option key={ch.id} value={ch.id}>{ch.title}</option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: '0.85rem', padding: '6px 12px' }}
                  onClick={() => {
                    const allIds = new Set(filteredBankQuestions.map(q => q.id));
                    setSelectedBankIds(allIds);
                  }}
                >
                  Chọn tất cả ({filteredBankQuestions.length})
                </button>
                {selectedBankIds.size > 0 && (
                  <button
                    type="button"
                    className="secondary"
                    style={{ fontSize: '0.85rem', padding: '6px 12px' }}
                    onClick={() => setSelectedBankIds(new Set())}
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '6px', padding: '0.5rem', marginBottom: '1rem' }}>
              {loadingBank ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-light)' }}>Đang tải ngân hàng câu hỏi...</div>
              ) : filteredBankQuestions.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-light)' }}>
                  Không tìm thấy câu hỏi phù hợp hoặc tất cả câu hỏi đã có trong quiz này.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {filteredBankQuestions.map(q => {
                    const isSelected = selectedBankIds.has(q.id);
                    return (
                      <div
                        key={q.id}
                        onClick={() => {
                          setSelectedBankIds(prev => {
                            const next = new Set(prev);
                            if (next.has(q.id)) next.delete(q.id);
                            else next.add(q.id);
                            return next;
                          });
                        }}
                        style={{
                          padding: '0.85rem',
                          borderRadius: '6px',
                          border: isSelected ? '1px solid var(--brand)' : '1px solid var(--border)',
                          background: isSelected ? 'rgba(139, 92, 246, 0.08)' : 'var(--surface)',
                          cursor: 'pointer',
                          display: 'flex',
                          gap: '0.75rem',
                          alignItems: 'flex-start',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}} // handled by parent div
                          style={{ marginTop: '4px' }}
                        />
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.35rem' }}>
                            <span style={{ fontSize: '0.75rem', padding: '2px 6px', background: 'var(--border)', borderRadius: '4px' }}>
                              {q.chapterTitle ?? "Chưa phân chương"}
                            </span>
                            {q.sourcePage && (
                              <small style={{ color: 'var(--text-light)' }}>Trang {q.sourcePage}</small>
                            )}
                          </div>
                          <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: '0.5rem' }}>{q.prompt}</div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.35rem', fontSize: '0.85rem' }}>
                            {q.options.map((opt, i) => (
                              <div key={i} style={{ color: opt.isCorrect ? '#16a34a' : 'var(--text-light)', fontWeight: opt.isCorrect ? 600 : 'normal' }}>
                                {String.fromCharCode(65 + i)}. {opt.content} {opt.isCorrect && "✓"}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.9rem', color: 'var(--text-light)' }}>
                Đã chọn: <strong>{selectedBankIds.size}</strong> câu hỏi
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" className="secondary" onClick={() => setShowBankModal(false)}>Hủy</button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || selectedBankIds.size === 0}
                  onClick={addSelectedFromBank}
                >
                  {busy ? "Đang thêm..." : `Thêm ${selectedBankIds.size} câu vào Quiz`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
