/** JavaScript twin of playableQuestion() in db/access.ts: a question that can be answered and graded. */
export function isPlayable(question: { reviewStatus: string; prompt: string; options: { content: string; isCorrect: boolean }[] }) {
  return question.reviewStatus === "ready" && Boolean(question.prompt.trim()) && question.options.length >= 2
    && question.options.every((option) => option.content.trim()) && question.options.some((option) => option.isCorrect);
}
