import type { Question } from "@/app/types";

export type QuestionForm = { prompt: string; explanation: string; chapterTitle: string; options: string[]; answers: number[] };

export const EMPTY_FORM: QuestionForm = { prompt: "", explanation: "", chapterTitle: "", options: ["", "", "", ""], answers: [] };
const PLACEHOLDER = /^\[Cần bổ sung/;
const text = (value: string) => PLACEHOLDER.test(value) ? "" : value;

/** Text the PDF import put in for missing parts is shown as an empty field to fill in. */
export function formFrom(question: Question): QuestionForm {
  return {
    prompt: text(question.prompt), explanation: question.explanation, chapterTitle: question.chapterTitle ?? "",
    options: [...question.options.map(text), ...Array<string>(Math.max(0, 2 - question.options.length)).fill("")], answers: [...(question.answers ?? [])],
  };
}

export const sameForm = (a: QuestionForm, b: QuestionForm) => a.prompt === b.prompt && a.explanation === b.explanation && a.chapterTitle.trim() === b.chapterTitle.trim()
  && JSON.stringify(a.options) === JSON.stringify(b.options) && JSON.stringify([...a.answers].sort()) === JSON.stringify([...b.answers].sort());

/** Unused option boxes are dropped, so a two-option question needs no clean-up before saving. */
export function toPayload(form: QuestionForm) {
  const kept = form.options.map((content, index) => ({ content: content.trim(), index })).filter(({ content, index }) => content || form.answers.includes(index));
  return {
    prompt: form.prompt.trim(), explanation: form.explanation.trim(), chapterTitle: form.chapterTitle.trim(),
    options: kept.map(({ content }) => content), answers: kept.flatMap(({ index }, position) => form.answers.includes(index) ? [position] : []),
  };
}

/** The first thing to fix before saving, or "" when the question is complete. */
export function formProblem(form: QuestionForm): string {
  const { prompt, options, answers } = toPayload(form);
  if (!prompt) return "Nhập nội dung câu hỏi.";
  if (options.length < 2) return "Nhập ít nhất 2 lựa chọn.";
  if (options.some((option) => !option)) return "Đáp án đúng đang để trống nội dung.";
  return answers.length ? "" : "Chọn đáp án đúng bằng cách bấm vào chữ cái.";
}

/** The next question that needs attention after `id`, wrapping to the start. */
export function nextToReview(questions: Question[], id: number | null) {
  const start = questions.findIndex((question) => question.id === id);
  return [...questions.slice(start + 1), ...questions.slice(0, Math.max(start, 0))].find((question) => question.reviewStatus === "needs_review" && question.id !== id) ?? null;
}
