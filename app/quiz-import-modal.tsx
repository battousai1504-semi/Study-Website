"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import AppDialog from "@/app/components/ui/AppDialog";
import { pdfProblem, uploadPdf } from "@/app/lib/upload-pdf";
import { parseQuizPdf, renderQuizPdfPages, type ParsedQuizQuestion } from "@/lib/pdf-quiz-parser";
import { mergeAiQuestions, planAiBatches, type AiExtractionResult } from "@/lib/quiz-extraction";

type SourceDocument = { id: string; name: string };
type Analysis = Awaited<ReturnType<typeof parseQuizPdf>> & { data: ArrayBuffer; title: string; expectedCount: number | null };
type AiResponse = AiExtractionResult & { status: "completed" | "processing"; retryAfterMs?: number; cached?: boolean };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

/** Three steps: choose the PDF, let the browser read it, check the result and create the quiz. */
export default function QuizImportModal({ courseId, documents, initialDocument, canUseAi, onClose, onUploaded, onComplete }: {
  courseId: number; documents: SourceDocument[]; initialDocument: SourceDocument | null; canUseAi: boolean;
  onClose: () => void; onUploaded: () => Promise<void>; onComplete: (quizId: number, message: string) => Promise<void>;
}) {
  const [source, setSource] = useState<SourceDocument | null>(initialDocument ?? (documents.length === 1 ? documents[0] : null));
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const sourceDocument = source ?? { id: "", name: "" };
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"upload" | "parse" | "ai" | "save" | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("Sẵn sàng đọc tài liệu");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [questions, setQuestions] = useState<ParsedQuizQuestion[]>([]);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<string[]>([]);
  const [tokens, setTokens] = useState({ input: 0, output: 0, cached: 0 });
  const [previewIndex, setPreviewIndex] = useState(0);
  const aiController = useRef<AbortController | null>(null);
  const batches = useMemo(() => analysis && canUseAi ? planAiBatches(analysis.pages) : [], [analysis, canUseAi]);
  const warningCount = questions.filter((question) => question.reviewStatus === "needs_review").length;
  const pending = batches.filter((batch) => !completed.has(batch.targets.join(",")));
  const selected = questions[previewIndex] ?? questions[0];

  // Reading a PDF (and AI answers above all) is lost when the page closes, so let the browser ask first.
  const unfinished = busy || Boolean(analysis);
  useEffect(() => {
    if (!unfinished) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unfinished]);

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const problem = file ? pdfProblem(file) : source ? "" : "Hãy chọn một tài liệu hoặc tải PDF mới lên.";
    if (problem) { setError(problem); return; }
    setBusy(true); setPhase("parse"); setError(""); setProgress(1);
    try {
      let sourceDocument = source!;
      if (file) {
        setPhase("upload"); setProgressText("Đang tải PDF lên…");
        sourceDocument = { id: (await uploadPdf(courseId, file)).id, name: file.name };
        // Remember it as uploaded, so trying again does not store the file twice.
        setSource(sourceDocument); setFile(null); setPhase("parse");
        await onUploaded().catch(() => undefined);
      }
      const response = await fetch(`/api/documents?id=${encodeURIComponent(sourceDocument.id)}`);
      if (!response.ok) throw new Error("Không thể mở tài liệu PDF.");
      const data = await response.arrayBuffer();
      const parsed = await parseQuizPdf(new Uint8Array(data.slice(0)), {
        startPage: Math.max(1, Number(form.get("startPage")) || 1),
        endPage: Number(form.get("endPage")) > 0 ? Number(form.get("endPage")) : undefined,
        onProgress: ({ processedPages, totalPages, detectedQuestions }) => {
          setProgress(Math.round(processedPages / totalPages * 100));
          setProgressText(`Đã đọc ${processedPages}/${totalPages} trang · ${detectedQuestions} câu`);
        },
      });
      setAnalysis({ ...parsed, data, title: title.trim() || defaultTitle(sourceDocument.name), expectedCount: Number(form.get("expectedCount")) || null });
      setQuestions(parsed.questions); setCompleted(new Set()); setPreviewIndex(0); setNotes([]);
      setTokens({ input: 0, output: 0, cached: 0 });
      setProgress(0);
      if (!parsed.questions.length) setError(canUseAi ? "Không đọc được câu hỏi nào từ chữ trong PDF. Thử dùng AI bên dưới, hoặc chọn phạm vi trang khác." : "Không tìm thấy câu hỏi nào. PDF cần có sẵn câu hỏi trắc nghiệm dạng chữ (không phải ảnh chụp), ví dụ “Câu 1: … A. … B. …”.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không thể đọc PDF."); }
    finally { setBusy(false); setPhase(null); }
  }

  async function runAi() {
    if (!analysis || !pending.length) return;
    const controller = new AbortController(); aiController.current = controller;
    setBusy(true); setPhase("ai"); setError("");
    setProgress(Math.round(completed.size / batches.length * 100));
    let currentQuestions = questions;
    try {
      let done = completed.size;
      for (const batch of pending) {
        controller.signal.throwIfAborted();
        setProgressText(`AI: đợt ${done + 1}/${batches.length} · gửi trang ${batch.pages.map((p) => p.pageNumber).join(", ")} (gồm trang liền kề để giữ câu nối trang)`);
        const pages = await renderQuizPdfPages(new Uint8Array(analysis.data.slice(0)), batch.pages, controller.signal);
        let result: AiResponse | null = null;
        for (let attempt = 0; attempt < 40; attempt++) {
          controller.signal.throwIfAborted();
          const response = await request<AiResponse>("/api/admin/ai/extract-quiz", {
            method: "POST", headers: { "content-type": "application/json" }, signal: controller.signal,
            body: JSON.stringify({ courseId, documentId: sourceDocument.id, pages }),
          });
          if (response.status === "completed") { result = response; break; }
          await new Promise((resolve) => window.setTimeout(resolve, Math.min(response.retryAfterMs ?? 2000, 3000)));
        }
        if (!result) throw new Error("Đợt AI vẫn đang xử lý. Hãy thử lại; kết quả đã xong sẽ được dùng lại.");
        controller.signal.throwIfAborted();
        const merged = mergeAiQuestions(currentQuestions, result.questions, batch.targets);
        currentQuestions = merged.questions;
        setQuestions(currentQuestions);
        setNotes((previous) => [...new Set([...previous, ...result.warnings, ...merged.conflicts,
          ...(merged.changed ? [] : [`Trang ${batch.targets.join(", ")}: AI không bổ sung được câu hỏi cần xử lý; hãy đối chiếu PDF.`]),
        ])]);
        setTokens((previous) => ({ input: previous.input + (result.cached ? 0 : result.inputTokens), output: previous.output + (result.cached ? 0 : result.outputTokens), cached: previous.cached + (result.cached ? 1 : 0) }));
        setCompleted((previous) => new Set([...previous, batch.targets.join(",")]));
        done++; setProgress(Math.round(done / batches.length * 100));
      }
      setProgressText("AI đã đọc xong. Các câu do AI đọc cần bạn xem lại.");
    } catch (caught) {
      setError(controller.signal.aborted ? "Đã dừng AI. Phần đã đọc xong được giữ lại." : caught instanceof Error ? caught.message : "AI chưa xử lý được tài liệu.");
    } finally { aiController.current = null; setBusy(false); setPhase(null); }
  }

  async function saveDraft() {
    if (!analysis || !questions.length || questions.length > 1500) return;
    setBusy(true); setPhase("save"); setError("");
    setProgress(0);
    let jobId: string | null = null;
    try {
      const started = await request<{ jobId: string; quizId: number }>("/api/library/quiz-imports", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, documentId: sourceDocument.id, title: analysis.title, totalPages: analysis.endPage - analysis.startPage + 1 }),
      });
      jobId = started.jobId;
      // Keep unresolved coverage visible in the editor, including pages the AI could not recover.
      const coverageNotes = analysis.pages.filter((page) => page.issues.length && !currentPageRecovered(page.pageNumber))
        .map((page) => `Trang ${page.pageNumber}: ${page.issues.join(" ")}`);
      const importNotes = [...(analysis.expectedCount && analysis.expectedCount !== questions.length ? [`Nhận diện ${questions.length}/${analysis.expectedCount} câu dự kiến; cần kiểm tra thiếu hoặc trùng câu.`] : []), ...coverageNotes.slice(0, 4), ...notes.slice(0, 2)];
      const toSave = questions.map((question, index) => index === 0 && importNotes.length ? { ...question, reviewStatus: "needs_review" as const, importNotes } : question);
      let reused = 0, toReview = 0;
      const batchSize = 40;
      for (let offset = 0; offset < toSave.length; offset += batchSize) {
        const batch = toSave.slice(offset, offset + batchSize);
        setProgressText(`Lưu câu ${offset + 1}–${offset + batch.length}/${toSave.length}`);
        const saved = await request<{ reusedCount: number; warningCount: number }>("/api/library/quiz-imports", {
          method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ jobId, offset,
            questions: batch.map((question) => ({ ...question,
              options: question.options.map((option) => ({ content: option.content, isCorrect: option.isCorrect })),
              confidence: Math.round(question.confidence * 100),
            })), progress: Math.round((offset + batch.length) / toSave.length * 100),
            processedPages: analysis.endPage - analysis.startPage + 1, totalPages: analysis.endPage - analysis.startPage + 1,
            complete: offset + batch.length >= toSave.length,
          }),
        });
        reused += saved.reusedCount; toReview = saved.warningCount;
        setProgress(Math.round((offset + batch.length) / toSave.length * 100));
      }
      await onComplete(started.quizId, `Đã tạo quiz ${toSave.length} câu.${reused ? ` ${reused} câu đã có trong ngân hàng nên được dùng lại, không tạo trùng.` : ""}${toReview ? ` ${toReview} câu cần bạn xem lại.` : ""}`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Chưa tạo được quiz."; setError(message);
      // Remove the half-saved quiz and its bank questions; the analysis is still here to try again.
      if (jobId) await request("/api/library/quiz-imports", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId }) }).catch(() => undefined);
    } finally { setBusy(false); setPhase(null); }
  }

  /** The next flagged question after the one on screen, wrapping to the start. */
  function nextWarning(index: number) {
    const flagged = questions.flatMap((question, position) => question.reviewStatus === "needs_review" ? [position] : []);
    return flagged.find((position) => position > index) ?? flagged[0] ?? index;
  }

  function currentPageRecovered(pageNumber: number) {
    return questions.some((question) => question.sourcePage === pageNumber && question.extractionSource === "ai");
  }

  const step = analysis ? 3 : busy ? 2 : 1;
  const pagesToCheck = analysis?.pages.filter((page) => page.issues.length && !currentPageRecovered(page.pageNumber)).map((page) => page.pageNumber) ?? [];
  return <AppDialog title="Tạo quiz từ PDF" onClose={onClose} busy={busy} className={`import-dialog ${analysis ? "wide" : ""}`}>
    <ol className="steps" aria-label="Các bước">{["Chọn PDF", "Đọc câu hỏi", "Kiểm tra và tạo"].map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} className={step > index + 1 ? "done" : ""}>{index + 1}. {label}</li>)}</ol>
    {!analysis ? <form className="dialog-form" onSubmit={analyze} hidden={busy}>
      <p className="dialog-hint">PDF cần có sẵn câu hỏi trắc nghiệm và đáp án. Web chép lại câu hỏi, không tự nghĩ ra câu mới.</p>
      {documents.length > 0 && <label>Tài liệu trong khóa<select value={file ? "" : source?.id ?? ""} onChange={(event) => { setSource(documents.find((document) => document.id === event.target.value) ?? null); setFile(null); setError(""); }}><option value="">Chọn tài liệu…</option>{[...documents, ...(source && !documents.some((document) => document.id === source.id) ? [source] : [])].map((document) => <option key={document.id} value={document.id}>{document.name}</option>)}</select></label>}
      <label className="file-drop">{documents.length ? "Hoặc tải PDF mới lên" : "Tệp PDF, tối đa 20 MB"}<input type="file" accept="application/pdf,.pdf" onChange={(event) => { const next = event.target.files?.[0] ?? null; setFile(next); setError(next ? pdfProblem(next) : ""); }} /></label>
      <label>Tên quiz<input value={title} maxLength={200} placeholder={defaultTitle(file?.name ?? source?.name ?? "")} onChange={(event) => setTitle(event.target.value)} /></label>
      <details className="more-options"><summary>Chỉ lấy một phần tài liệu</summary>
        <p className="dialog-hint">Nếu đáp án nằm trong bảng ở cuối tài liệu, hãy để “Đến trang” tới hết bảng đó.</p>
        <div className="field-row"><label>Từ trang<input name="startPage" type="number" min="1" placeholder="1" /></label><label>Đến trang<input name="endPage" type="number" min="1" placeholder="Trang cuối" /></label></div>
        <label>Tài liệu có bao nhiêu câu?<input name="expectedCount" type="number" min="1" max="1500" placeholder="Để web báo nếu đọc thiếu" /></label>
      </details>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="dialog-actions"><button type="button" className="secondary" onClick={onClose}>Hủy</button><button className="primary">Đọc câu hỏi</button></footer>
    </form> : <div className="dialog-form" hidden={phase === "save"}>
      <p className="import-result" role="status"><strong>Đọc được {questions.length} câu</strong>{analysis.expectedCount && analysis.expectedCount !== questions.length ? ` trên ${analysis.expectedCount} câu dự kiến` : ""}{questions.length > 0 && (warningCount ? `. ${questions.length - warningCount} câu dùng được ngay, ${warningCount} câu cần bạn xem lại sau khi tạo.` : ". Tất cả dùng được ngay.")}{pagesToCheck.length > 0 && ` Trang có thể đọc thiếu: ${pagesToCheck.slice(0, 12).join(", ")}${pagesToCheck.length > 12 ? "…" : ""}.`}</p>
      {batches.length > 0 && <section className="import-ai-panel">
        <strong>{pending.length ? "Nhờ AI đọc các trang khó" : "AI đã đọc xong các trang khó"}</strong>
        <p>{pending.length ? `Ảnh của ${new Set(batches.flatMap((batch) => batch.pages.map((page) => page.pageNumber))).size} trang sẽ được gửi tới dịch vụ AI và có thể tốn phí. AI chỉ chép lại nội dung có trong tài liệu.${completed.size ? ` Đã xong ${completed.size}/${batches.length} đợt.` : ""}` : "Hãy đối chiếu các câu do AI đọc với trang PDF bên cạnh."}</p>
        {pending.length > 0 && <button type="button" className="secondary" disabled={busy} onClick={runAi}>{completed.size ? "Đọc tiếp bằng AI" : "Dùng AI cho các trang này"}</button>}
        {tokens.input > 0 && <small>Đã dùng {(tokens.input + tokens.output).toLocaleString("vi-VN")} token.</small>}
      </section>}
      {selected && <section className="import-preview">
        <div className="import-preview-nav"><strong>Xem thử câu {previewIndex + 1}/{questions.length}</strong><div><button type="button" className="secondary" disabled={busy || previewIndex === 0} onClick={() => setPreviewIndex((index) => index - 1)}>←<span className="sr-only"> Câu trước</span></button><button type="button" className="secondary" disabled={busy || previewIndex >= questions.length - 1} onClick={() => setPreviewIndex((index) => index + 1)}><span className="sr-only">Câu sau </span>→</button>{warningCount > 0 && <button type="button" className="text-button" disabled={busy} onClick={() => setPreviewIndex(nextWarning)}>Tới câu cần xem lại</button>}</div></div>
        <div className="import-preview-grid"><article>
          <small>Trang {selected.sourcePage}{selected.sourceNumber ? ` · câu ${selected.sourceNumber}` : ""} · {selected.chapterTitle}{selected.extractionSource === "ai" ? " · AI đọc" : ""}</small>
          <h3>{selected.prompt}</h3><ol type="A">{selected.options.map((option) => <li key={option.label} className={option.isCorrect ? "source-correct" : ""}>{option.content}{option.isCorrect ? " ✓" : ""}</li>)}</ol>
          {selected.explanation && <p><strong>Giải thích:</strong> {selected.explanation}</p>}
          {!!selected.warnings.length && <ul className="import-warning-list">{selected.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
        </article><iframe title={`PDF trang ${selected.sourcePage}`} src={`/api/documents?id=${encodeURIComponent(sourceDocument.id)}#page=${selected.sourcePage}&toolbar=0`} /></div>
      </section>}
      {!!notes.length && <ul className="import-warning-list">{notes.slice(0, 5).map((note, index) => <li key={index}>{note}</li>)}</ul>}
      {questions.length > 1500 && <p className="form-error">Mỗi quiz tối đa 1.500 câu. Hãy chọn ít trang hơn.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={() => { setAnalysis(null); setQuestions([]); setError(""); }}>Chọn lại</button><button type="button" className="primary" disabled={busy || !questions.length || questions.length > 1500} onClick={saveDraft}>Tạo quiz {questions.length} câu</button></footer>
    </div>}
    {busy && <div className="import-progress" role="status"><div><span style={{ width: `${progress}%` }} /></div><small>{progressText}</small>{phase === "ai" && <button type="button" className="secondary" onClick={() => aiController.current?.abort()}>Dừng AI</button>}</div>}
  </AppDialog>;
}

const defaultTitle = (name: string) => name.replace(/\.pdf$/i, "").trim() || "Quiz mới";
