export type ParsedQuizOption = {
  label: string;
  content: string;
  isCorrect: boolean;
};

export type ParsedQuizQuestion = {
  prompt: string;
  explanation: string;
  options: ParsedQuizOption[];
  correctIndices: number[];
  sourcePage: number;
  sourceNumber: number | null;
  chapterTitle: string;
  confidence: number;
  reviewStatus: "ready" | "needs_review";
  warnings: string[];
  extractionSource?: "parser" | "ai";
  answerEvidence?: string;
};

export type ParseQuizPdfOptions = {
  startPage?: number;
  endPage?: number;
  limit?: number;
  randomize?: boolean;
  ocr?: boolean;
  onProgress?: (progress: { processedPages: number; totalPages: number; detectedQuestions: number }) => void;
};

type TextItem = {
  str?: string;
  width?: number;
  height?: number;
  fontName?: string;
  transform?: number[];
};

type LoadedFont = { name?: string; bold?: boolean; black?: boolean };

type PdfPage = {
  view: number[];
  commonObjs: { get(name: string): LoadedFont };
  getOperatorList(): Promise<unknown>;
  getTextContent(): Promise<{ items: TextItem[] }>;
  getViewport(options: { scale: number }): { width: number; height: number };
  render(options: { canvasContext: unknown; viewport: unknown }): { promise: Promise<void> };
};

type PdfDocument = {
  numPages: number;
  getPage(page: number): Promise<PdfPage>;
  destroy?(): Promise<void>;
};

type ParsedLine = {
  text: string;
  page: number;
  y: number;
  boldCharacters: number;
  totalCharacters: number;
  margin?: boolean;
  smallScript?: boolean;
};

type WorkingOption = {
  label: string;
  content: string;
  boldCharacters: number;
  totalCharacters: number;
};

type WorkingQuestion = {
  prompt: string;
  explanationLines: string[];
  sourcePage: number;
  sourceNumber: number | null;
  chapterTitle: string;
  options: WorkingOption[];
  explicitAnswers: string[] | null;
};

function ensureRuntimePolyfills() {
  const preciseMath = Math as Math & { sumPrecise?: (values: Iterable<number>) => number };
  preciseMath.sumPrecise ??= (values) => Array.from(values).reduce((sum, value) => sum + value, 0);
}

const QUESTION_START = /^(?:(?:Câu(?:\s*hỏi)?|Question|Q)\s*[.:-]?\s*)?(\d+)\s*[:.)-]\s*(.*)$/iu;
const EXPLANATION_START = /^(?:Giải\s*thích|Lời\s*giải|Explanation|Rationale|Solution)(?:\s*[:：–-]\s*(.*))?$/iu;
const EXPLICIT_ANSWER = /^(?:Đáp\s*án(?:\s*đúng)?|ĐA|Correct\s*answers?|Answers?|Key)(?:\s*[:=\-]\s*|\s+)([A-H](?:(?:\s*[,;&/]\s*|\s+(?:và|and)\s+)[A-H])*)\b/iu;

function cleanText(value: string) {
  return value
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:?!])/g, "$1")
    .replace(/([([{])\s+/g, "$1")
    .trim();
}

function isBoldFont(font: LoadedFont | undefined) {
  const name = font?.name?.toLocaleLowerCase("en") ?? "";
  return Boolean(font?.bold || font?.black || /bold|black|heavy|semibold/.test(name));
}

function joinLine(items: Array<TextItem & { x: number; y: number; bold: boolean }>) {
  const sorted = [...items].sort((left, right) => left.x - right.x);
  let text = "";
  let previousEnd: number | null = null;
  let previousHeight = 12;
  let boldCharacters = 0;
  let totalCharacters = 0;

  for (const item of sorted) {
    const fragment = item.str?.trim();
    if (!fragment) continue;
    const gap = previousEnd === null ? 0 : item.x - previousEnd;
    const needsSpace = Boolean(text)
      && gap > Math.max(1.2, Math.min(previousHeight, item.height ?? previousHeight) * 0.07)
      && !/\s$/.test(text)
      && !/^[,.;:?!%)\]}]/.test(fragment);
    if (needsSpace) text += " ";
    text += fragment;
    const characterCount = fragment.replace(/\s/g, "").length;
    totalCharacters += characterCount;
    if (item.bold) boldCharacters += characterCount;
    previousEnd = item.x + (item.width ?? 0);
    previousHeight = item.height ?? previousHeight;
  }

  return { text: cleanText(text), boldCharacters, totalCharacters };
}

async function extractLines(pdf: PdfDocument, options: Required<Pick<ParseQuizPdfOptions, "startPage" | "endPage">> & ParseQuizPdfOptions) {
  const lines: ParsedLine[] = [];
  const totalPages = options.endPage - options.startPage + 1;

  for (let pageNumber = options.startPage; pageNumber <= options.endPage; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    await page.getOperatorList();
    const heights = content.items.map((item) => item.height ?? 0).filter((height) => height > 0).sort((a, b) => a - b);
    const medianHeight = heights[Math.floor(heights.length / 2)] ?? 12;
    const fontCache = new Map<string, LoadedFont | undefined>();
    const groups: Array<{ y: number; items: Array<TextItem & { x: number; y: number; bold: boolean }> }> = [];

    for (const item of content.items) {
      if (!item.str?.trim() || !item.transform?.length) continue;
      const x = item.transform[4] ?? 0;
      const y = item.transform[5] ?? 0;
      const fontName = item.fontName ?? "";
      if (!fontCache.has(fontName)) {
        try {
          fontCache.set(fontName, page.commonObjs.get(fontName));
        } catch {
          fontCache.set(fontName, undefined);
        }
      }
      let group = groups.find((candidate) => Math.abs(candidate.y - y) <= 1.4);
      if (!group) {
        group = { y, items: [] };
        groups.push(group);
      }
      group.items.push({ ...item, x, y, bold: isBoldFont(fontCache.get(fontName)) });
    }

    if (options.ocr && content.items.length < 15) {
      try {
        const { createWorker } = await import("tesseract.js");
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport }).promise;
          const worker = await createWorker(["eng", "vie"]);
          const { data: { text } } = await worker.recognize(canvas);
          await worker.terminate();
          
          const ocrLines = text.split('\n').filter(l => l.trim().length > 0);
          const pageHeight = Math.abs((page.view[3] ?? viewport.height) - (page.view[1] ?? 0));
          let pseudoY = pageHeight - 50;
          for (const lineText of ocrLines) {
            pseudoY -= 20;
            lines.push({
              text: lineText,
              page: pageNumber,
              y: pseudoY,
              boldCharacters: 0,
              totalCharacters: lineText.length,
            });
          }
        }
      } catch (e) {
        console.warn("OCR failed on page", pageNumber, e);
      }
    }

    const pageHeight = Math.abs((page.view[3] ?? 0) - (page.view[1] ?? 0));
    for (const group of groups.sort((left, right) => right.y - left.y)) {
      const joined = joinLine(group.items);
      if (!joined.text) continue;
      if (/^\d{1,4}$/.test(joined.text) && (group.y < pageHeight * 0.09 || group.y > pageHeight * 0.94)) continue;
      // PDF superscripts commonly use 9pt alongside 11pt body text. They are
      // separate baselines here, so their placement cannot be trusted as prose.
      lines.push({ ...joined, page: pageNumber, y: group.y, margin: group.y < pageHeight * 0.08 || group.y > pageHeight * 0.94, smallScript: Math.max(...group.items.map((item) => item.height ?? medianHeight)) < medianHeight * 0.9 });
    }

    options.onProgress?.({
      processedPages: pageNumber - options.startPage + 1,
      totalPages,
      detectedQuestions: lines.filter((line) => QUESTION_START.test(line.text) && (!/^\d/.test(line.text) || /^\d+\s*[.)]\s+\S/u.test(line.text))).length,
    });
  }

  return lines;
}

function isSectionHeading(text: string) {
  return /^(?:Chương|Phần|Mục\s+lục|[IVXLC]+\s*[-–.]|\d+(?:\.\d+)*\s*[.)-]\s+[\p{Lu}Đ])/iu.test(text);
}

function finalizeQuestion(question: WorkingQuestion | null): ParsedQuizQuestion | null {
  if (!question) return null;
  const warnings: string[] = [];
  const originalOptions = question.options.map((option) => ({ ...option }));
  const boldCandidates = originalOptions
    .map((option, index) => ({
      index,
      ratio: option.totalCharacters ? option.boldCharacters / option.totalCharacters : 0,
    }))
    .filter((candidate) => candidate.ratio >= 0.62)
    .map((candidate) => candidate.index);
  const explicitIndices = question.explicitAnswers
    ? originalOptions.flatMap((option, index) => question.explicitAnswers!.includes(option.label) ? [index] : [])
    : [];
  
  let correctIndices: number[] = [];
  if (explicitIndices.length) {
    correctIndices = explicitIndices;
  } else if (boldCandidates.length > 0) {
    correctIndices = boldCandidates;
  }

  const prompt = cleanText(question.prompt);
  if (correctIndices.length > 1) warnings.push("Có nhiều lựa chọn được đánh dấu đúng; Admin cần xác nhận câu nhiều đáp án.");
  if (question.explicitAnswers && explicitIndices.length !== question.explicitAnswers.length) warnings.push("Ký hiệu đáp án không khớp các lựa chọn.");
  if (explicitIndices.length && boldCandidates.length && [...explicitIndices].sort().join() !== [...boldCandidates].sort().join()) warnings.push("Đáp án ghi rõ và định dạng in đậm không trùng nhau.");
  if (!prompt) warnings.push("Chưa nhận diện được nội dung câu hỏi; Admin cần dò lại từ tài liệu.");
  if (originalOptions.length < 2) warnings.push(`Chỉ nhận diện ${originalOptions.length} lựa chọn; Admin cần bổ sung đáp án.`);
  else if (originalOptions.length !== 4) warnings.push(`Nhận diện ${originalOptions.length} lựa chọn thay vì 4.`);
  if (originalOptions.some((option) => !cleanText(option.content))) warnings.push("Có lựa chọn chưa nhận diện được nội dung.");
  if (correctIndices.length === 0) {
    warnings.push("Chưa xác định được đáp án đúng.");
  }

  const options = originalOptions.map((option, index) => ({
    label: option.label,
    content: cleanText(option.content) || `[Cần bổ sung đáp án ${option.label}]`,
    isCorrect: correctIndices.includes(index),
  }));
  while (options.length < 2) {
    const label = String.fromCharCode(65 + options.length);
    options.push({ label, content: `[Cần bổ sung đáp án ${label}]`, isCorrect: false });
  }
  const invalidStructure = !prompt || originalOptions.length < 2 || originalOptions.some((option) => !cleanText(option.content));
  const confidence = invalidStructure
    ? 0.1
    : correctIndices.length === 0
    ? 0.5
    : originalOptions.length === 4 ? 0.99 : 0.9;
  return {
    prompt: prompt || `[Cần bổ sung nội dung câu ${question.sourceNumber ?? "chưa rõ"}]`,
    explanation: question.explanationLines.join("\n").trim(),
    extractionSource: "parser",
    answerEvidence: correctIndices.length ? `${explicitIndices.length ? "Đáp án ghi trong tài liệu" : "Lựa chọn in đậm"}: ${correctIndices.map((index) => originalOptions[index].label).join(", ")}` : "",
    options,
    correctIndices,
    sourcePage: question.sourcePage,
    sourceNumber: question.sourceNumber,
    chapterTitle: question.chapterTitle,
    confidence,
    reviewStatus: warnings.length || confidence < 0.9 ? "needs_review" : "ready",
    warnings,
  };
}

function parseLines(lines: ParsedLine[]) {
  const questions: ParsedQuizQuestion[] = [];
  let current: WorkingQuestion | null = null;
  let currentOption: WorkingOption | null = null;
  let readingExplanation = false;
  let currentChapter = "Chưa phân chương";
  let pendingChapterTitle = false;

  function finishCurrent() {
    const parsed = finalizeQuestion(current);
    if (parsed) questions.push(parsed);
    current = null;
    currentOption = null;
    readingExplanation = false;
  }

  for (const [lineIndex, line] of lines.entries()) {
    const chapterMatch = line.text.match(/^(?:chương|chapter)\s+([IVXLC\d]+)\s*[:.\-–]?\s*(.*)$/iu);
    if (chapterMatch) {
      finishCurrent();
      const suffix = cleanText(chapterMatch[2] ?? "");
      currentChapter = cleanText(`Chương ${chapterMatch[1].toUpperCase()}${suffix ? `: ${suffix}` : ""}`);
      pendingChapterTitle = !suffix;
      continue;
    }
    const questionMatch = line.text.match(QUESTION_START);
    const numberedOnly = /^\d/.test(line.text);
    // A numbered explanation step is not a new question just because the next
    // real question has choices nearby. Stop lookahead at that next boundary.
    const following = lines.slice(lineIndex + 1, lineIndex + 15);
    const nextBoundary = following.findIndex((next) => EXPLANATION_START.test(next.text)
      || QUESTION_START.test(next.text) && (!/^\d/.test(next.text) || /^\d+\s*[.)]\s+\S/u.test(next.text)));
    const candidateLines = nextBoundary < 0 ? following : following.slice(0, nextBoundary);
    const nearbyOptions = candidateLines.some((next) => /^[A-H]\s*[.)]\s+/iu.test(next.text));
    if (questionMatch && (!numberedOnly || /^\d+\s*[.)]\s+\S/u.test(line.text) && nearbyOptions)) {
      finishCurrent();
      pendingChapterTitle = false;
      current = {
        prompt: questionMatch[2] ?? "",
        explanationLines: [],
        sourcePage: line.page,
        sourceNumber: Number(questionMatch[1]),
        chapterTitle: currentChapter,
        options: [],
        explicitAnswers: null,
      };
      continue;
    }
    if (!current) {
      if (pendingChapterTitle && !isSectionHeading(line.text)) {
        currentChapter = `${currentChapter}${currentChapter.includes(":") ? " " : ": "}${cleanText(line.text)}`.slice(0, 180);
        pendingChapterTitle = line.boldCharacters / Math.max(1, line.totalCharacters) >= 0.62;
      }
      continue;
    }

    const explanationStart = line.text.match(EXPLANATION_START);
    if (explanationStart) {
      readingExplanation = true;
      currentOption = null;
      if (explanationStart[1]) current.explanationLines.push(explanationStart[1]);
      continue;
    }
    if (readingExplanation) {
      current.explanationLines.push(line.text);
      continue;
    }

    const explicitAnswer = line.text.match(EXPLICIT_ANSWER);
    if (explicitAnswer) {
      current.explicitAnswers = explicitAnswer[1].toUpperCase().match(/\b[A-H]\b/g);
      currentOption = null;
      const inlineExplanation = line.text.slice(explicitAnswer[0].length).trim().match(EXPLANATION_START);
      if (inlineExplanation) {
        readingExplanation = true;
        if (inlineExplanation[1]) current.explanationLines.push(inlineExplanation[1]);
      }
      continue;
    }

    const optionMatch = line.text.match(/^([A-H])\s*[.)]\s*(.*)$/iu);
    if (optionMatch) {
      currentOption = {
        label: optionMatch[1].toUpperCase(),
        content: optionMatch[2] ?? "",
        boldCharacters: line.boldCharacters,
        totalCharacters: line.totalCharacters,
      };
      current.options.push(currentOption);
      continue;
    }

    if (currentOption) {
      if (current.options.length >= 2 && isSectionHeading(line.text)) continue;
      currentOption.content = cleanText(`${currentOption.content} ${line.text}`);
      currentOption.boldCharacters += line.boldCharacters;
      currentOption.totalCharacters += line.totalCharacters;
    } else if (!isSectionHeading(line.text)) {
      current.prompt = cleanText(`${current.prompt} ${line.text}`);
    }
  }

  finishCurrent();
  return questions;
}

export function parseQuizLineFixtures(lines: Array<{ text: string; page?: number; boldRatio?: number }>) {
  return parseLines(lines.map((line, index) => {
    const totalCharacters = line.text.replace(/\s/g, "").length;
    return {
      text: line.text,
      page: line.page ?? 1,
      y: 1000 - index,
      totalCharacters,
      boldCharacters: Math.round(totalCharacters * (line.boldRatio ?? 0)),
    };
  }));
}

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const target = Math.floor(Math.random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

export type PdfPageAnalysis = {
  pageNumber: number;
  text: string;
  questionCount: number;
  issues: string[];
};

function filterPageFurniture(lines: ParsedLine[]) {
  const signatures = new Map<string, Set<number>>();
  const signature = (text: string) => cleanText(text).toLocaleLowerCase().replace(/\d+/g, "#");
  for (const line of lines) {
    if (!line.margin || QUESTION_START.test(line.text) || EXPLANATION_START.test(line.text) || EXPLICIT_ANSWER.test(line.text) || /^[A-H]\s*[.)]/iu.test(line.text)) continue;
    const key = signature(line.text);
    const pages = signatures.get(key) ?? new Set<number>();
    pages.add(line.page);
    signatures.set(key, pages);
  }
  return lines.filter((line) => {
    if (!line.margin || QUESTION_START.test(line.text) || EXPLANATION_START.test(line.text) || EXPLICIT_ANSWER.test(line.text) || /^[A-H]\s*[.)]/iu.test(line.text)) return true;
    if (/^(?:page\s*)?\d+\s*(?:\/|of)\s*\d+$/iu.test(line.text)) return false;
    return (signatures.get(signature(line.text))?.size ?? 0) < 2;
  });
}

export async function parseQuizPdf(data: Uint8Array, options: ParseQuizPdfOptions = {}) {
  ensureRuntimePolyfills();
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data) as unknown as PdfDocument;
  try {
    const startPage = Math.max(1, Math.min(options.startPage ?? 1, pdf.numPages));
    const endPage = Math.max(startPage, Math.min(options.endPage ?? pdf.numPages, pdf.numPages));
    const contextLines = startPage > 1 ? await extractLines(pdf, { startPage: 1, endPage: startPage - 1, ocr: options.ocr }) : [];
    const selectedLines = await extractLines(pdf, { ...options, startPage, endPage });
    const lines = filterPageFurniture([...contextLines, ...selectedLines]);
    let questions = parseLines(lines).filter((q) => q.sourcePage >= startPage && q.sourcePage <= endPage);
    const pages: PdfPageAnalysis[] = [];
    for (let pageNumber = startPage; pageNumber <= endPage; pageNumber++) {
      const pageLines = lines.filter((line) => line.page === pageNumber);
      const text = pageLines.map((line) => line.totalCharacters && line.boldCharacters / line.totalCharacters >= 0.62 ? `<b>${line.text}</b>` : line.text).join("\n");
      const pageQuestions = questions.filter((q) => q.sourcePage === pageNumber);
      if (pageLines.some((line) => line.smallScript && !line.margin)) {
        const warning = "Trang có chỉ số/công thức tách dòng; cần đối chiếu hình PDF để giữ đúng ký hiệu.";
        const firstStart = pageLines.findIndex((line) => QUESTION_START.test(line.text));
        const continuation = pageLines.slice(0, firstStart < 0 ? undefined : firstStart).some((line) => line.smallScript && !line.margin)
          ? questions.filter((q) => q.sourcePage < pageNumber).at(-1) : undefined;
        if (continuation) {
          continuation.reviewStatus = "needs_review";
          if (!continuation.warnings.includes(warning)) continuation.warnings.push(warning);
          const origin = pages.find((page) => page.pageNumber === continuation.sourcePage);
          if (origin && !origin.issues.includes(warning)) origin.issues.push(warning);
        }
        for (const question of pageQuestions) {
          question.reviewStatus = "needs_review";
          question.warnings.push(warning);
        }
      }
      const issues = [...new Set(pageQuestions.flatMap((q) => q.warnings))];
      if (text.trim().length < 40) issues.push("Trang có ít văn bản; có thể là bản scan hoặc hình ảnh.");
      if (!pageQuestions.length && pageLines.some((line) => /^[A-H]\s*[.)]/iu.test(line.text))) issues.push("Có lựa chọn nhưng chưa nhận diện được câu hỏi bắt đầu trên trang.");
      if (!questions.length && text.trim().length >= 40) issues.push("Chưa nhận diện được câu hỏi; cần kiểm tra định dạng hoặc bố cục của trang.");
      if (text.includes("\uFFFD")) issues.push("Văn bản có ký tự không đọc được.");
      pages.push({ pageNumber, text: text.slice(0, 24000), questionCount: pageQuestions.length, issues });
    }
    for (let i = 1; i < questions.length; i++) {
      const previous = questions[i - 1], current = questions[i];
      if (previous.chapterTitle !== current.chapterTitle || previous.sourceNumber === null || current.sourceNumber === null) continue;
      if (current.sourceNumber > previous.sourceNumber + 1) {
        for (const page of pages.filter((p) => p.pageNumber >= previous.sourcePage && p.pageNumber <= current.sourcePage)) {
          page.issues.push(`Thiếu số câu giữa ${previous.sourceNumber} và ${current.sourceNumber}.`);
        }
      } else if (current.sourceNumber === previous.sourceNumber) {
        pages.find((p) => p.pageNumber === current.sourcePage)?.issues.push(`Trùng số câu ${current.sourceNumber}.`);
      }
    }
    if (options.randomize) questions = shuffle(questions);
    if (options.limit && options.limit > 0) questions = questions.slice(0, options.limit);
    return { totalPages: pdf.numPages, startPage, endPage, questions, pages };
  } finally {
    await pdf.destroy?.();
  }
}

export async function renderQuizPdfPages(data: Uint8Array, analyses: PdfPageAnalysis[], signal?: AbortSignal) {
  ensureRuntimePolyfills();
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data) as unknown as PdfDocument;
  try {
    const rendered = [];
    for (const analysis of analyses) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(analysis.pageNumber);
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2.5, 1800 / Math.max(original.width, original.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Trình duyệt không hỗ trợ đọc ảnh trang PDF.");
      await page.render({ canvasContext: context, viewport }).promise;
      const imageBase64 = canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
      canvas.width = canvas.height = 0;
      rendered.push({ pageNumber: analysis.pageNumber, text: analysis.text, imageBase64 });
    }
    return rendered;
  } finally { await pdf.destroy?.(); }
}
