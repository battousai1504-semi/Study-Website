import type { ParsedQuizQuestion, PdfPageAnalysis } from "./pdf-quiz-parser";

export type AiPageInput = { pageNumber: number; text: string; imageBase64: string };
export type AiExtractionResult = {
  questions: ParsedQuizQuestion[];
  warnings: string[];
  model: string;
  inputTokens: number;
  outputTokens: number;
};

// Include source explanations; older cached batches discarded this field.
export const AI_EXTRACTION_VERSION = 3;

export const extractionSchema = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          sourcePage: { type: "integer" }, sourceNumber: { type: ["integer", "null"] },
          chapterTitle: { type: "string" }, prompt: { type: "string" },
          options: { type: "array", items: { type: "object", properties: { label: { type: "string" }, content: { type: "string" } }, required: ["label", "content"], additionalProperties: false } },
          correctLabels: { type: "array", items: { type: "string" } },
          answerEvidence: { type: "string" },
          explanation: { type: "string" },
        },
        required: ["sourcePage", "sourceNumber", "chapterTitle", "prompt", "options", "correctLabels", "answerEvidence", "explanation"],
        additionalProperties: false,
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
  required: ["questions", "warnings"], additionalProperties: false,
};

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function validateAiExtraction(value: unknown, allowedPages: number[]): Pick<AiExtractionResult, "questions" | "warnings"> {
  if (!record(value) || !Array.isArray(value.questions) || value.questions.length > 60) throw new Error("AI trả về danh sách câu hỏi không hợp lệ.");
  const questions: ParsedQuizQuestion[] = [];
  const seen = new Set<string>();
  for (const item of value.questions) {
    if (!record(item) || !Number.isInteger(item.sourcePage) || !allowedPages.includes(Number(item.sourcePage))) throw new Error("AI trả về câu hỏi ngoài phạm vi trang đã gửi.");
    if (item.sourceNumber !== null && (!Number.isSafeInteger(item.sourceNumber) || Number(item.sourceNumber) < 1)) throw new Error("AI trả về số câu không hợp lệ.");
    const prompt = clean(item.prompt, 12000);
    if (typeof item.prompt !== "string" || item.prompt.length > 12000) throw new Error("Nội dung câu AI trả về quá dài; không tự cắt nội dung nguồn.");
    if (typeof item.explanation !== "string" || item.explanation.length > 12000) throw new Error("Phần giải thích AI trích xuất không hợp lệ hoặc quá dài; không tự cắt nội dung nguồn.");
    if (!prompt || !Array.isArray(item.options) || item.options.length < 2 || item.options.length > 8) throw new Error("AI trả về câu thiếu nội dung hoặc lựa chọn.");
    const options = item.options.map((option) => {
      if (!record(option) || !/^[A-H]$/.test(String(option.label)) || typeof option.content !== "string" || option.content.length > 6000 || !clean(option.content, 6000)) throw new Error("AI trả về lựa chọn không hợp lệ.");
      return { label: String(option.label), content: clean(option.content, 6000), isCorrect: false };
    }).sort((a, b) => a.label.localeCompare(b.label));
    if (options.some((option, index) => option.label !== String.fromCharCode(65 + index))) throw new Error("Ký hiệu lựa chọn do AI trả về bị thiếu hoặc trùng.");
    if (!Array.isArray(item.correctLabels) || item.correctLabels.some((label) => typeof label !== "string" || !options.some((option) => option.label === label))) throw new Error("AI trả về đáp án không khớp lựa chọn.");
    const evidence = clean(item.answerEvidence, 1500);
    // No visible evidence means no answer. This extraction route never solves the question.
    const labels = evidence ? [...new Set(item.correctLabels as string[])] : [];
    const correctIndices = options.flatMap((option, index) => labels.includes(option.label) ? [index] : []);
    options.forEach((option, index) => { option.isCorrect = correctIndices.includes(index); });
    const key = `${item.sourcePage}:${item.sourceNumber ?? prompt.toLocaleLowerCase()}`;
    if (seen.has(key)) throw new Error("AI trả về câu hỏi trùng lặp trong cùng một đợt.");
    seen.add(key);
    const warnings = ["AI hỗ trợ trích xuất; Admin cần đối chiếu trang nguồn trước khi duyệt."];
    if (evidence) warnings.push(`Dấu hiệu đáp án trong tài liệu: ${evidence}`);
    if (!correctIndices.length) warnings.push("Không có bằng chứng xác định đáp án trong tài liệu; chưa chọn đáp án đúng.");
    questions.push({
      prompt, options, correctIndices, explanation: item.explanation.trim(), sourcePage: Number(item.sourcePage),
      sourceNumber: item.sourceNumber === null ? null : Number(item.sourceNumber),
      chapterTitle: clean(item.chapterTitle, 180) || "Chưa phân chương", confidence: 0.5,
      reviewStatus: "needs_review", warnings, extractionSource: "ai", answerEvidence: evidence,
    });
  }
  return { questions, warnings: Array.isArray(value.warnings) ? value.warnings.map((warning) => clean(warning, 500)).filter(Boolean).slice(0, 20) : [] };
}

export function planAiBatches(pages: PdfPageAnalysis[]) {
  const targets = pages.filter((page) => page.issues.length).map((page) => page.pageNumber);
  const pending = new Set(targets);
  const batches: { targets: number[]; pages: PdfPageAnalysis[] }[] = [];
  for (const target of targets) {
    if (!pending.has(target)) continue;
    const context = pages.filter((page) => page.pageNumber >= target - 1 && page.pageNumber <= target + 1);
    const included = context.filter((page) => pending.has(page.pageNumber)).map((page) => page.pageNumber);
    included.forEach((page) => pending.delete(page));
    batches.push({ targets: included, pages: context });
  }
  return batches;
}

export function mergeAiQuestions(original: ParsedQuizQuestion[], incoming: ParsedQuizQuestion[], targetPages: number[]) {
  const merged = [...original];
  let changed = 0;
  const conflicts: string[] = [];
  const normalize = (text: string) => text.toLocaleLowerCase().replace(/\s+/g, " ").trim();
  const chapterKey = (title: string) => {
    const match = title.match(/(?:chapter|chương)\s*(\d+|[IVXLC]+)/iu);
    return match ? (/^\d+$/.test(match[1]) ? String(Number(match[1])) : match[1].toUpperCase()) : normalize(title);
  };
  for (const question of incoming) {
    if (!targetPages.includes(question.sourcePage)) continue;
    const numbered = merged.map((existing, index) => ({ existing, index })).filter(({ existing }) => existing.sourcePage === question.sourcePage && question.sourceNumber !== null && existing.sourceNumber === question.sourceNumber);
    const exact = merged.findIndex((existing) => existing.sourcePage === question.sourcePage && normalize(existing.prompt) === normalize(question.prompt));
    const index = exact >= 0 ? exact : numbered.length === 1 ? numbered[0].index : numbered.find(({ existing }) => chapterKey(existing.chapterTitle) === chapterKey(question.chapterTitle))?.index ?? -1;
    if (index < 0 && numbered.length > 1) { conflicts.push(`Câu ${question.sourceNumber} trùng số giữa các chương trên cùng trang; cần đối chiếu thủ công.`); continue; }
    if (index >= 0) {
      if (merged[index].reviewStatus === "ready") continue;
      merged[index] = {
        ...question,
        explanation: question.explanation.trim() || merged[index].explanation,
        chapterTitle: merged[index].chapterTitle === "Chưa phân chương" ? question.chapterTitle : merged[index].chapterTitle,
      }; changed++;
    } else {
      const numberedConflict = question.sourceNumber !== null && merged.some((existing) => existing.sourceNumber === question.sourceNumber && existing.chapterTitle === question.chapterTitle);
      if (numberedConflict) { conflicts.push(`Câu ${question.sourceNumber} có trang nguồn không khớp; giữ bản hiện tại để kiểm tra.`); continue; }
      const knownChapter = original.find((existing) => chapterKey(existing.chapterTitle) === chapterKey(question.chapterTitle));
      merged.push({ ...question, chapterTitle: knownChapter?.chapterTitle ?? question.chapterTitle }); changed++;
    }
  }
  merged.sort((a, b) => a.sourcePage - b.sourcePage || (a.sourceNumber ?? Number.MAX_SAFE_INTEGER) - (b.sourceNumber ?? Number.MAX_SAFE_INTEGER));
  return { questions: merged, changed, conflicts };
}
