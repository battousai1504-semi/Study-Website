"use client";

import { FormEvent, useMemo, useState } from "react";

type Question = {
  id: number;
  prompt: string;
  explanation: string;
  options: string[];
  answer?: number;
  sourcePage?: number | null;
  sourceNumber?: number | null;
  confidence?: number;
  reviewStatus?: "ready" | "needs_review";
  warnings?: string[];
  chapterId?: number | null;
  chapterTitle?: string | null;
};
type Quiz = {
  id: number;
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
  const [selectedId, setSelectedId] = useState(firstWarning?.id ?? quiz.questions[0]?.id ?? null);
  const [filter, setFilter] = useState<"all" | "warning">("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [optionCounts, setOptionCounts] = useState<Record<number, number>>({});
  const activeSelectedId = selectedId && quiz.questions.some((question) => question.id === selectedId)
    ? selectedId
    : quiz.questions[0]?.id ?? null;
  const selected = quiz.questions.find((question) => question.id === activeSelectedId) ?? null;
  const optionCount = selected ? optionCounts[selected.id] ?? selected.options.length : 0;
  const filtered = useMemo(() => quiz.questions.filter((question) => {
    const matchesFilter = filter === "all" || question.reviewStatus === "needs_review";
    const needle = search.trim().toLocaleLowerCase("vi");
    return matchesFilter && (!needle || question.prompt.toLocaleLowerCase("vi").includes(needle) || String(question.sourceNumber ?? "").includes(needle));
  }), [filter, quiz.questions, search]);
  const warningCount = quiz.questions.filter((question) => question.reviewStatus === "needs_review").length;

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

  async function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    await perform("PATCH", {
      quizId: quiz.id,
      action: "question",
      questionId: selected.id,
      prompt: form.get("prompt"),
      explanation: form.get("explanation"),
      options: Array.from({ length: optionCount }, (_, index) => String(form.get(`option-${index}`))),
      answer: Number(form.get("answer")),
      chapterId: Number(form.get("chapterId")) || null,
    }, "Đã lưu và xác nhận câu hỏi.");
  }

  async function saveTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await perform("PATCH", { quizId: quiz.id, action: "meta", title: form.get("title") }, "Đã đổi tên quiz.");
  }

  return <>
    <button className="back-button" onClick={onBack}>← Trở về khóa học</button>
    <section className="editor-heading">
      <form onSubmit={saveTitle}><span className="eyebrow">TRÌNH DUYỆT QUIZ</span><input name="title" defaultValue={quiz.title} aria-label="Tên quiz" /><button className="secondary" disabled={busy}>Lưu tên</button></form>
      <div className="editor-actions"><span className={`quiz-status ${quiz.status}`}>{quiz.status === "published" ? "Đang mở" : "Bản nháp"}</span>{quiz.status === "published" ? <button className="secondary" disabled={busy} onClick={() => perform("PATCH", { quizId: quiz.id, action: "unpublish" }, "Đã chuyển quiz về bản nháp.")}>Ẩn quiz</button> : <button className="primary" disabled={busy || !quiz.questions.length} onClick={() => perform("PATCH", { quizId: quiz.id, action: "publish" }, "Quiz đã được xuất bản cho learner.")}>Xuất bản quiz</button>}</div>
    </section>
    <div className="editor-summary"><span><strong>{quiz.questions.length}</strong> câu hỏi</span><span className={warningCount ? "has-warning" : ""}><strong>{warningCount}</strong> cần duyệt</span><span><strong>{quiz.attemptCount}</strong> lượt làm</span></div>
    {quiz.attemptCount > 0 && <div className="editor-lock"><span>⌁</span><p><strong>Quiz đã có bài làm nên nội dung được khóa.</strong><br />Tạo một bản sao nháp để sửa mà không làm thay đổi lịch sử kết quả.</p><button className="secondary" disabled={busy} onClick={() => perform("POST", { quizId: quiz.id, action: "duplicate-quiz" }, "Đã tạo bản sao để chỉnh sửa.")}>Tạo bản sao</button></div>}
    {error && <div className="form-error editor-error">{error}</div>}
    <div className="quiz-editor-layout">
      <aside className="question-navigator">
        <div className="navigator-tools"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm câu hỏi..." /><div><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Tất cả</button><button className={filter === "warning" ? "active warning" : ""} onClick={() => setFilter("warning")}>Cần duyệt ({warningCount})</button></div></div>
        <div className="question-index-list">{filtered.map((question) => {
          const position = quiz.questions.findIndex((item) => item.id === question.id) + 1;
          return <button key={question.id} className={`${selected?.id === question.id ? "active" : ""} ${question.reviewStatus === "needs_review" ? "warning" : ""}`} onClick={() => setSelectedId(question.id)}><span>{position}</span><div><strong>{question.prompt}</strong><small>{question.sourcePage ? `Trang ${question.sourcePage}` : "Câu thủ công"}</small></div><i>{question.reviewStatus === "needs_review" ? "!" : "✓"}</i></button>;
        })}</div>
        {!quiz.attemptCount && <button className="secondary wide add-question" disabled={busy} onClick={() => perform("POST", { quizId: quiz.id, action: "add" }, "Đã thêm câu hỏi mới.")}>＋ Thêm câu hỏi</button>}
      </aside>
      <section className="question-editor-panel">
        {selected ? <form key={selected.id} onSubmit={saveQuestion}>
          <div className="question-editor-meta"><div><span className="eyebrow">CÂU {quiz.questions.findIndex((question) => question.id === selected.id) + 1}</span><small>{selected.sourcePage ? `Nguồn: trang ${selected.sourcePage}${selected.sourceNumber ? ` · câu ${selected.sourceNumber}` : ""}` : "Câu hỏi được thêm thủ công"}</small></div><span className={selected.reviewStatus === "needs_review" ? "confidence warning" : "confidence"}>{selected.reviewStatus === "needs_review" ? "Cần duyệt" : `${selected.confidence ?? 100}% tin cậy`}</span></div>
          {selected.warnings?.length ? <div className="question-warnings">{selected.warnings.map((warning) => <span key={warning}>! {warning}</span>)}</div> : null}
          <label>Chương<select name="chapterId" defaultValue={selected.chapterId ?? ""} disabled={quiz.attemptCount > 0}><option value="">Chưa phân chương</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title} · {chapter.questionCount} câu</option>)}</select></label>
          <label>Nội dung câu hỏi<textarea name="prompt" defaultValue={selected.prompt} rows={5} required disabled={quiz.attemptCount > 0} /></label>
          <div className="editor-option-head"><strong>Các câu trả lời</strong><small>{optionCount}/8 lựa chọn</small></div>
          <div className="editor-option-list">{Array.from({ length: optionCount }, (_, index) => <label key={`${selected.id}-${index}`} className={selected.answer === index ? "correct" : ""}><input name="answer" type="radio" value={index} defaultChecked={selected.answer === index} required disabled={quiz.attemptCount > 0} /><span>{String.fromCharCode(65 + index)}</span><input name={`option-${index}`} defaultValue={selected.options[index] ?? ""} placeholder={`Nhập đáp án ${String.fromCharCode(65 + index)}`} required disabled={quiz.attemptCount > 0} /></label>)}</div>
          <label>Giải thích sau khi nộp bài<textarea name="explanation" defaultValue={selected.explanation} rows={3} disabled={quiz.attemptCount > 0} placeholder="Không bắt buộc" /></label>
          {!quiz.attemptCount && <div className="question-editor-actions"><div><button type="button" className="secondary add-answer-option" disabled={busy || optionCount >= 8} onClick={() => setOptionCounts((current) => ({ ...current, [selected.id]: Math.min(8, optionCount + 1) }))}>＋ Thêm câu trả lời</button><button type="button" className="secondary" disabled={busy} onClick={() => perform("POST", { quizId: quiz.id, action: "duplicate-question", questionId: selected.id }, "Đã nhân bản câu hỏi.")}>Nhân bản</button><button type="button" className="danger-link" disabled={busy} onClick={() => { if (confirm("Xóa câu hỏi này?")) perform("DELETE", { quizId: quiz.id, questionId: selected.id }, "Đã xóa câu hỏi."); }}>Xóa</button></div><button className="primary" disabled={busy}>{busy ? "Đang lưu..." : "Lưu & xác nhận câu hỏi"}</button></div>}
        </form> : <div className="empty-state"><span>✦</span><strong>Quiz chưa có câu hỏi</strong><p>Thêm câu hỏi mới để bắt đầu.</p></div>}
      </section>
    </div>
  </>;
}
