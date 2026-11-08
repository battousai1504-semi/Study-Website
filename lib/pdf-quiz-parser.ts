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
};

export type ParseQuizPdfOptions = {
  startPage?: number;
  endPage?: number;
  limit?: number;
  randomize?: boolean;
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
};

type ParsedLine = {
  text: string;
  page: number;
  y: number;
  boldCharacters: number;
  totalCharacters: number;
};

type WorkingOption = {
  label: string;
  content: string;
  boldCharacters: number;
  totalCharacters: number;
};

type WorkingQuestion = {
  prompt: string;
  sourcePage: number;
  sourceNumber: number | null;
  chapterTitle: string;
  options: WorkingOption[];
  explicitAnswer: string | null;
};

function ensureRuntimePolyfills() {
  const preciseMath = Math as Math & { sumPrecise?: (values: Iterable<number>) => number };
  preciseMath.sumPrecise ??= (values) => Array.from(values).reduce((sum, value) => sum + value, 0);
}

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

    if (content.items.length < 15) {
      try {
        const { createWorker } = await import("tesseract.js");
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport }).promise;
          const worker = await createWorker("vie");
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
      lines.push({ ...joined, page: pageNumber, y: group.y });
    }

    options.onProgress?.({
      processedPages: pageNumber - options.startPage + 1,
      totalPages,
      detectedQuestions: lines.filter((line) => /^Câu\s*(?:hỏi\s*)?\d+/iu.test(line.text)).length,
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
  const explicitIndex = question.explicitAnswer
    ? originalOptions.findIndex((option) => option.label === question.explicitAnswer)
    : -1;
  
  let correctIndices: number[] = [];
  if (explicitIndex >= 0) {
    correctIndices = [explicitIndex];
  } else if (boldCandidates.length > 0) {
    correctIndices = boldCandidates;
  }

  const prompt = cleanText(question.prompt);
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
    explanation: "",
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
  let currentChapter = "Chưa phân chương";

  function finishCurrent() {
    const parsed = finalizeQuestion(current);
    if (parsed) questions.push(parsed);
    current = null;
    currentOption = null;
  }

  for (const line of lines) {
    const chapterMatch = line.text.match(/^(?:chương|chapter)\s+([IVXLC\d]+)\s*[:.\-–]?\s*(.*)$/iu);
    if (chapterMatch) {
      const suffix = cleanText(chapterMatch[2] ?? "");
      currentChapter = cleanText(`Chương ${chapterMatch[1].toUpperCase()}${suffix ? `: ${suffix}` : ""}`);
      continue;
    }
    const questionMatch = line.text.match(/^Câu\s*(?:hỏi\s*)?(\d+)\s*[:.)-]\s*(.*)$/iu);
    if (questionMatch) {
      finishCurrent();
      current = {
        prompt: questionMatch[2] ?? "",
        sourcePage: line.page,
        sourceNumber: Number(questionMatch[1]),
        chapterTitle: currentChapter,
        options: [],
        explicitAnswer: null,
      };
      continue;
    }
    if (!current) continue;

    const explicitAnswer = line.text.match(/^(?:Đáp\s*án|ĐA)\s*[:\-]\s*([A-H])\b/iu);
    if (explicitAnswer) {
      current.explicitAnswer = explicitAnswer[1].toUpperCase();
      currentOption = null;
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

export async function parseQuizPdf(data: Uint8Array, options: ParseQuizPdfOptions = {}) {
  ensureRuntimePolyfills();
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data) as unknown as PdfDocument;
  const startPage = Math.max(1, Math.min(options.startPage ?? 1, pdf.numPages));
  const endPage = Math.max(startPage, Math.min(options.endPage ?? pdf.numPages, pdf.numPages));
  const contextLines = startPage > 1
    ? await extractLines(pdf, { startPage: 1, endPage: startPage - 1 })
    : [];
  const selectedLines = await extractLines(pdf, { ...options, startPage, endPage });
  let questions = parseLines([...contextLines, ...selectedLines])
    .filter((question) => question.sourcePage >= startPage && question.sourcePage <= endPage);
  if (options.randomize) questions = shuffle(questions);
  if (options.limit && options.limit > 0) questions = questions.slice(0, options.limit);
  return { totalPages: pdf.numPages, startPage, endPage, questions };
}
