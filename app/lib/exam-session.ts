import type { Quiz, QuizDraft } from "@/app/types";

/** Names one attempt, so sending it twice (slow network, double click) still counts once. */
export function newAttemptId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID is missing on plain http pages, e.g. opening the local server from a phone.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = bytes[6] & 0x0f | 0x40; bytes[8] = bytes[8] & 0x3f | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export type ExamStart = { answers: Record<number, number[]>; flags: number[]; index: number; secondsLeft: number | null; attemptId: string };

/**
 * Continue a saved draft against the quiz as it is now. The owner may have
 * edited it: answers to removed questions or options are dropped, the rest stay.
 */
export function startExam(quiz: Pick<Quiz, "durationMinutes" | "questions">, draft: QuizDraft | null, createId = newAttemptId): ExamStart {
  const answers: Record<number, number[]> = {};
  for (const question of quiz.questions) {
    const saved = draft?.answers?.[question.id];
    // shortcut: drafts saved before 12/2026 hold positions 0-7 instead of option ids; drop the fallback once none are left.
    const valid = Array.isArray(saved) ? [...new Set(saved.map((option) => question.optionIds.includes(option) ? option : question.optionIds[option]))].filter(Boolean) : [];
    if (valid.length) answers[question.id] = question.isMultipleSelect ? valid : valid.slice(0, 1);
  }
  const ids = new Set(quiz.questions.map((question) => question.id)), limit = quiz.durationMinutes * 60;
  const saved = draft?.secondsLeft;
  return {
    answers, flags: (draft?.flaggedQuestionIds ?? []).filter((id) => ids.has(id)),
    index: Math.min(Math.max(draft?.currentIndex ?? 0, 0), Math.max(quiz.questions.length - 1, 0)),
    // A draft from before the quiz had a time limit starts with the full time, never with zero.
    secondsLeft: limit > 0 ? typeof saved === "number" && Number.isFinite(saved) ? Math.min(Math.max(0, saved), limit) : limit : null,
    attemptId: draft?.attemptId ?? createId(),
  };
}

export const countAnswered = (answers: Record<number, number[]>) => Object.values(answers).filter((options) => options.length > 0).length;

/** Seconds until a deadline. Browsers slow timers in background tabs, so never count ticks. */
export const secondsUntil = (deadline: number, now = Date.now()) => Math.max(0, Math.ceil((deadline - now) / 1000));
export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
