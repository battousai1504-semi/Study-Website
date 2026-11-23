"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { FormEvent, useMemo, useRef, useState } from "react";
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

export default function QuizImportModal({ courseId, courseTitle, sourceDocument, onClose, onComplete }: {
  courseId: number; courseTitle: string; sourceDocument: SourceDocument;
  onClose: () => void; onComplete: (quizId: number, message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"parse" | "ai" | "save" | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("Sẵn sàng đọc tài liệu");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [questions, setQuestions] = useState<ParsedQuizQuestion[]>([]);
  const [useAi, setUseAi] = useState(true);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<string[]>([]);
  const [tokens, setTokens] = useState({ input: 0, output: 0, cached: 0 });
  const [previewIndex, setPreviewIndex] = useState(0);
  const aiController = useRef<AbortController | null>(null);
  const batches = useMemo(() => analysis ? planAiBatches(analysis.pages) : [], [analysis]);
  const warningCount = questions.filter((question) => question.reviewStatus === "needs_review").length;
  const aiCount = questions.filter((question) => question.extractionSource === "ai").length;
  const explanationCount = questions.filter((question) => question.explanation.trim()).length;
  const pending = batches.filter((batch) => !completed.has(batch.targets.join(",")));
  const selected = questions[previewIndex] ?? questions[0];

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setPhase("parse"); setError(""); setProgress(1);
    try {
      const response = await fetch(`/api/documents?id=${encodeURIComponent(sourceDocument.id)}`);
      if (!response.ok) throw new Error("Không thể mở tài liệu PDF.");
      const data = await response.arrayBuffer();
      const parsed = await parseQuizPdf(new Uint8Array(data.slice(0)), {
        startPage: Math.max(1, Number(form.get("startPage")) || 1),
        endPage: Number(form.get("endPage")) > 0 ? Number(form.get("endPage")) : undefined,
        onProgress: ({ processedPages, totalPages, detectedQuestions }) => {
          setProgress(Math.round(processedPages / totalPages * 100));
          setProgressText(`Đọc văn bản ${processedPages}/${totalPages} trang · ${detectedQuestions} đầu câu được nhận diện`);
        },
      });
      setAnalysis({ ...parsed, data, title: String(form.get("title") ?? "").trim(), expectedCount: Number(form.get("expectedCount")) || null });
      setQuestions(parsed.questions); setCompleted(new Set()); setPreviewIndex(0); setNotes([]);
      setTokens({ input: 0, output: 0, cached: 0 });
      setProgressText(`Đã nhận diện ${parsed.questions.length} câu. Kiểm tra kết quả trước khi tạo quiz nháp.`);
      if (!parsed.questions.length) setError("Chưa nhận diện được câu hỏi bằng văn bản. Bạn có thể dùng AI hỗ trợ các trang khó bên dưới.");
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
      setProgressText("Đã xử lý các đợt AI. Câu do AI trích xuất vẫn cần Admin duyệt.");
    } catch (caught) {
      setError(controller.signal.aborted ? "Đã dừng AI. Các đợt đã hoàn thành được giữ lại; bạn có thể tiếp tục hoặc lưu nháp." : caught instanceof Error ? caught.message : "AI chưa xử lý được tài liệu.");
    } finally { aiController.current = null; setBusy(false); setPhase(null); }
  }

  async function saveDraft() {
    if (!analysis || !questions.length || questions.length > 1500) return;
    setBusy(true); setPhase("save"); setError("");
    setProgress(0);
    let jobId: string | null = null;
    try {
      const started = await request<{ jobId: string; quizId: number }>("/api/admin/quiz-imports", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, documentId: sourceDocument.id, title: analysis.title, totalPages: analysis.endPage - analysis.startPage + 1 }),
      });
      jobId = started.jobId;
      // Keep unresolved coverage visible in the editor, including pages the AI could not recover.
      const coverageNotes = analysis.pages.filter((page) => page.issues.length && !currentPageRecovered(page.pageNumber))
        .map((page) => `Trang ${page.pageNumber}: ${page.issues.join(" ")}`);
      const toSave = questions.map((question, index) => index === 0 && (coverageNotes.length || notes.length) ? {
        ...question, reviewStatus: "needs_review" as const,
        warnings: [...question.warnings, ...coverageNotes.slice(0, 4), ...notes.slice(0, 2)],
      } : question);
      if (analysis.expectedCount && analysis.expectedCount !== toSave.length) {
        toSave[0] = { ...toSave[0], reviewStatus: "needs_review", warnings: [`Nhận diện ${toSave.length}/${analysis.expectedCount} câu dự kiến; cần kiểm tra thiếu hoặc trùng câu.`, ...toSave[0].warnings] };
      }
      const batchSize = 40;
      for (let offset = 0; offset < toSave.length; offset += batchSize) {
        const batch = toSave.slice(offset, offset + batchSize);
        setProgressText(`Lưu câu ${offset + 1}–${offset + batch.length}/${toSave.length}`);
        await request("/api/admin/quiz-imports", {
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
        setProgress(Math.round((offset + batch.length) / toSave.length * 100));
      }
      await onComplete(started.quizId, `Đã tạo quiz nháp với ${toSave.length} câu (${aiCount} câu AI hỗ trợ). Hãy duyệt nội dung trước khi xuất bản.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Không thể tạo quiz nháp."; setError(message);
      if (jobId) await request("/api/admin/quiz-imports", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId, failed: true, error: message }) }).catch(() => undefined);
    } finally { setBusy(false); setPhase(null); }
  }

  function currentPageRecovered(pageNumber: number) {
    return questions.some((question) => question.sourcePage === pageNumber && question.extractionSource === "ai");
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <div className={`modal import-modal ${analysis ? "import-review-modal" : ""}`} role="dialog" aria-modal="true" aria-labelledby="import-title">
      <div className="modal-head"><div><span className="eyebrow">PDF → QUIZ NHÁP → DUYỆT</span><h2 id="import-title">Nhận diện câu hỏi từ PDF</h2></div><button type="button" aria-label="Đóng" disabled={busy} onClick={onClose}>×</button></div>
      <div className="selected-course">Khóa học: <strong>{courseTitle}</strong><br />Nguồn: <strong>{sourceDocument.name}</strong></div>
      {!analysis ? <form onSubmit={analyze}>
        <label>Tên quiz<input name="title" defaultValue={`Quiz từ ${sourceDocument.name.replace(/\.pdf$/i, "")}`} required disabled={busy} /></label>
        <div className="field-row page-range"><label>Từ trang<input name="startPage" type="number" min="1" defaultValue="1" disabled={busy} /></label><label>Đến trang<input name="endPage" type="number" min="1" placeholder="Đến cuối tài liệu" disabled={busy} /></label></div>
        <label>Số câu dự kiến (tùy chọn)<input name="expectedCount" type="number" min="1" max="1500" placeholder="Ví dụ: 506 — để phát hiện thiếu hoặc trùng câu" disabled={busy} /></label>
        <p className="import-copy">Đọc văn bản trước, kiểm tra câu thiếu hoặc mơ hồ, sau đó bạn chọn có dùng Gemini cho các trang khó. Bước phân tích này chưa gửi tài liệu cho AI và chưa thay thế dữ liệu cũ.</p>
        <button className="primary" disabled={busy}>{busy ? "Đang đọc PDF…" : "Phân tích PDF"}</button>
      </form> : <>
        <div className="import-summary" aria-live="polite">
          <span><strong>{questions.length}</strong> câu nhận diện</span><span><strong>{explanationCount}/{questions.length}</strong> có giải thích</span><span><strong>{warningCount}</strong> cần duyệt</span><span><strong>{analysis.pages.filter((page) => page.issues.length).length}</strong> trang cần kiểm tra</span><span><strong>{aiCount}</strong> câu AI hỗ trợ</span>
        </div>
        {analysis.expectedCount && analysis.expectedCount !== questions.length && <p className="import-warning-list">Nhận diện {questions.length}/{analysis.expectedCount} câu dự kiến. Cần đối chiếu số câu trước khi xuất bản.</p>}
        {!!batches.length && <section className="import-ai-panel">
          <label className="import-ai-choice"><input type="checkbox" checked={useAi} disabled={busy} onChange={(event) => setUseAi(event.target.checked)} /> AI hỗ trợ các trang khó</label>
          <p>Chỉ ảnh và văn bản của trang khó cùng trang liền kề được gửi tới Gemini. Tổng cộng {new Set(batches.flatMap((batch) => batch.pages.map((page) => page.pageNumber))).size} trang nguồn, tối đa 3 trang mỗi đợt. Có thể phát sinh phí API.</p>
          <p>Đã xong {completed.size}/{batches.length} đợt. Khi tiếp tục hoặc phân tích lại cùng phạm vi, hệ thống dùng lại kết quả đã lưu. AI chép câu hỏi, dấu hiệu đáp án và phần giải thích có trong tài liệu, không tự giải hoặc viết thêm lời giải.</p>
          {useAi && <button type="button" className="secondary" disabled={busy || !pending.length} onClick={runAi}>{completed.size ? "Tiếp tục / thử lại AI" : "Dùng AI cho các trang này"}</button>}
          {(tokens.input > 0 || tokens.cached > 0) && <small>Lượt này: {tokens.input.toLocaleString()} token đầu vào · {tokens.output.toLocaleString()} token đầu ra · {tokens.cached} đợt dùng lại.</small>}
        </section>}
        {!!questions.length && <section className="import-preview">
          <div className="import-preview-nav"><strong>Xem trước câu {previewIndex + 1}/{questions.length}</strong><div><button type="button" className="secondary" disabled={busy || previewIndex === 0} onClick={() => setPreviewIndex((index) => index - 1)}>← Trước</button><button type="button" className="secondary" disabled={busy || previewIndex >= questions.length - 1} onClick={() => setPreviewIndex((index) => index + 1)}>Sau →</button></div></div>
          {selected && <div className="import-preview-grid"><article>
            <p className="import-source-label">Trang {selected.sourcePage} · Câu {selected.sourceNumber ?? "chưa rõ"} · {selected.chapterTitle} · {selected.extractionSource === "ai" ? "AI hỗ trợ — cần duyệt" : "Đọc từ PDF"}</p>
            <h3>{selected.prompt}</h3><ol type="A">{selected.options.map((option) => <li key={option.label} className={option.isCorrect ? "source-correct" : ""}>{option.content}{option.isCorrect ? " ✓" : ""}</li>)}</ol>
            {selected.answerEvidence && <p>{selected.answerEvidence}</p>}
            <section className="import-explanation" aria-label="Giải thích từ tài liệu">
              <strong>Giải thích từ tài liệu</strong>
              <p>{selected.explanation || "Chưa trích xuất được giải thích. Nếu PDF có phần này dưới dạng ảnh, hãy dùng AI cho trang nguồn và đối chiếu lại."}</p>
            </section>
            {!!selected.warnings.length && <ul className="import-warning-list">{selected.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
            <a href={`/api/documents?id=${encodeURIComponent(sourceDocument.id)}#page=${selected.sourcePage}`} target="_blank" rel="noreferrer">Mở PDF tại trang nguồn ↗</a>
          </article><iframe title={`PDF nguồn trang ${selected.sourcePage}`} src={`/api/documents?id=${encodeURIComponent(sourceDocument.id)}#page=${selected.sourcePage}&toolbar=0`} /></div>}
        </section>}
        {!!notes.length && <ul className="import-warning-list">{notes.slice(0, 8).map((note, index) => <li key={index}>{note}</li>)}</ul>}
        <p className="import-copy">Lưu sẽ tạo quiz nháp và thay thế ngân hàng của lần import trước từ PDF này. Mọi câu AI hỗ trợ đều cần duyệt trong Quiz Editor trước khi xuất bản.</p>
        <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={() => { setAnalysis(null); setQuestions([]); setError(""); }}>Phân tích lại</button><button type="button" className="primary" disabled={busy || !questions.length || questions.length > 1500} onClick={saveDraft}>{pending.length && useAi ? "Lưu nháp để duyệt thủ công" : "Tạo quiz nháp & duyệt câu hỏi"}</button></div>
        {questions.length > 1500 && <p className="form-error">Mỗi quiz tối đa 1.500 câu. Hãy chọn phạm vi trang nhỏ hơn.</p>}
      </>}
      {(busy || progress > 0) && <div className="import-progress" role="status"><div><span style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong><small>{progressText}</small>{phase === "ai" && <button type="button" className="secondary" onClick={() => aiController.current?.abort()}>Dừng AI</button>}</div>}
      {error && <div className="form-error" role="alert">{error}</div>}
    </div>
  </div>;
}
