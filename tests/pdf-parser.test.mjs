import assert from "node:assert/strict";
import test from "node:test";
import { parseQuizLineFixtures } from "../lib/pdf-quiz-parser.ts";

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
  assert.equal(questions[0].correctIndex, 2);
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
  assert.equal(questions[0].correctIndex, null);
  assert.equal(questions[0].reviewStatus, "needs_review");
  assert.match(questions[0].warnings.join(" "), /3 lựa chọn/);
  assert.match(questions[0].warnings.join(" "), /nhiều lựa chọn/);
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
