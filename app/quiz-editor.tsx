"use client";

import Icon from "@/app/components/ui/Icon";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Chapter, Quiz } from "@/app/types";
import DeleteQuestionsDialog from "@/app/components/modals/DeleteQuestionsDialog";
import AiSuggestion, { AI_BULK_LIMIT, useAiSuggestions } from "@/app/ai-suggestion";
import QuestionBankPicker from "@/app/components/modals/QuestionBankPicker";
import { api } from "@/app/lib/api-client";
import { EMPTY_FORM, formFrom, formProblem, nextToReview, sameForm, toPayload, type QuestionForm } from "@/app/lib/question-form";
import { confirmDiscardUnsaved, setUnsavedChanges } from "@/app/lib/unsaved-guard";

type Selected = number | "new" | null;
const ENDPOINT = "/api/library/quizzes";
const aiTag = (status?: string) => status && <i className={`tag${status === "error" ? " warning" : ""}`}>{status === "done" ? "Có gợi ý AI" : status === "error" ? "AI lỗi" : status === "solving" ? "AI đang giải" : "Chờ AI"}</i>;
const letter = (index: number) => String.fromCharCode(65 + index);

export default function QuizEditor({ quiz, chapters, shared, canUseAi, initialQuestionId, onBack, onRefresh, onOpenQuiz, onTry, onNotice }: {
  quiz: Quiz;
  chapters: Chapter[];
  /** Whether other people can open the course; only then does hiding the quiz matter. */
  shared: boolean;
  canUseAi: boolean;
  initialQuestionId?: number;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onOpenQuiz: (quizId: number) => void;
  onTry: () => void;
  onNotice: (message: string) => void;
}) {
  const [selected, setSelected] = useState<Selected>(() => {
    const wanted = quiz.questions.find((question) => question.id === initialQuestionId) ?? quiz.questions.find((question) => question.reviewStatus === "needs_review") ?? quiz.questions[0];
    return wanted?.id ?? "new";
  });
  // Edits are kept per question, so looking at another question does not lose them.
  const [drafts, setDrafts] = useState<Record<string, QuestionForm>>({});
  const [filter, setFilter] = useState<"all" | "review">("all");
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const ai = useAiSuggestions();
  const [onlyHere, setOnlyHere] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<number[] | null>(null);
  const [showBank, setShowBank] = useState(false);
  const [showList, setShowList] = useState(false);
  const [title, setTitle] = useState(quiz.title);
  const [minutes, setMinutes] = useState(quiz.durationMinutes ? String(quiz.durationMinutes) : "");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const question = typeof selected === "number" ? quiz.questions.find((item) => item.id === selected) ?? quiz.questions[0] ?? null : null;
  const key = question ? String(question.id) : "new";
  const original = useMemo(() => question ? formFrom(question) : EMPTY_FORM, [question]);
  const form = drafts[key] ?? original;
  const position = question ? quiz.questions.indexOf(question) : -1;

  const dirtyKeys = Object.entries(drafts).filter(([id, draft]) => {
    const source = id === "new" ? null : quiz.questions.find((item) => String(item.id) === id);
    // The chapter is kept for the next new question, so alone it is not an edit worth warning about.
    return id === "new" ? !sameForm({ ...draft, chapterTitle: "" }, EMPTY_FORM) : source ? !sameForm(draft, formFrom(source)) : false;
  }).map(([id]) => id);
  const dirty = dirtyKeys.includes(key);
  const metaDirty = title.trim() !== quiz.title || (Number(minutes) || 0) !== quiz.durationMinutes;
  const anyDirty = dirtyKeys.length > 0 || metaDirty;

  useEffect(() => { window.scrollTo(0, 0); }, [quiz.id]);
  // Warn before reload/close and register the unsaved state for in-app navigation.
  useEffect(() => {
    setUnsavedChanges(anyDirty);
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);
  useEffect(() => () => setUnsavedChanges(false), []);

  useEffect(() => {
    const list = listRef.current, active = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !active) return;
    const box = list.getBoundingClientRect(), item = active.getBoundingClientRect();
    if (item.top < box.top) list.scrollTop -= box.top - item.top;
    else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
  }, [key, quiz.questions.length]);

  const toReview = quiz.questions.filter((item) => item.reviewStatus === "needs_review");
  const needle = search.trim().toLocaleLowerCase("vi");
  const visible = quiz.questions.filter((item) => (filter === "all" || item.reviewStatus === "needs_review")
    && (!needle || item.prompt.toLocaleLowerCase("vi").includes(needle) || String(item.sourceNumber ?? "") === needle));
  const pickedIds = quiz.questions.filter((item) => picked.has(item.id)).map((item) => item.id);
  const pickedReview = toReview.filter((item) => picked.has(item.id)).map((item) => item.id);
  const allPicked = visible.length > 0 && visible.every((item) => picked.has(item.id));

  const open = useCallback((next: Selected) => {
    setSelected(next); setError(""); setShowList(false);
    requestAnimationFrame(() => {
      if (next === "new") promptRef.current?.focus();
      else if (window.matchMedia("(max-width: 780px)").matches) formRef.current?.scrollIntoView({ block: "start" });
    });
  }, []);
  function edit(change: Partial<QuestionForm>) { setDrafts((previous) => ({ ...previous, [key]: { ...form, ...change } })); setError(""); }
  function forget(ids: string[]) { setDrafts((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => !ids.includes(id)))); }

  /** Every write goes through here: one at a time, with the error shown next to the save button. */
  async function run<T>(work: () => Promise<T>, fallback: string): Promise<T | null> {
    if (busy) return null;
    setBusy(true); setError("");
    try { return await work(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : fallback); return null; }
    finally { setBusy(false); }
  }
  const send = <T,>(method: string, body: Record<string, unknown>) => api<T>(ENDPOINT, { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ quizId: quiz.id, ...body }) });
  /** The change is stored even when reloading the list fails; say so instead of inviting a second try. */
  const reload = () => onRefresh().catch(() => { throw new Error("Đã lưu, nhưng chưa tải lại được danh sách. Hãy tải lại trang trước khi sửa tiếp."); });

  async function save(then: "stay" | "new") {
    const problem = formProblem(form);
    if (question && !dirty && question.reviewStatus !== "needs_review") { if (then === "new") open("new"); return; }
    if (problem) { setError(problem); return; }
    await run(async () => {
      if (!question) {
        const added = await send<{ questionId: number }>("POST", { action: "add", ...toPayload(form) });
        // Usually the next question belongs to the same chapter.
        setDrafts((previous) => ({ ...previous, new: { ...EMPTY_FORM, chapterTitle: form.chapterTitle } }));
        if (ai.states.new?.status === "done" || ai.states.new?.status === "error") ai.clear("new");
        await reload();
        if (then === "new") open("new"); else open(added.questionId);
        onNotice("Đã thêm câu hỏi.");
        return;
      }
      const wasReview = question.reviewStatus === "needs_review", next = wasReview ? nextToReview(quiz.questions, question.id) : null;
      const saved = await send<{ corrected: boolean }>("PATCH", { action: "question", questionId: question.id, onlyThisQuiz: onlyHere.has(question.id), ...toPayload(form) });
      setOnlyHere((previous) => new Set([...previous].filter((id) => id !== question.id)));
      try { await reload(); } finally { forget([key]); }
      if (then === "new") { setDrafts((previous) => ({ ...previous, new: previous.new ?? { ...EMPTY_FORM, chapterTitle: form.chapterTitle } })); open("new"); }
      else if (next) open(next.id);
      onNotice(saved.corrected ? "Đã lưu. Điểm các lần làm trước giữ nguyên, có ghi chú đáp án đã sửa." : wasReview && !next ? "Đã lưu. Không còn câu nào cần xem lại." : "Đã lưu câu hỏi.");
    }, "Chưa lưu được câu hỏi.");
  }

  async function approve(ids: number[]) {
    const unsaved = ids.find((id) => dirtyKeys.includes(String(id)));
    if (unsaved) { open(unsaved); setError("Câu này có thay đổi chưa lưu. Hãy bấm Lưu."); return; }
    await run(async () => {
      const next = ids.length === 1 ? nextToReview(quiz.questions, ids[0]) : null;
      const result = await send<{ approvedIds: number[]; rejected: { id: number; reason: string }[] }>("PATCH", { action: "approve-many", questionIds: ids });
      await reload();
      setPicked(new Set(result.rejected.map((item) => item.id)));
      if (result.approvedIds.length) onNotice(result.approvedIds.length === 1 ? "Đã xác nhận câu này đúng." : `Đã xác nhận ${result.approvedIds.length} câu.`);
      if (result.rejected.length) { open(result.rejected[0].id); setError(`${result.rejected.length > 1 ? `Còn ${result.rejected.length} câu chưa đủ nội dung. ` : ""}${result.rejected[0].reason}`); }
      else if (next) open(next.id);
    }, "Chưa xác nhận được.");
  }

  async function remove() {
    const ids = deleting;
    if (!ids?.length) return;
    await run(async () => {
      const { deletedIds } = await send<{ deletedIds: number[] }>("DELETE", { questionIds: ids });
      const gone = new Set(deletedIds), after = quiz.questions.slice(position + 1).find((item) => !gone.has(item.id)) ?? quiz.questions.find((item) => !gone.has(item.id));
      forget(deletedIds.map(String)); setPicked(new Set()); setDeleting(null);
      if (question && gone.has(question.id)) setSelected(after?.id ?? "new");
      await reload();
      onNotice(`Đã xóa ${deletedIds.length} câu khỏi quiz.`);
    }, "Chưa xóa được câu hỏi.");
  }

  async function saveMeta() {
    if (!title.trim()) { setError("Tên quiz không được để trống."); return; }
    await run(async () => { await send("PATCH", { action: "meta", title: title.trim(), durationMinutes: Number(minutes) || 0 }); await reload(); setTitle(title.trim()); onNotice("Đã lưu tên và thời gian."); }, "Chưa lưu được.");
  }
  const toggleVisible = () => run(async () => {
    const result = await send<{ skippedCount?: number }>("PATCH", { action: quiz.status === "published" ? "unpublish" : "publish" });
    await reload();
    onNotice(quiz.status === "published" ? "Bạn học không còn thấy quiz này." : `Bạn học đã thấy quiz này.${result.skippedCount ? ` ${result.skippedCount} câu chưa xong được bỏ qua.` : ""}`);
  }, "Chưa đổi được.");
  const move = (direction: -1 | 1) => question && run(async () => { await send("PATCH", { action: "move", questionId: question.id, direction }); await reload(); }, "Chưa đổi được thứ tự.");
  const duplicate = () => question && run(async () => {
    const copy = await send<{ questionId: number }>("POST", { action: "duplicate-question", questionId: question.id }); await reload(); open(copy.questionId); onNotice("Đã nhân bản câu hỏi xuống cuối quiz.");
  }, "Chưa nhân bản được.");
  const copyQuiz = async () => {
    if (!confirmDiscardUnsaved()) return;
    const copy = await run(() => send<{ quizId: number }>("POST", { action: "duplicate-quiz" }), "Chưa tạo được bản sao.");
    if (copy) { onNotice("Đã tạo bản sao."); onOpenQuiz(copy.quizId); }
  };

  const askAi = (ids: number[]) => ai.ask(quiz.questions.filter((item) => ids.includes(item.id)).slice(0, AI_BULK_LIMIT).map((item) => ({ key: String(item.id), form: drafts[String(item.id)] ?? formFrom(item) })));

  async function addFromBank(ids: number[]) {
    const result = await send<{ addedCount: number; questionId?: number }>("POST", { action: "add-from-bank", bankQuestionIds: ids });
    await reload();
    if (result.questionId) open(result.questionId);
    onNotice(`Đã thêm ${result.addedCount} câu từ ngân hàng.`);
  }

  function shortcut(event: KeyboardEvent<HTMLFormElement>) {
    if (busy) return;
    if (!(event.ctrlKey || event.metaKey)) {
      // Enter in a one-line field goes to the next field, like filling in a form on paper.
      if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
      event.preventDefault();
      const fields = [...event.currentTarget.querySelectorAll<HTMLElement>("textarea, input")];
      fields[fields.indexOf(event.target) + 1]?.focus();
      return;
    }
    if (event.key === "Enter") { event.preventDefault(); void save(question ? "stay" : "new"); }
    if (event.key.toLowerCase() === "s") { event.preventDefault(); void save("stay"); }
  }

  const review = question?.reviewStatus === "needs_review";
  return <div className="editor">
    <h1 className="sr-only">Soạn quiz {quiz.title}</h1>
    <button className="back-button" disabled={busy} onClick={() => { if (confirmDiscardUnsaved()) onBack(); }}>← Về khóa học</button>
    <header className="editor-head">
      <form className="editor-meta" onSubmit={(event) => { event.preventDefault(); void saveMeta(); }}>
        <label>Tên quiz<input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="editor-minutes">Phút làm bài<input type="number" min={0} max={600} value={minutes} placeholder="Không giới hạn" onChange={(event) => setMinutes(event.target.value)} /></label>
        {metaDirty && <button className="secondary" disabled={busy}>Lưu tên</button>}
      </form>
      <div className="editor-head-actions">
        {shared ? <label className="switch-line"><input type="checkbox" role="switch" checked={quiz.status === "published"} disabled={busy} onChange={() => void toggleVisible()} /><span>Bạn học thấy quiz này</span></label> : <span className="muted">Khóa chưa chia sẻ, chỉ bạn thấy quiz này.</span>}
        <button className="secondary" disabled={busy || !quiz.questions.length} onClick={onTry}>Ôn thử</button>
        <button className="text-button" disabled={busy} onClick={() => void copyQuiz()}>Tạo bản sao quiz</button>
      </div>
    </header>

    <button type="button" className="secondary editor-list-toggle" aria-expanded={showList} aria-controls="editor-list" onClick={() => setShowList((value) => !value)}>{showList ? "Đóng danh sách câu" : `Danh sách câu (${quiz.questions.length})`}</button>
    <div className="editor-layout" data-list-open={showList}>
      <aside id="editor-list" className="editor-list" aria-label="Danh sách câu hỏi">
        <div className="editor-list-tools">
          <button className="primary" disabled={busy} onClick={() => open("new")}>＋ Câu mới</button>
          <button className="secondary" disabled={busy} onClick={() => setShowBank(true)}>Lấy từ ngân hàng</button>
        </div>
        {quiz.questions.length > 0 && <>
          <input type="search" aria-label="Tìm câu hỏi" placeholder="Tìm câu hỏi" value={search} onChange={(event) => setSearch(event.target.value)} />
          <div className="editor-filter" role="group" aria-label="Lọc câu hỏi">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Tất cả {quiz.questions.length}</button>
            <button type="button" aria-pressed={filter === "review"} onClick={() => setFilter("review")}>Cần xem lại {toReview.length}</button>
            <button type="button" className="text-button" onClick={() => { setPicking(!picking); setPicked(new Set()); }}>{picking ? "Thôi chọn" : "Chọn nhiều"}</button>
          </div>
        </>}
        {picking && <div className="editor-bulk">
          <label><input type="checkbox" checked={allPicked} disabled={busy || !visible.length} onChange={() => setPicked((previous) => { const next = new Set(previous); for (const item of visible) { if (allPicked) next.delete(item.id); else next.add(item.id); } return next; })} /> Chọn {visible.length} câu đang hiện</label>
          <div><button className="secondary" disabled={busy || !pickedReview.length} onClick={() => void approve(pickedReview)}>Xác nhận đúng ({pickedReview.length})</button><button className="danger-button" disabled={busy || !pickedIds.length} onClick={() => { setError(""); setDeleting(pickedIds); }}>Xóa ({pickedIds.length})</button>
            {canUseAi && (ai.running ? <button type="button" className="secondary" onClick={ai.stop}>Dừng nhờ AI</button>
              : <button type="button" className="secondary" disabled={!pickedIds.length || pickedIds.length > AI_BULK_LIMIT} title={`Tối đa ${AI_BULK_LIMIT} câu mỗi lần`} onClick={() => void askAi(pickedIds)}>{pickedIds.length > AI_BULK_LIMIT ? `Nhờ AI: tối đa ${AI_BULK_LIMIT} câu` : `Nhờ AI gợi ý (${pickedIds.length})`}</button>)}</div>
          {ai.note && <p className="form-error" role="alert">{ai.note}</p>}
        </div>}
        <ol ref={listRef}>
          {visible.map((item) => <li key={item.id}>
            {picking && <input type="checkbox" aria-label={`Chọn câu ${quiz.questions.indexOf(item) + 1}`} checked={picked.has(item.id)} disabled={busy} onChange={() => setPicked((previous) => { const next = new Set(previous); if (!next.delete(item.id)) next.add(item.id); return next; })} />}
            <button type="button" aria-current={question?.id === item.id ? "true" : undefined} disabled={busy} onClick={() => open(item.id)}>
              <b>{quiz.questions.indexOf(item) + 1}</b><span>{item.prompt}</span>
              {aiTag(ai.states[String(item.id)]?.status)}
              {dirtyKeys.includes(String(item.id)) ? <i className="tag">Chưa lưu</i> : item.reviewStatus === "needs_review" && <i className="tag warning">{item.openReportCount ? "Bị báo sai" : "Xem lại"}</i>}
            </button>
          </li>)}
          {quiz.questions.length > 0 && !visible.length && <li className="muted">Không có câu nào khớp.</li>}
        </ol>
      </aside>

      <form ref={formRef} className="editor-form" onKeyDown={shortcut} onSubmit={(event) => { event.preventDefault(); void save(question ? "stay" : "new"); }}>
        <div className="editor-form-head">
          <h2>{question ? `Câu ${position + 1} / ${quiz.questions.length}` : "Câu mới"}</h2>
          {question && <div className="editor-form-tools">
            <button type="button" className="icon-button" aria-label="Câu trước" title="Câu trước" disabled={busy || position === 0} onClick={() => open(quiz.questions[position - 1].id)}>←</button>
            <button type="button" className="icon-button" aria-label="Câu sau" title="Câu sau" disabled={busy || position === quiz.questions.length - 1} onClick={() => open(quiz.questions[position + 1].id)}>→</button>
          </div>}
        </div>

        {question && review && <div className="editor-review" role="note">
          <div><strong>{question.openReportCount ? "Bạn học báo câu này có vấn đề" : "Câu này cần xem lại"}</strong>
            {!!question.warnings?.length && <ul>{question.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
            <small>{question.openReportCount ? "Câu bị báo sai không vào đề luyện tập cho tới khi bạn kiểm tra xong." : "Câu cần xem lại sẽ được bỏ qua khi ôn tập và làm bài."}</small></div>
          {!dirty && !formProblem(form) && <button type="button" className="secondary" disabled={busy} onClick={() => void approve([question.id])}>Đã đúng, giữ nguyên</button>}
        </div>}
        {question?.sourceDocumentId && <a className="text-link" href={`/api/documents?id=${encodeURIComponent(question.sourceDocumentId)}#page=${question.sourcePage ?? 1}`} target="_blank" rel="noreferrer">Mở PDF trang {question.sourcePage ?? 1}{question.sourceNumber ? `, câu ${question.sourceNumber}` : ""} ↗</a>}

        <label>Câu hỏi<textarea ref={promptRef} rows={3} value={form.prompt} disabled={busy} onChange={(event) => edit({ prompt: event.target.value })} /></label>

        <fieldset className="editor-options" disabled={busy}><legend>Lựa chọn <small>bấm chữ cái để đánh dấu đáp án đúng, có thể chọn nhiều</small></legend>
          {form.options.map((option, index) => { const correct = form.answers.includes(index); return <div key={index} className={correct ? "correct" : ""}>
            <button type="button" role="checkbox" aria-checked={correct} aria-label={`${letter(index)} là đáp án đúng`} onClick={() => edit({ answers: correct ? form.answers.filter((value) => value !== index) : [...form.answers, index] })}>{correct ? "✓" : letter(index)}</button>
            <input aria-label={`Lựa chọn ${letter(index)}`} value={option} onChange={(event) => edit({ options: form.options.map((value, item) => item === index ? event.target.value : value) })} />
            {form.options.length > 2 && <button type="button" tabIndex={-1} className="icon-button" aria-label={`Bỏ lựa chọn ${letter(index)}`} onClick={() => edit({ options: form.options.filter((_, item) => item !== index), answers: form.answers.filter((value) => value !== index).map((value) => value > index ? value - 1 : value) })}><Icon name="close" size={18} /></button>}
          </div>; })}
          {form.options.length < 8 && <button type="button" className="text-button" onClick={() => edit({ options: [...form.options, ""] })}>＋ Thêm lựa chọn</button>}
        </fieldset>

        {canUseAi && <AiSuggestion form={form} state={ai.states[key]} running={ai.running} onAsk={() => void ai.ask([{ key, form }])} onStop={ai.stop} onDismiss={() => ai.clear(key)}
          onUse={(change) => { edit(change); ai.clear(key); onNotice("Đã điền gợi ý. Hãy kiểm tra rồi bấm Lưu."); }} />}

        <label>Giải thích <small>(không bắt buộc)</small><textarea rows={2} value={form.explanation} disabled={busy} onChange={(event) => edit({ explanation: event.target.value })} /></label>
        <label>Chương <small>(không bắt buộc)</small><input list="editor-chapters" maxLength={180} value={form.chapterTitle} disabled={busy} placeholder="Gõ tên mới hoặc chọn chương có sẵn" onChange={(event) => edit({ chapterTitle: event.target.value })} /><datalist id="editor-chapters">{chapters.map((chapter) => <option key={chapter.id} value={chapter.title} />)}</datalist></label>

        {question && dirty && !!question.otherQuizCount && <div className="editor-scope">
          <label className="switch-line"><input type="checkbox" role="switch" checked={onlyHere.has(question.id)} disabled={busy} onChange={(event) => { const checked = event.target.checked; setOnlyHere((previous) => { const next = new Set(previous); if (checked) next.add(question.id); else next.delete(question.id); return next; }); }} /><span>Chỉ sửa ở quiz này</span></label>
          <small>{onlyHere.has(question.id) ? "Câu này sẽ tách thành một câu riêng trong ngân hàng. Bản cũ và các quiz khác giữ nguyên." : `Câu này còn nằm trong ${question.otherQuizCount} quiz khác. Lưu sẽ sửa câu trong ngân hàng; quiz khác có đáp án khác sẽ được nhắc xem lại.`}</small>
        </div>}
        <div className="editor-extra">
          {question && <><button type="button" className="text-button" disabled={busy || position === 0} onClick={() => void move(-1)}>Chuyển lên</button><button type="button" className="text-button" disabled={busy || position === quiz.questions.length - 1} onClick={() => void move(1)}>Chuyển xuống</button><button type="button" className="text-button" disabled={busy || review} onClick={() => void duplicate()}>Nhân bản</button><button type="button" className="text-button danger" disabled={busy} onClick={() => { setError(""); setDeleting([question.id]); }}>Xóa câu</button></>}
        </div>

        <footer className="editor-save">
          {error ? <p className="form-error" role="alert">{error}</p> : <span className="muted" role="status">{busy ? "Đang lưu…" : dirty ? "Chưa lưu" : question ? "Đã lưu" : "Câu mới"}{dirtyKeys.length > (dirty ? 1 : 0) ? ` · ${dirtyKeys.length - (dirty ? 1 : 0)} câu khác chưa lưu` : ""}</span>}
          <div>
            {dirty && question && <button type="button" className="text-button" disabled={busy} onClick={() => { forget([key]); setError(""); }}>Bỏ thay đổi</button>}
            {question ? <>
              <button type="button" className="secondary" disabled={busy} onClick={() => void save("new")}>{dirty || review ? "Lưu & thêm câu mới" : "＋ Câu mới"}</button>
              <button type="button" className="primary" title="Ctrl+Enter" disabled={busy || !dirty && !review} onClick={() => void save("stay")}>{review && toReview.length > 1 ? "Lưu & sang câu kế" : "Lưu"}</button>
            </> : <>
              <button type="button" className="secondary" disabled={busy} onClick={() => void save("stay")}>Lưu</button>
              <button type="button" className="primary" title="Ctrl+Enter" disabled={busy} onClick={() => void save("new")}>Lưu & thêm câu mới</button>
            </>}
          </div>
        </footer>
      </form>
    </div>

    {deleting && <DeleteQuestionsDialog questions={quiz.questions.filter((item) => deleting.includes(item.id))} hiddenCount={deleting.filter((id) => picking && !visible.some((item) => item.id === id)).length}
      dirtyCount={deleting.filter((id) => dirtyKeys.includes(String(id))).length} busy={busy} error={error} onCancel={() => { if (!busy) { setDeleting(null); setError(""); } }} onConfirm={() => void remove()} />}
    {showBank && <QuestionBankPicker courseId={quiz.courseId} quizId={quiz.id} chapters={chapters} onClose={() => setShowBank(false)} onAdd={addFromBank} />}
  </div>;
}
