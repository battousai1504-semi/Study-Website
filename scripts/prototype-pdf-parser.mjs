import { readFile } from "node:fs/promises";
import { parseQuizPdf } from "../lib/pdf-quiz-parser.ts";

const pdfPath = process.argv[2];
if (!pdfPath) throw new Error("Usage: node --experimental-strip-types scripts/prototype-pdf-parser.mjs <pdf-path>");

const result = await parseQuizPdf(new Uint8Array(await readFile(pdfPath)), {
  startPage: Number(process.argv[3] ?? 7),
  endPage: Number(process.argv[4] ?? 9),
});

console.log(JSON.stringify({
  totalPages: result.totalPages,
  detected: result.questions.length,
  questions: result.questions.map((question) => ({
    number: question.sourceNumber,
    page: question.sourcePage,
    chapter: question.chapterTitle,
    answer: question.correctIndex === null ? null : String.fromCharCode(65 + question.correctIndex),
    confidence: question.confidence,
    options: question.options.length,
    prompt: question.prompt.slice(0, 80),
    warnings: question.warnings,
  })),
}, null, 2));
