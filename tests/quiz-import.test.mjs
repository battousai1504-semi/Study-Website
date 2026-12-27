import assert from "node:assert/strict";
import test from "node:test";
import { courseWithQuiz, createApp } from "./helpers/app.mjs";

const I = "/api/library/quiz-imports";
const parsed = (from, count, extra = {}) => Array.from({ length: count }, (_, index) => ({ prompt: `Câu ${from + index}`, sourceNumber: from + index, sourcePage: 1, chapterTitle: "Chương A", confidence: 95, reviewStatus: "ready", warnings: [],
  explanation: `Lời giải ${from + index}`, options: [{ content: "A", isCorrect: true }, { content: "B", isCorrect: false }], ...extra }));
async function setup(t) {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a"), made = await courseWithQuiz(owner, { sharing: "everyone" });
  app.run("INSERT INTO documents (id, course_id, object_key, name, size, content_type, created_at) VALUES ('pdf', ?, 'k', 'Đề.pdf', 1, 'application/pdf', '')", made.courseId);
  const start = async (person = owner) => person.post(I, { courseId: made.courseId, documentId: "pdf", title: "Đề thi", totalPages: 2 });
  return { app, owner, friend, start, ...made };
}

test("an import becomes one private quiz with questions, answers, explanations and bank copies", async (t) => {
  const { app, owner, friend, start } = await setup(t), { jobId, quizId } = (await start()).body;
  await owner.patch(I, { jobId, offset: 0, questions: parsed(1, 40), progress: 80 });
  assert.equal((await owner.get("/api/bootstrap")).body.courses[0].quizzes.length, 1, "an unfinished import is not listed");
  await owner.patch(I, { jobId, offset: 40, questions: parsed(41, 5), complete: true });
  const quiz = (await owner.get(`/api/quizzes?quizId=${quizId}&mode=edit`)).body.quiz;
  assert.deepEqual([quiz.questions.length, quiz.questions[44].prompt, quiz.questions[44].explanation, quiz.questions[44].sourceNumber, quiz.questions[0].chapterTitle, quiz.status], [45, "Câu 45", "Lời giải 45", 45, "Chương A", "draft"]);
  assert.equal(app.value("SELECT COUNT(*) FROM question_bank_items WHERE import_job_id = ?", jobId), 45);
  assert.equal((await friend.get("/api/bootstrap")).body.courses[0].quizzes.length, 1, "friends see it only when the owner shows it");
  assert.equal((await owner.patch(I, { jobId, offset: 0, questions: parsed(1, 1) })).status, 409, "a finished import takes no more data");
});

test("incomplete questions are kept, explained and flagged instead of lost", async (t) => {
  const { owner, start } = await setup(t), { jobId, quizId } = (await start()).body;
  await owner.patch(I, { jobId, offset: 0, complete: true, questions: [{ prompt: "", options: [{ content: "Một mình", isCorrect: false }], reviewStatus: "ready", confidence: 90 }, ...parsed(2, 1, { extractionSource: "ai" })] });
  const [broken, ai] = (await owner.get(`/api/quizzes?quizId=${quizId}&mode=edit`)).body.quiz.questions;
  assert.equal(broken.reviewStatus, "needs_review"); assert.equal(broken.options.length, 2); assert.ok(broken.warnings.length >= 3);
  assert.equal(ai.reviewStatus, "needs_review", "a question read by AI always needs a look");
  assert.equal((await owner.patch("/api/library/quizzes", { action: "approve", quizId, questionId: broken.id })).status, 400, "placeholders cannot be approved");
});

test("sending a batch again replaces it, and a failed batch changes nothing", async (t) => {
  const { app, owner, start } = await setup(t), { jobId, quizId } = (await start()).body, count = () => app.value("SELECT COUNT(*) FROM course_questions WHERE quiz_id = ?", quizId);
  for (let round = 0; round < 2; round++) await owner.patch(I, { jobId, offset: 0, questions: parsed(1, 3) });
  assert.equal(count(), 3); assert.equal(app.value("SELECT COUNT(*) FROM question_bank_items WHERE import_job_id = ?", jobId), 3);
  t.mock.method(console, "error", () => {});
  app.sqlite.exec("CREATE TRIGGER fail BEFORE INSERT ON course_answer_options BEGIN SELECT RAISE(ABORT, 'synthetic'); END;");
  assert.equal((await owner.patch(I, { jobId, offset: 0, questions: parsed(7, 3) })).status, 500);
  assert.deepEqual([count(), app.value("SELECT prompt FROM course_questions WHERE quiz_id = ? ORDER BY position", quizId)], [3, "Câu 1"]);
  assert.equal((await owner.patch(I, { jobId, offset: 0, questions: parsed(1, 41) })).status, 400);
  assert.equal((await owner.patch(I, { jobId, offset: 1490, questions: parsed(1, 20) })).status, 400);
});

test("R27: importing the same PDF again leaves the quiz in use and its results untouched", async (t) => {
  const { app, owner, friend, start } = await setup(t), first = (await start()).body;
  await owner.patch(I, { jobId: first.jobId, offset: 0, questions: parsed(1, 2), complete: true });
  await owner.patch("/api/library/quizzes", { action: "publish", quizId: first.quizId });
  await friend.post("/api/quiz-attempts", { quizId: first.quizId, answers: [] });
  const second = (await start()).body;
  await owner.patch(I, { jobId: second.jobId, offset: 0, questions: parsed(1, 2), complete: true });
  assert.equal((await friend.get(`/api/quizzes?quizId=${first.quizId}`)).status, 200);
  assert.deepEqual(app.one("SELECT status, is_archived AS hidden FROM course_quizzes WHERE id = ?", first.quizId), { status: "published", hidden: 0 });
  // The same question twice in the bank is asked once.
  assert.equal((await owner.post("/api/learner/practice-quizzes", { courseId: 1, questionCount: 50 })).body.questionCount, 2);
});

test("cancelled, empty and abandoned imports leave nothing behind", async (t) => {
  const { app, owner, start } = await setup(t), left = () => [app.value("SELECT COUNT(*) FROM course_quizzes"), app.value("SELECT COUNT(*) FROM question_bank_items")], before = left();
  const cancelled = (await start()).body;
  await owner.patch(I, { jobId: cancelled.jobId, offset: 0, questions: parsed(1, 5) });
  assert.equal((await owner.delete(I, { jobId: cancelled.jobId })).status, 200);
  assert.deepEqual(left(), before);

  const abandoned = (await start()).body; // e.g. the browser was closed halfway
  await owner.patch(I, { jobId: abandoned.jobId, offset: 0, questions: parsed(1, 5) });
  const next = (await start()).body;
  assert.deepEqual(left(), [before[0] + 1, before[1]]);
  assert.equal((await owner.patch(I, { jobId: next.jobId, complete: true })).status, 422, "no questions found");
  assert.equal((await owner.patch(I, { jobId: next.jobId, offset: 0, questions: parsed(1, 1), complete: true })).status, 409);
  await start(); assert.deepEqual(left(), [before[0] + 1, before[1]]);
});

test("nobody else can start, fill, finish or cancel an import", async (t) => {
  const { app, friend, start } = await setup(t), { jobId } = (await start()).body;
  assert.equal((await start(friend)).status, 404);
  for (const method of ["patch", "delete"]) assert.equal((await friend[method](I, { jobId, offset: 0, questions: parsed(1, 1), complete: true })).status, 404);
  assert.equal(app.value("SELECT status FROM quiz_import_jobs"), "processing");
});

test("R40: questions already checked in the bank are reused, keep the owner's corrections and never duplicate", async (t) => {
  const { app, owner, start } = await setup(t), first = (await start()).body, bank = () => app.value("SELECT COUNT(*) FROM question_bank_items WHERE import_job_id IS NOT NULL");
  await owner.patch(I, { jobId: first.jobId, offset: 0, questions: parsed(1, 3), complete: true });
  const edit = (id) => owner.get(`/api/quizzes?quizId=${id}&mode=edit`).then((reply) => reply.body.quiz.questions), [one] = await edit(first.quizId);
  await owner.patch("/api/library/quizzes", { action: "question", quizId: first.quizId, questionId: one.id, prompt: one.prompt, options: one.options, answers: [1], explanation: "Đã sửa", chapterTitle: "Chương B" });

  const second = (await start()).body, unanswered = parsed(2, 1, { options: [{ content: "A" }, { content: "B" }], reviewStatus: "needs_review", warnings: ["Chưa xác định được đáp án đúng."] });
  const send = () => owner.patch(I, { jobId: second.jobId, offset: 0, questions: [...parsed(1, 1, { importNotes: ["Trang 9 có thể đọc thiếu."] }), ...unanswered, ...parsed(3, 1, { options: [{ content: "A", isCorrect: true }, { content: "Khác", isCorrect: false }] }), ...parsed(4, 1)] });
  assert.equal((await send()).body.reusedCount, 2); assert.equal((await send()).body.reusedCount, 2, "sending the batch again gives the same result");
  await owner.patch(I, { jobId: second.jobId, offset: 4, questions: parsed(1, 1), complete: true });
  assert.equal(bank(), 6, "two new questions and one repeated inside the same PDF");
  const questions = await edit(second.quizId);
  assert.deepEqual(questions.map((question) => question.prompt), ["Câu 1", "Câu 2", "Câu 3", "Câu 4", "Câu 1"]);
  assert.deepEqual([questions[0].bankQuestionId === one.bankQuestionId, questions[0].answers, questions[0].explanation, questions[0].chapterTitle], [true, [1], "Đã sửa", "Chương B"]);
  assert.equal(questions[0].reviewStatus, "needs_review"); assert.match(questions[0].warnings.join(), /Trang 9.*đáp án B, còn tài liệu ghi A/);
  assert.deepEqual([questions[1].answers, questions[1].reviewStatus], [[0], "ready"], "the bank already knows the answer");
  assert.notEqual(questions[4].bankQuestionId, one.bankQuestionId, "one quiz never holds a bank question twice");

  const third = (await start()).body; await owner.patch(I, { jobId: third.jobId, offset: 0, questions: parsed(2, 2) });
  await owner.delete(I, { jobId: third.jobId }); assert.equal(bank(), 6, "cancelling keeps the reused questions");
});
