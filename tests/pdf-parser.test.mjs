import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { parseQuizLineFixtures } = await loadModule(new URL("../lib/pdf-quiz-parser.ts", import.meta.url));

test("PDF extraction filters recurring furniture and sends split superscripts to review/AI", async () => {
  const item = (str, y, height = 11, bold = false) => ({ str, height, width: str.length * 5, transform: [1, 0, 0, 1, 50, y], fontName: bold ? "bold" : "normal" });
  let destroyed = false;
  const pdf = {
    numPages: 2,
    async getPage(number) {
      return {
        view: [0, 0, 600, 800], commonObjs: { get: name => ({ bold: name === "bold" }) },
        async getOperatorList() {},
        async getTextContent() { return { items: [
          item("COURSE QUESTION BANK", 780, 8),
          item(`Question ${number}: Preserve the power`, 700, 11, true),
          item("n", 675.5, 9), item("A. z", 670, 11, true),
          item("B. One", 650), item("C. Two", 630), item("D. Three", 610),
          item("COURSE / QUESTION BANK", 35, 8), item(`${number} / 2`, 20, 8),
        ] }; },
      };
    },
    async destroy() { destroyed = true; },
  };
  const parser = await loadModule(new URL("../lib/pdf-quiz-parser.ts", import.meta.url), {}, { unpdf: { getDocumentProxy: async () => pdf } });
  const result = await parser.parseQuizPdf(new Uint8Array());
  assert.equal(result.questions.length, 2);
  assert.ok(result.questions.every(q => q.reviewStatus === "needs_review"));
  assert.ok(result.pages.every(page => page.issues.some(issue => issue.includes("chỉ số/công thức"))));
  assert.ok(result.pages.every(page => !page.text.includes("QUESTION BANK") && !page.text.includes(" / 2")));
  assert.equal(destroyed, true);
});

test("PDF quiz parser joins wrapped questions and detects the bold answer", () => {
  const questions = parseQuizLineFixtures([
    { text: "Câu 12: Theo tư tưởng Hồ Chí Minh, con đường phát triển", page: 9, boldRatio: 1 },
    { text: "của dân tộc Việt Nam là gì?", page: 9, boldRatio: 1 },
    { text: "A. Phát triển kinh tế thị trường", page: 9 },
    { text: "B. Phát triển độc lập", page: 9 },
    { text: "C. Độc lập dân tộc gắn liền với chủ nghĩa xã hội", page: 9, boldRatio: 1 },
    { text: "D. Cải cách hành chính", page: 9 },
  ]);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].sourceNumber, 12);
  assert.equal(questions[0].sourcePage, 9);
  assert.equal(questions[0].options[2].isCorrect, true);
  assert.equal(questions[0].options.length, 4);
  assert.equal(questions[0].reviewStatus, "ready");
  assert.deepEqual(questions[0].warnings, []);
});

test("PDF quiz parser flags ambiguous or incomplete questions for review", () => {
  const questions = parseQuizLineFixtures([
    { text: "Câu 1: Chọn phương án đúng", boldRatio: 1 },
    { text: "A. Phương án một", boldRatio: 1 },
    { text: "B. Phương án hai", boldRatio: 1 },
    { text: "C. Phương án ba" },
  ]);
  assert.equal(questions[0].options.filter(o => o.isCorrect).length, 2);
  assert.equal(questions[0].reviewStatus, "needs_review");
  assert.match(questions[0].warnings.join(" "), /3 lựa chọn/);
});

test("PDF quiz parser preserves structurally invalid questions for Admin review", () => {
  const questions = parseQuizLineFixtures([
    { text: "Câu 852:" , page: 1174 },
    { text: "Nội dung bị ngắt hoặc không nhận diện được", page: 1174 },
  ]);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].sourceNumber, 852);
  assert.equal(questions[0].sourcePage, 1174);
  assert.equal(questions[0].reviewStatus, "needs_review");
  assert.equal(questions[0].options.length, 2);
  assert.match(questions[0].warnings.join(" "), /bổ sung đáp án/);
});

test("PDF quiz parser assigns questions to the nearest chapter heading", () => {
  const questions = parseQuizLineFixtures([
    { text: "CHƯƠNG II: Tư tưởng về đại đoàn kết" },
    { text: "Câu 1: Nội dung nào thuộc chương này?" },
    { text: "A. Phương án một", boldRatio: 1 },
    { text: "B. Phương án hai" },
    { text: "C. Phương án ba" },
    { text: "D. Phương án bốn" },
  ]);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].chapterTitle, "Chương II: Tư tưởng về đại đoàn kết");
});

test("parser accepts English, abbreviated and numbered questions with source answer keys", () => {
  const parsed = parseQuizLineFixtures([
    { text: "CHAPTER 1: Basics" },
    { text: "Question 1: Pick the source answer" },
    { text: "A. Alpha" }, { text: "B. Beta" }, { text: "Answer: B" },
    { text: "Q2. Second question" },
    { text: "A) One", boldRatio: 1 }, { text: "B) Two" },
    { text: "3. Third question" }, { text: "A. Yes" }, { text: "B. No", boldRatio: 1 },
  ]);
  assert.deepEqual(parsed.map(q => q.sourceNumber), [1, 2, 3]);
  assert.deepEqual(parsed.map(q => q.correctIndices), [[1], [0], [1]]);
  assert.ok(parsed.every(q => q.chapterTitle === "Chương 1: Basics"));
});

test("decimals in wrapped math are not new questions and bold ambiguity requires review", () => {
  const parsed = parseQuizLineFixtures([
    { text: "Question 1: What is the result of" }, { text: "0.5 times the input?" },
    { text: "A. First", boldRatio: 1 }, { text: "B. Second", boldRatio: 1 },
  ]);
  assert.equal(parsed.length, 1);
  assert.match(parsed[0].prompt, /0.5 times/);
  assert.equal(parsed[0].reviewStatus, "needs_review");
});

test("chapter transitions preserve wrapped chapter titles without appending them to choices", () => {
  const parsed = parseQuizLineFixtures([
    { text: "CHAPTER 1: First" }, { text: "Question 1: Prompt" },
    { text: "A. Correct", boldRatio: 1 }, { text: "B. Other" },
    { text: "CHAPTER 2" }, { text: "Long chapter", boldRatio: 1 }, { text: "title", boldRatio: 1 },
    { text: "Question 2: Next" }, { text: "A. One", boldRatio: 1 }, { text: "B. Two" },
  ]);
  assert.equal(parsed[0].options[1].content, "Other");
  assert.equal(parsed[1].chapterTitle, "Chương 2: Long chapter title");
});

test("PDF parser separates Vietnamese explanations and recognizes answer keys without a colon", () => {
  const parsed = parseQuizLineFixtures([
    { text: "Question 1: Select the correct expression" },
    { text: "A. x[n] = δ[n]", boldRatio: 1 }, { text: "B. x[n] = 0" }, { text: "C. x[n] = 1" }, { text: "D. None" },
    { text: "Đáp án A" }, { text: "Giải thích: Vì x[n] = δ[n], X(ω) = 1." },
    { text: "A. Đây là nhận xét về lựa chọn A." }, { text: "B. Đây vẫn là lời giải, không phải lựa chọn thứ sáu.", page: 2 },
    { text: "Question 2: Next question", page: 2 }, { text: "A. Yes", page: 2 }, { text: "B. No", page: 2 }, { text: "Answer: B", page: 2 },
    { text: "Explanation", page: 2 }, { text: "The source explains why B is correct.", page: 2 },
  ]);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].prompt, "Select the correct expression");
  assert.equal(parsed[0].options.length, 4);
  assert.equal(parsed[0].options[3].content, "None");
  assert.deepEqual(parsed[0].correctIndices, [0]);
  assert.equal(parsed[0].reviewStatus, "ready");
  assert.equal(parsed[0].explanation, "Vì x[n] = δ[n], X(ω) = 1.\nA. Đây là nhận xét về lựa chọn A.\nB. Đây vẫn là lời giải, không phải lựa chọn thứ sáu.");
  assert.equal(parsed[1].sourcePage, 2);
  assert.equal(parsed[1].explanation, "The source explains why B is correct.");
});

test("explanation steps are not question starts and source explanation never implies a correct answer", () => {
  const parsed = parseQuizLineFixtures([
    { text: "Question 1: No marked answer" }, { text: "A. First" }, { text: "B. Second" },
    { text: "Solution: Compare the alternatives." }, { text: "1. B is mentioned here." },
    { text: "2. Check the source." },
    { text: "Question 2: Real next question" }, { text: "A. First" }, { text: "B. Second" }, { text: "Key: A" },
  ]);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0].correctIndices, []);
  assert.equal(parsed[0].options[1].content, "Second");
  assert.equal(parsed[0].explanation, "Compare the alternatives.\n1. B is mentioned here.\n2. Check the source.");
  assert.equal(parsed[1].explanation, "");
});

test("source explanation headings and multiple-answer keys stay distinct from options", () => {
  for (const heading of ["Giải thích:", "Lời giải:", "Explanation:", "Rationale:", "Solution:"]) {
    const parsed = parseQuizLineFixtures([
      { text: "1. First question" }, { text: "A. One" }, { text: "B. Two" }, { text: "C. Three" }, { text: "D. Four" },
      { text: "Đáp án đúng: A và C" }, { text: heading }, { text: "Both are present in the source." },
      { text: "2. Second question" }, { text: "A. One" }, { text: "B. Two" }, { text: "Answer: B Explanation: Original source text." },
    ]);
    assert.equal(parsed.length, 2);
    assert.deepEqual(parsed[0].correctIndices, [0, 2]);
    assert.equal(parsed[0].explanation, "Both are present in the source.");
    assert.equal(parsed[1].explanation, "Original source text.");
  }
});

const four = ["A. Một", "B. Hai", "C. Ba", "D. Bốn"];
const asked = (numbers, options = four) => numbers.flatMap((number) => [`Câu ${number}: Nội dung câu ${number}`, ...options]);
const parse = (...lines) => parseQuizLineFixtures(lines.flat().map((text) => ({ text })));
const letters = (questions) => questions.map((question) => question.correctIndices.map((index) => "ABCDEFGH"[index]).join(""));

test("an answer table at the end answers the questions by number and stays out of the last question", () => {
  for (const table of [
    ["Bảng đáp án", "1-B 2-AC 3-D"], ["BẢNG ĐÁP ÁN ĐỀ SỐ 1", "1.B 2.A,C 3.D"], ["Đáp án: 1B; 2AC; 3D"], ["Đáp án", "Câu 1: B Câu 2: A, C", "Câu 3: D"],
    ["ĐÁP ÁN", "1. B", "2. AC", "3. D"], ["Answer key", "1 B 2 AC 3 D"], ["BẢNG ĐÁP ÁN", "Câu 1 2 3", "Đáp án B AC D"], ["BẢNG ĐÁP ÁN", "1 2", "B AC", "3", "D"],
  ]) {
    const questions = parse(asked([1, 2, 3]), table);
    assert.deepEqual(letters(questions), ["B", "AC", "D"], table.join(" / "));
    assert.equal(questions[2].options[3].content, "Bốn"); assert.equal(questions[0].reviewStatus, "ready"); assert.match(questions[0].answerEvidence, /Bảng đáp án/);
  }
  assert.deepEqual(letters(parse(asked([1, 2, 3, 4, 5]), "1-B 2-B 3-A 4-B 5-C")), ["B", "B", "A", "B", "C"], "a clear table needs no heading");
});

test("numbers that restart per chapter are matched by chapter, and unclear tables give no answer", () => {
  const book = ["Chương 1: Mở đầu", ...asked([1, 2]), "Chương 2: Tiếp theo", ...asked([1, 2])];
  assert.deepEqual(letters(parse(book, "Đáp án", "Chương 1", "1-A 2-B", "Chương 2", "1-C 2-D")), ["A", "B", "C", "D"]);
  assert.deepEqual(letters(parse(book, "Đáp án", "1-A 2-B")), ["", "", "", ""], "which chapter is meant is not guessed");
  assert.deepEqual(letters(parse(asked([1, 2]), "Đáp án", "1-A 2-B", asked([1, 2]), "Đáp án", "1-C 2-D")), ["A", "B", "C", "D"], "a table after each part");
  const twice = parse(asked([1, 2]), "Đáp án mã đề 101", "1-A 2-B", "Đáp án mã đề 102", "1-C 2-B");
  assert.deepEqual(letters(twice), ["", "B"]); assert.equal(twice[0].reviewStatus, "needs_review");
});

test("a table that contradicts the question is flagged, and matching questions are not tables", () => {
  const [first] = parse(asked([1]), "Đáp án: A", asked([2]), "Bảng đáp án", "1-B 2-C");
  assert.deepEqual(first.correctIndices, [0]); assert.match(first.warnings.join(), /bảng đáp án không trùng/);
  const [match] = parse("Câu 1: Nối cột", "A. 1-A 2-B 3-C", "B. 1-B 2-A 3-C", "Đáp án: B");
  assert.deepEqual([match.options.length, match.options[0].content, match.correctIndices], [2, "1-A 2-B 3-C", [1]]);
  const [plain] = parse("Câu 1: Chọn", "A. Một", "B. Hai", "Đáp án", "là phần được in ở cuối sách");
  assert.match(plain.options[1].content, /Đáp án là phần/, "a heading without a table is ordinary text");
});

test("the usual number of choices comes from the document", () => {
  const questions = parse(asked([1, 2, 3, 4, 5], ["A. Đúng", "B. Sai"]), asked([6], ["A. Một", "B. Hai", "C. Ba"]), "Đáp án", "1-A 2-B 3-A 4-B 5-A 6-C");
  assert.deepEqual(questions.map((question) => question.reviewStatus), ["ready", "ready", "ready", "ready", "ready", "needs_review"]);
  assert.match(questions[5].warnings.join(), /3 lựa chọn thay vì 2/);
});
