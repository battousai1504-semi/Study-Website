"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { useEffect, useRef, useState } from "react";
import BankArchiveDialog from "./BankArchiveDialog";

export type BankQuestion = {
  id: number; courseId: number; chapterId: number | null; chapterTitle: string | null;
  prompt: string; explanation: string; sourcePage: number | null; sourceNumber: number | null;
  reviewStatus: string; warnings: string[];
  options: { content: string; isCorrect: boolean }[];
};
type BankPage = { questions: BankQuestion[]; nextCursor: number | null };

export default function QuestionBankPicker({ courseId, quizId, chapters, onClose, onAdd, mode = "pick", onChanged, onManage }: {
  courseId: number; quizId?: number; chapters: { id: number; title: string }[];
  onClose: () => void; onAdd?: (ids: number[]) => Promise<void>; mode?: "pick" | "manage";
  onChanged?: () => Promise<void>; onManage?: () => void;
}) {
  const manage = mode === "manage";
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const selectAll = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const [search, setSearch] = useState("");
  const [chapter, setChapter] = useState("all");
  const [review, setReview] = useState("all");
  const [page, setPage] = useState<BankPage>({ questions: [], nextCursor: null });
  const [selection, setSelection] = useState<Map<number, BankQuestion>>(new Map());
  const [scope, setScope] = useState("active");
  const [action, setAction] = useState<{ questions: BankQuestion[]; restore: boolean } | null>(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const [retry, setRetry] = useState(0);
  const params = new URLSearchParams({ courseId: String(courseId), search: search.trim(), chapterId: chapter, review, limit: "30", scope: manage ? scope : "active" });
  if (!manage && quizId) params.set("quizId", String(quizId));
  const query = params.toString();
  const [loadedQuery, setLoadedQuery] = useState("");
  const current = query === loadedQuery;
  const questions = current ? page.questions : [];
  const pending = loading || !current;
  const visibleSelected = questions.filter((q) => selection.has(q.id)).length;
  const allSelected = questions.length > 0 && visibleSelected === questions.length;
  const outsideCount = selection.size - visibleSelected;

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal(); searchInput.current?.focus();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      element?.close(); document.body.style.overflow = oldOverflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = visibleSelected > 0 && !allSelected;
  }, [visibleSelected, allSelected]);

  useEffect(() => {
    const version = ++generation.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setLoadError("");
      try {
        const response = await fetch(`/api/admin/question-bank?${query}`, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Không thể tải ngân hàng câu hỏi.");
        if (version !== generation.current) return;
        setPage(result); setLoadedQuery(query);
        if (list.current) list.current.scrollTop = 0;
      } catch (error) {
        if (controller.signal.aborted || version !== generation.current) return;
        setPage({ questions: [], nextCursor: null }); setLoadedQuery(query);
        setLoadError(error instanceof Error ? error.message : "Không thể tải ngân hàng câu hỏi.");
      } finally { if (version === generation.current && !controller.signal.aborted) setLoading(false); }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); generation.current = version + 1; };
  }, [query, retry]);

  async function loadMore() {
    if (pending || !page.nextCursor) return;
    const version = generation.current;
    setLoading(true); setLoadError("");
    try {
      const response = await fetch(`/api/admin/question-bank?${query}&cursor=${page.nextCursor}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Chưa tải thêm được câu hỏi.");
      if (version === generation.current) setPage((previous) => ({ questions: [...previous.questions, ...result.questions], nextCursor: result.nextCursor }));
    } catch (error) {
      if (version === generation.current) setLoadError(error instanceof Error ? error.message : "Chưa tải thêm được câu hỏi.");
    } finally { if (version === generation.current) setLoading(false); }
  }

  function toggle(id: number) {
    setAddError("");
    setSelection((previous) => { const next = new Map(previous); const question = questions.find((q) => q.id === id); if (next.has(id)) next.delete(id); else if (next.size < 1500 && question) next.set(id, question); return next; });
  }
  function toggleLoaded() {
    setAddError("");
    setSelection((previous) => {
      const next = new Map(previous);
      for (const q of questions) { if (allSelected) next.delete(q.id); else if (next.size < 1500) next.set(q.id, q); }
      return next;
    });
  }
  async function add() {
    if (adding || !selection.size || !onAdd) return;
    setAdding(true); setAddError("");
    try { await onAdd([...selection.keys()]); onClose(); }
    catch (error) { setAddError(error instanceof Error ? error.message : "Chưa thêm được câu hỏi. Lựa chọn của bạn vẫn được giữ."); }
    finally { setAdding(false); }
  }

  async function changeArchive() {
    if (!action || adding) return;
    setAdding(true); setActionError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/question-bank", {
        method: action.restore ? "PATCH" : "DELETE", headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, questionIds: action.questions.map((q) => q.id) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Chưa cập nhật được ngân hàng.");
      const removed = new Set<number>(result.changedIds);
      setPage((previous) => ({ ...previous, questions: previous.questions.filter((q) => !removed.has(q.id)) }));
      setSelection((previous) => new Map([...previous].filter(([id]) => !removed.has(id))));
      setAction(null); setRetry((n) => n + 1);
      const message = `Đã ${action.restore ? "khôi phục" : "xóa khỏi ngân hàng"} ${removed.size} câu. Quiz và bài làm đã có được giữ nguyên.`;
      setNotice(message);
      try { await onChanged?.(); }
      catch { setNotice(`${message} Chưa tải lại được thống kê khóa học; hãy tải lại trang.`); }
      searchInput.current?.focus();
    } catch (error) { setActionError(error instanceof Error ? error.message : "Chưa cập nhật được ngân hàng."); }
    finally { setAdding(false); }
  }
  function askArchive(items: BankQuestion[]) {
    if (adding || !items.length) return;
    setActionError(""); setAction({ questions: items, restore: scope === "archived" });
  }

  return <><dialog ref={dialog} className="bank-picker-dialog" aria-labelledby="bank-picker-title" aria-describedby="bank-picker-help"
    onCancel={(event) => { event.preventDefault(); if (!adding) onClose(); }}>
    <header className="bank-picker-head">
      <div><span className="eyebrow">NGÂN HÀNG CÂU HỎI KHÓA HỌC</span><h2 id="bank-picker-title">{manage ? "Quản lý ngân hàng câu hỏi" : "Thêm câu từ ngân hàng"}</h2></div>
      <button type="button" className="secondary bank-picker-close" aria-label="Đóng ngân hàng câu hỏi" disabled={adding} onClick={onClose}>×</button>
    </header>
    <p id="bank-picker-help">{manage ? "Chọn câu để xóa khỏi ngân hàng hoặc khôi phục trong mục Đã xóa. Các quiz và bài làm đã có được giữ nguyên." : <>Chọn câu, mở đáp án để đối chiếu, rồi bấm <strong>Thêm vào quiz</strong>. Câu đã có được ẩn.</>}</p>
    {!manage && onManage && <button type="button" className="secondary bank-manage-link" disabled={adding} onClick={onManage}>Quản lý / xóa câu nguồn</button>}
    {manage && <label className="bank-scope-label">Danh sách<select aria-label="Danh sách ngân hàng" disabled={adding} value={scope} onChange={(e) => { setScope(e.target.value); setSelection(new Map()); setNotice(""); }}><option value="active">Câu trong ngân hàng</option><option value="archived">Đã xóa · có thể khôi phục</option></select></label>}
    {notice && <p className="bank-manager-notice" role="status">{notice}</p>}
    <fieldset className="bank-picker-filters" disabled={adding}>
      <label>Tìm câu hỏi<input ref={searchInput} type="search" placeholder="Nội dung hoặc số câu gốc…" maxLength={200} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <label>Chương<select aria-label="Chương" value={chapter} onChange={(e) => setChapter(e.target.value)}>
        <option value="all">Tất cả chương</option><option value="unassigned">Chưa gắn chương</option>
        {chapters.map((ch) => <option key={ch.id} value={ch.id}>{ch.title}</option>)}
      </select></label>
      <label>Trạng thái<select aria-label="Trạng thái" value={review} onChange={(e) => setReview(e.target.value)}>
        <option value="all">Tất cả trạng thái</option><option value="ready">Đã duyệt</option><option value="needs_review">Cần duyệt</option>
      </select></label>
    </fieldset>
    <div className="bank-picker-selection">
      <label><input ref={selectAll} type="checkbox" checked={allSelected} disabled={pending || adding || !questions.length} onChange={toggleLoaded} />Chọn {questions.length} câu đã tải</label>
      {selection.size > 0 && <button type="button" className="secondary" disabled={adding} aria-label="Bỏ chọn tất cả" onClick={() => { setSelection(new Map()); setAddError(""); }}>Bỏ chọn</button>}
    </div>
    <div ref={list} className="bank-picker-list" aria-label={manage ? "Câu nguồn trong ngân hàng" : "Câu hỏi có thể thêm"} aria-busy={pending}>
      {!current || (loading && !questions.length) ? <p className="bank-picker-state" role="status">Đang tải câu hỏi…</p> : <>
        {!questions.length && !loadError && <div className="bank-picker-state"><strong>{manage ? "Không có câu nguồn trong danh sách này" : "Không có câu phù hợp để thêm"}</strong><p>{manage ? "Thử bỏ bộ lọc hoặc đổi giữa Câu trong ngân hàng và Đã xóa." : "Thử bỏ bộ lọc. Các câu đã có trong quiz không xuất hiện ở đây."}</p><button type="button" className="secondary" disabled={adding} onClick={() => { setSearch(""); setChapter("all"); setReview("all"); }}>Bỏ bộ lọc</button></div>}
        {questions.map((q) => <article key={q.id} className={`bank-picker-card ${selection.has(q.id) ? "is-selected" : ""}`}>
          <label className="bank-picker-choice">
            <input type="checkbox" checked={selection.has(q.id)} aria-label={`Chọn câu ${q.sourceNumber ?? q.id}`} disabled={adding || (!selection.has(q.id) && selection.size >= 1500)} onChange={() => toggle(q.id)} />
            <span className="bank-picker-copy"><span className="bank-picker-meta"><span>{q.chapterTitle ?? "Chưa gắn chương"}</span>{q.sourceNumber != null && <span>Câu gốc {q.sourceNumber}</span>}{q.sourcePage != null && <span>Trang {q.sourcePage}</span>}<span className={q.reviewStatus === "ready" ? "bank-ready" : "bank-review"}>{q.reviewStatus === "ready" ? "Đã duyệt" : "Cần duyệt"}</span></span><strong>{q.prompt}</strong></span>
          </label>
          <details className="bank-picker-preview"><summary>Xem đáp án và giải thích</summary>
            <ol type="A">{q.options.map((option, i) => <li key={i} className={option.isCorrect ? "bank-correct" : undefined}>{option.content}{option.isCorrect && <strong> · Đáp án đúng</strong>}</li>)}</ol>
            {q.explanation ? <div className="bank-picker-explanation"><strong>Giải thích</strong><p>{q.explanation}</p></div> : <p>Chưa có giải thích.</p>}
            {q.reviewStatus !== "ready" && <p className="bank-review">Câu này cần duyệt trong quiz trước khi xuất bản.{q.warnings.length > 0 && ` ${q.warnings.join(" ")}`}</p>}
          </details>
          {manage && <div className="bank-manager-row-actions"><button type="button" className={scope === "archived" ? "secondary" : "danger-button"} disabled={adding} aria-label={`${scope === "archived" ? "Khôi phục" : "Xóa"} câu nguồn ${q.sourceNumber ?? q.id}`} onClick={() => askArchive([q])}>{scope === "archived" ? "Khôi phục câu" : "Xóa khỏi ngân hàng"}</button></div>}
        </article>)}
        {loadError && <div className="bank-picker-state" role="alert"><p>{loadError}</p><button type="button" className="secondary" disabled={loading || adding} onClick={() => page.nextCursor && questions.length ? void loadMore() : setRetry((n) => n + 1)}>Thử tải lại</button></div>}
        {page.nextCursor && !loadError && <button type="button" className="secondary bank-picker-more" disabled={pending || adding} onClick={() => void loadMore()}>{loading ? "Đang tải thêm…" : "Tải thêm 30 câu"}</button>}
        {!page.nextCursor && questions.length > 0 && <p className="bank-picker-end">Đã tải hết {questions.length} câu phù hợp trong danh sách.</p>}
      </>}
    </div>
    <footer className="bank-picker-footer">
      <div className="bank-picker-count" role="status"><strong>Đã chọn {selection.size} câu</strong>{outsideCount > 0 && <small>{outsideCount} câu ngoài danh sách đang hiển thị{manage ? "; vẫn nằm trong tập chọn." : "; vẫn được thêm."}</small>}<small>{manage ? "Đổi giữa Câu trong ngân hàng và Đã xóa sẽ bỏ tập chọn." : "Thêm câu sẽ đưa quiz về bản nháp."}{selection.size >= 1500 && " Tối đa 1.500 câu mỗi lần."}</small></div>
      {addError && <p className="form-error" role="alert">{addError}</p>}
      <div className="bank-picker-actions"><button type="button" className="secondary" disabled={adding} onClick={onClose}>Hủy</button><button type="button" className={manage && scope === "active" ? "danger-button" : "primary"} disabled={adding || !selection.size} onClick={() => manage ? askArchive([...selection.values()]) : void add()}>{adding ? "Đang xử lý…" : manage ? `${scope === "archived" ? "Khôi phục" : "Xóa"} ${selection.size} câu đã chọn` : `Thêm ${selection.size} câu vào quiz`}</button></div>
    </footer>
  </dialog>{action && <BankArchiveDialog questions={action.questions} restore={action.restore}
    hiddenCount={action.questions.filter((q) => !questions.some((visible) => visible.id === q.id)).length}
    busy={adding} error={actionError} onCancel={() => { if (!adding) setAction(null); }} onConfirm={() => { void changeArchive(); }} />}</>;
}
