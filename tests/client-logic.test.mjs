import assert from "node:assert/strict";
import test from "node:test";
import { moduleLoader } from "./helpers/load-module.mjs";

const load = moduleLoader(null);
const exam = load("app/lib/exam-session.ts"), form = load("app/lib/question-form.ts"), nav = load("app/lib/navigation.ts"), format = load("app/lib/format.ts"), { pdfProblem } = load("app/lib/upload-pdf.ts");
const { isAttemptId } = load("lib/attempt-id.ts"), { RequestSequence } = load("app/lib/request-sequence.ts");
const quiz = (durationMinutes = 10) => ({ durationMinutes, questions: [{ id: 1, options: ["A", "B"], optionIds: [501, 502], isMultipleSelect: false }, { id: 2, options: ["A", "B", "C"], optionIds: [503, 504, 505], isMultipleSelect: true }] });
const draft = (extra = {}) => ({ answers: {}, flaggedQuestionIds: [], currentIndex: 0, secondsLeft: null, attemptId: null, updatedAt: "", ...extra });

test("R01: a quiz never starts with zero time by accident", () => {
  assert.equal(exam.startExam(quiz(), null).secondsLeft, 600);
  for (const secondsLeft of [null, undefined, NaN]) assert.equal(exam.startExam(quiz(), draft({ secondsLeft })).secondsLeft, 600, "a draft without a clock gets the full time");
  assert.equal(exam.startExam(quiz(), draft({ secondsLeft: 42 })).secondsLeft, 42);
  assert.equal(exam.startExam(quiz(1), draft({ secondsLeft: 500 })).secondsLeft, 60, "a shortened quiz limits the remaining time");
  assert.equal(exam.startExam(quiz(0), draft({ secondsLeft: 0 })).secondsLeft, null, "an unlimited quiz has no clock at all");
});

test("R03: continuing a draft keeps its attempt id, starting again gets a new valid one", () => {
  const id = "01234567-89ab-4cde-8f01-23456789abcd";
  assert.equal(exam.startExam(quiz(), draft({ attemptId: id })).attemptId, id);
  const [a, b] = [exam.startExam(quiz(), null).attemptId, exam.startExam(quiz(), null).attemptId];
  assert.ok(isAttemptId(a) && isAttemptId(b) && a !== b);
  const original = crypto.randomUUID;
  try { crypto.randomUUID = undefined; assert.ok(isAttemptId(exam.newAttemptId()), "plain http pages have no randomUUID"); } finally { crypto.randomUUID = original; }
});

test("R25: a draft is fitted to the quiz as it is now", () => {
  const start = exam.startExam(quiz(), draft({ answers: { 1: [502, 501], 2: [503, 505, 999, 503], 99: [501] }, flaggedQuestionIds: [2, 99], currentIndex: 50 }));
  assert.deepEqual([start.answers, start.flags, start.index], [{ 1: [502], 2: [503, 505] }, [2], 1]);
  assert.deepEqual(exam.startExam(quiz(), draft({ answers: { 1: [1], 2: [0, 2, 9] } })).answers, { 1: [502], 2: [503, 505] }, "drafts saved before R26 hold positions");
  assert.equal(exam.countAnswered({ 1: [0], 2: [] }), 1);
});

test("R27: the clock follows real time, not the number of ticks", () => {
  assert.equal(exam.secondsUntil(61_000, 1_000), 60); assert.equal(exam.secondsUntil(1_000, 500_000), 0);
  assert.equal(exam.formatClock(605), "10:05");
});

test("the question form drops unused options, keeps the marked answers and names the first problem", () => {
  const value = { ...form.EMPTY_FORM, prompt: " Câu ", options: ["", "Sai", "", "Đúng"], answers: [3] };
  assert.deepEqual(form.toPayload(value), { prompt: "Câu", explanation: "", chapterTitle: "", options: ["Sai", "Đúng"], answers: [1] });
  assert.equal(form.formProblem(value), "");
  assert.match(form.formProblem(form.EMPTY_FORM), /nội dung/);
  assert.match(form.formProblem({ ...value, options: ["A", "", "", ""], answers: [0] }), /ít nhất 2/);
  assert.match(form.formProblem({ ...value, answers: [] }), /đáp án đúng/);
  assert.match(form.formProblem({ ...value, answers: [0] }), /để trống/);
});

test("placeholders from an import open as empty fields, and an unchanged form is not dirty", () => {
  const question = { id: 1, prompt: "[Cần bổ sung nội dung câu 3]", explanation: "", chapterTitle: null, options: ["[Cần bổ sung đáp án A]"], answers: [] };
  assert.deepEqual(form.formFrom(question), { prompt: "", explanation: "", chapterTitle: "", options: ["", ""], answers: [] });
  assert.ok(form.sameForm(form.formFrom({ ...question, answers: [1, 0] }), form.formFrom({ ...question, answers: [0, 1] })));
  assert.ok(!form.sameForm(form.formFrom(question), { ...form.formFrom(question), prompt: "x" }));
});

test("the next question to review wraps around and skips the current one", () => {
  const list = ["needs_review", "ready", "needs_review"].map((reviewStatus, index) => ({ id: index + 1, reviewStatus }));
  assert.equal(form.nextToReview(list, 1).id, 3); assert.equal(form.nextToReview(list, 3).id, 1); assert.equal(form.nextToReview(list, null).id, 1);
  assert.equal(form.nextToReview([list[0]], 1), null);
});

test("addresses round-trip, old links still work and late answers are ignored", () => {
  for (const route of [{ view: "home" }, { view: "members" }, { view: "course", courseId: 3 }, { view: "course", courseId: 3, tab: "documents" }, { view: "course", courseId: 3, quizId: 5, mode: "play" }, { view: "course", courseId: 3, quizId: 5, mode: "edit", questionId: 42 }]) assert.deepEqual(nav.parseRoute(nav.routeHash(route)), route);
  assert.deepEqual(nav.parseRoute("#/learners"), { view: "members" });
  for (const bad of ["", "#/x", "#/courses/abc", "#/courses/3/quizzes/x/edit"]) assert.ok(nav.parseRoute(bad).view);
  const sequence = new RequestSequence(), old = sequence.next(), current = sequence.next();
  assert.deepEqual([sequence.isCurrent(old), sequence.isCurrent(current)], [false, true]);
  sequence.cancel(); assert.equal(sequence.isCurrent(current), false);
});

test("PDF problems are named before uploading", () => {
  assert.equal(pdfProblem({ name: "a.pdf", type: "", size: 5 }), "");
  assert.match(pdfProblem(null), /chọn/); assert.match(pdfProblem({ name: "a.docx", type: "", size: 5 }), /PDF/);
  assert.match(pdfProblem({ name: "a.pdf", type: "application/pdf", size: 0 }), /trống/); assert.match(pdfProblem({ name: "a.pdf", type: "application/pdf", size: 21 * 1048576 }), /21 MB.*20 MB/);
});

test("days are counted in Vietnam time", () => {
  const now = Date.parse("2026-12-25T18:00:00Z"); // 26/12, 01:00 in Vietnam
  assert.equal(format.formatAgo("2026-12-25T17:30:00Z", now), "Hôm nay"); assert.equal(format.formatAgo("2026-12-25T16:00:00Z", now), "Hôm qua");
  assert.equal(format.formatAgo("2026-12-20T16:00:00Z", now), "6 ngày trước");
});

test("R95: a lost connection is reported in Vietnamese, but a cancelled request stays a cancellation", async (t) => {
  const { api } = load("app/lib/api-client.ts");
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(api("/api/x"), { code: "NETWORK", message: "Chưa kết nối được. Hãy kiểm tra mạng rồi thử lại." });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(api("/api/x", { signal: controller.signal }), TypeError);
});
