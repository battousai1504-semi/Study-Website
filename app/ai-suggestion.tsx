"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/app/lib/api-client";
import { toPayload, type QuestionForm } from "@/app/lib/question-form";

/** The free AI plan allows few requests a minute, so one bulk run stays small. */
export const AI_BULK_LIMIT = 20;
type Reply = { correctIndices: number[]; explanation: string; model: string };
/** `asked` is what the AI was given: a suggestion for text that changed since then is not offered. */
export type AiState = { asked: string } & ({ status: "waiting" | "solving" } | { status: "error"; message: string } | { status: "done"; reply: Reply });

const askedText = (form: QuestionForm) => { const { prompt, options } = toPayload(form); return JSON.stringify({ prompt, options }); };
const canAsk = (form: QuestionForm) => { const { prompt, options } = toPayload(form); return Boolean(prompt) && options.length >= 2 && options.every(Boolean); };

/** One AI request at a time, kept per question, so editing goes on while the AI is thinking. */
export function useAiSuggestions() {
  const [states, setStates] = useState<Record<string, AiState>>({}), [note, setNote] = useState("");
  const run = useRef<AbortController | null>(null);
  useEffect(() => () => run.current?.abort(), []);

  const put = (key: string, state: AiState | null) => setStates((previous) => {
    const next = { ...previous };
    if (state) next[key] = state; else delete next[key];
    return next;
  });
  const running = Object.values(states).some((state) => state.status === "waiting" || state.status === "solving");

  async function ask(questions: { key: string; form: QuestionForm }[]) {
    if (running) return;
    const stop = new AbortController(), todo = questions.filter(({ form }) => canAsk(form)).map(({ key, form }) => ({ key, asked: askedText(form) }));
    run.current = stop;
    setNote(todo.length < questions.length ? `Bỏ qua ${questions.length - todo.length} câu chưa đủ nội dung.` : "");
    for (const { key, asked } of todo) put(key, { status: "waiting", asked });
    for (const [index, { key, asked }] of todo.entries()) {
      put(key, { status: "solving", asked });
      try {
        const reply = await api<Reply>("/api/admin/ai/solve-question", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(70_000)]), body: asked });
        put(key, { status: "done", asked, reply });
      } catch (caught) {
        if (stop.signal.aborted) { for (const item of todo.slice(index)) put(item.key, null); return; }
        const message = caught instanceof ApiError ? caught.message : "AI chưa trả lời được. Hãy thử lại.", left = todo.length - index - 1;
        put(key, { status: "error", asked, message });
        // No key, no quota, no network or signed out: the remaining questions would fail the same way.
        if (!(caught instanceof ApiError) || [0, 401, 403, 429, 503].includes(caught.status)) {
          for (const item of todo.slice(index + 1)) put(item.key, null);
          if (left) setNote(`Đã dừng, còn ${left} câu chưa hỏi AI. ${message}`);
          return;
        }
      }
    }
  }
  return { states, note, running, ask, stop: () => run.current?.abort(), clear: (key: string) => put(key, null) };
}

function Seconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => { const timer = setInterval(() => setSeconds((value) => value + 1), 1000); return () => clearInterval(timer); }, []);
  return <span aria-hidden="true"> {seconds} giây</span>;
}

/** The AI only suggests: nothing in the form changes until the owner takes the suggestion. */
export default function AiSuggestion({ form, state, running, onAsk, onStop, onUse, onDismiss }: {
  form: QuestionForm; state?: AiState; running: boolean;
  onAsk: () => void; onStop: () => void; onUse: (change: Partial<QuestionForm>) => void; onDismiss: () => void;
}) {
  const box = useRef<HTMLDivElement>(null), before = useRef(state?.status), status = state?.status;
  // The save bar can cover the panel. Bring news into view, but never move the page under someone who is typing.
  useEffect(() => {
    const news = status === "solving" || before.current === "solving" && (status === "done" || status === "error");
    before.current = status;
    if (news && !document.activeElement?.matches("input, textarea, select")) box.current?.scrollIntoView({ block: "nearest" });
  }, [status]);
  const ready = canAsk(form), changed = state && state.asked !== askedText(form);
  const button = (label: string) => <button type="button" className="secondary" disabled={!ready || running} onClick={onAsk}>{label}</button>;
  if (state?.status === "waiting" || state?.status === "solving") return <div className="ai-suggestion" ref={box}>
    <p role="status">{state.status === "waiting" ? "Đang chờ tới lượt nhờ AI…" : "AI đang giải…"}{state.status === "solving" && <Seconds />}</p>
    <small>Bạn cứ sửa tiếp hoặc sang câu khác.</small>
    <div><button type="button" className="secondary" onClick={onStop}>Dừng</button></div>
  </div>;
  if (state && changed && ready) return <div className="ai-suggestion" ref={box}><p role="status">Câu hỏi đã được sửa sau khi nhờ AI, nên gợi ý cũ không còn dùng được.</p><div>{button("Nhờ AI lại")}</div></div>;
  if (state?.status === "error" && !changed) return <div className="ai-suggestion" ref={box}><p className="form-error" role="alert">{state.message}</p><div>{button("Thử lại")}<button type="button" className="text-button" onClick={onDismiss}>Đóng</button></div></div>;
  if (state?.status === "done" && !changed) {
    const { options, answers } = toPayload(form), { correctIndices, explanation, model } = state.reply;
    // Empty boxes are not sent, so letters are looked up in the boxes on screen.
    const boxes = form.options.flatMap((option, index) => option.trim() || form.answers.includes(index) ? [index] : []);
    const letters = (indices: number[]) => [...indices].sort((a, b) => a - b).map((index) => String.fromCharCode(65 + boxes[index])).join(", ");
    const same = letters(correctIndices) === letters(answers), verdict = same ? "giống đáp án đang chọn" : answers.length ? `khác đáp án đang chọn (${letters(answers)})` : "câu này chưa có đáp án";
    return <div className="ai-suggestion" ref={box}>
      <p role="status"><strong>AI chọn {letters(correctIndices)}</strong>, {verdict}.</p>
      <ul>{[...correctIndices].sort((a, b) => a - b).map((index) => <li key={index}>{options[index]}</li>)}</ul>
      <p className="ai-explanation">{explanation}</p>
      <small>AI có thể sai, hãy tự kiểm tra trước khi lưu. Trả lời bởi {model}.</small>
      <div>
        {!same && <button type="button" className="primary" onClick={() => onUse({ options, answers: correctIndices, explanation })}>Dùng đáp án và giải thích</button>}
        {!same && <button type="button" className="secondary" onClick={() => onUse({ options, answers: correctIndices })}>Chỉ lấy đáp án</button>}
        {explanation !== form.explanation.trim() && <button type="button" className="secondary" onClick={() => onUse({ explanation })}>Chỉ lấy giải thích</button>}
        <button type="button" className="text-button" onClick={onDismiss}>Bỏ qua</button>
      </div>
    </div>;
  }
  return <div className="ai-ask">{button("Nhờ AI gợi ý đáp án")}<small>{ready ? "AI chỉ gợi ý, không tự sửa câu của bạn." : "Nhập câu hỏi và ít nhất 2 lựa chọn để nhờ AI."}</small></div>;
}
