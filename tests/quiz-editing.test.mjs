import assert from "node:assert/strict";
import test from "node:test";
import { courseWithQuiz, createApp, question } from "./helpers/app.mjs";

const Q = "/api/library/quizzes";
const edit = async (person, quizId) => (await person.get(`/api/quizzes?quizId=${quizId}&mode=edit`)).body.quiz;
async function setup(t, options) {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a");
  return { app, owner, friend, ...await courseWithQuiz(owner, options) };
}

test("adding a question stores it in the quiz and the bank with its answers, explanation and chapter", async (t) => {
  const { app, owner, courseId, quizId } = await setup(t, { questions: 0 });
  const added = await owner.post(Q, { action: "add", quizId, ...question(0, { options: ["A", "B", "C"], answers: [0, 2], chapterTitle: "  Hệ   xương " }) });
  assert.equal(added.status, 200);
  await owner.post(Q, { action: "add", quizId, ...question(1, { chapterTitle: "HỆ XƯƠNG" }) });
  const quiz = await edit(owner, quizId);
  assert.deepEqual(quiz.questions.map((item) => [item.chapterTitle, item.answers, item.reviewStatus]), [["Hệ xương", [0, 2], "ready"], ["Hệ xương", [0], "ready"]]);
  assert.equal(app.value("SELECT COUNT(*) FROM chapters"), 1, "the same chapter name is reused");
  const bank = (await owner.get(`/api/library/question-bank?courseId=${courseId}`)).body.questions;
  assert.deepEqual(bank.at(-1).options.map((option) => option.isCorrect), [true, false, true]);
  assert.deepEqual(bank.at(-1).editTarget, { quizId, questionId: added.body.questionId });
});

test("an incomplete question is refused with the exact reason and nothing is stored", async (t) => {
  const { app, owner, quizId } = await setup(t, { questions: 0 });
  for (const [bad, reason] of [[{ prompt: " " }, /nội dung/], [{ options: ["A"] }, /2 đến 8/], [{ options: ["A", " "] }, /Lựa chọn B/], [{ answers: [] }, /đáp án đúng/], [{ answers: [7] }, /đáp án đúng/], [{ options: Array(9).fill("x") }, /2 đến 8/], [{ prompt: "[Cần bổ sung nội dung câu 1]" }, /nội dung/]]) {
    const response = await owner.post(Q, { action: "add", quizId, ...question(0, bad) });
    assert.equal(response.status, 400); assert.match(response.body.error, reason);
  }
  assert.equal(app.value("SELECT COUNT(*) FROM question_bank_items"), 0);
});

test("a failed write while adding or saving a question leaves no half-saved rows", async (t) => {
  const { app, owner, quizId, questionIds } = await setup(t);
  const state = () => JSON.stringify(["course_questions", "course_answer_options", "question_bank_items", "question_bank_options"].map((table) => app.all(`SELECT * FROM ${table}`)));
  const before = state(); t.mock.method(console, "error", () => {});
  app.sqlite.exec("CREATE TRIGGER fail BEFORE INSERT ON course_answer_options BEGIN SELECT RAISE(ABORT, 'synthetic'); END; CREATE TRIGGER fail2 BEFORE UPDATE ON course_answer_options BEGIN SELECT RAISE(ABORT, 'synthetic'); END;");
  assert.equal((await owner.post(Q, { action: "add", quizId, ...question(5) })).status, 500);
  assert.equal((await owner.patch(Q, { action: "question", quizId, questionId: questionIds[0], ...question(8) })).status, 500);
  assert.equal(state(), before);
});

test("correcting an answer after friends took the quiz keeps the quiz visible and their scores, and marks the result", async (t) => {
  const { app, owner, friend, quizId, questionIds } = await setup(t, { sharing: "everyone" });
  const [first] = questionIds, answers = questionIds.map((questionId) => ({ questionId, optionIndices: [0] }));
  await friend.post("/api/quiz-attempts", { quizId, answers });
  const ids = app.all("SELECT id FROM course_answer_options WHERE question_id = ? ORDER BY position", first);
  app.run("UPDATE course_quiz_attempts SET submitted_at = '2026-01-01T00:00:00.000Z'");

  const spelling = await owner.patch(Q, { action: "question", quizId, questionId: first, ...question(0, { prompt: "Sửa chính tả" }) });
  assert.deepEqual([spelling.status, spelling.body.corrected], [200, false]);
  assert.equal((await friend.get("/api/progress")).body.history[0].isCorrected, false);

  const fixed = await owner.patch(Q, { action: "question", quizId, questionId: first, ...question(0, { answers: [1] }) });
  assert.deepEqual([fixed.status, fixed.body.corrected, fixed.body.questionId], [200, true, first]);
  assert.deepEqual(app.all("SELECT id FROM course_answer_options WHERE question_id = ? ORDER BY position", first), ids, "option rows are reused");
  assert.equal(app.value("SELECT status FROM course_quizzes WHERE id = ?", quizId), "published");
  const history = (await friend.get("/api/progress")).body.history[0];
  assert.deepEqual([history.score, history.total, history.isCorrected, history.canOpen], [2, 2, true, true]);
  // The bank copy has the correction too, so new practice quizzes use it.
  assert.deepEqual(app.all("SELECT o.is_correct AS c FROM question_bank_options o JOIN course_questions q ON q.bank_question_id = o.bank_question_id WHERE q.id = ? ORDER BY o.position", first).map((row) => row.c), [0, 1, 0]);
});

test("removing, reordering and adding options while editing keeps stored answers on the same text", async (t) => {
  const { app, owner, friend, quizId, questionIds: [id] } = await setup(t, { sharing: "everyone", questions: 1 });
  await friend.post("/api/quiz-attempts", { quizId, answers: [{ questionId: id, optionIndices: [1] }] });
  const saved = await owner.patch(Q, { action: "question", quizId, questionId: id, ...question(0, { options: ["Mới", "Sai", "Đúng", "Thêm"], answers: [2] }) });
  assert.deepEqual([saved.status, saved.body.corrected], [200, false], "the correct text did not change");
  assert.deepEqual((await edit(owner, quizId)).questions[0].options, ["Mới", "Sai", "Đúng", "Thêm"]);
  assert.equal(app.value("SELECT o.content FROM course_quiz_responses r JOIN course_answer_options o ON o.id = r.selected_option_id"), "Sai");
  assert.equal((await owner.patch(Q, { action: "question", quizId, questionId: id, ...question(0, { options: ["Đúng", "Khác hẳn"], answers: [0] }) })).status, 200);
  assert.equal(app.value("SELECT COUNT(*) FROM course_answer_options WHERE question_id = ?", id), 2);
  assert.equal(app.sqlite.prepare("PRAGMA foreign_key_check").all().length, 0);
});

test("questions can be moved, duplicated and the whole quiz copied", async (t) => {
  const { owner, quizId, questionIds: [a, b, c] } = await setup(t, { questions: 3 });
  const order = async () => (await edit(owner, quizId)).questions.map((item) => item.id);
  await owner.patch(Q, { action: "move", quizId, questionId: c, direction: -1 }); assert.deepEqual(await order(), [a, c, b]);
  await owner.patch(Q, { action: "move", quizId, questionId: a, direction: -1 }); assert.deepEqual(await order(), [a, c, b]);
  await owner.patch(Q, { action: "move", quizId, questionId: a, direction: 1 }); assert.deepEqual(await order(), [c, a, b]);
  const copy = (await owner.post(Q, { action: "duplicate-question", quizId, questionId: a })).body.questionId;
  const quiz = await edit(owner, quizId);
  assert.equal(quiz.questions.at(-1).id, copy); assert.deepEqual(quiz.questions.at(-1).options, quiz.questions[1].options);
  const second = (await owner.post(Q, { action: "duplicate-quiz", quizId })).body.quizId, copied = await edit(owner, second);
  assert.match(copied.title, /bản sao/); assert.equal(copied.status, "draft");
  assert.deepEqual(copied.questions.map((item) => [item.prompt, item.options, item.answers]), quiz.questions.map((item) => [item.prompt, item.options, item.answers]));
});

test("a 506-question quiz is copied and deleted in a few statements", async (t) => {
  const { app, owner, quizId } = await setup(t, { questions: 1 });
  app.sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 505) INSERT INTO course_questions (quiz_id, prompt, position) SELECT ${quizId}, 'Câu ' || i, i FROM n;
    INSERT INTO course_answer_options (question_id, content, is_correct, position) SELECT id, 'A', 1, 0 FROM course_questions WHERE bank_question_id IS NULL;`);
  app.resetMetrics();
  const copy = (await owner.post(Q, { action: "duplicate-quiz", quizId })).body.quizId;
  assert.ok(app.metrics.statements.length < 15, `${app.metrics.statements.length} statements`);
  const ids = app.all("SELECT id FROM course_questions WHERE quiz_id = ?", copy).map((row) => row.id);
  assert.equal(ids.length, 506); app.resetMetrics();
  assert.equal((await owner.delete(Q, { quizId: copy, questionIds: [...ids, ids[0]] })).body.deletedIds.length, 506);
  assert.ok(app.metrics.statements.length < 10);
  assert.equal(app.value("SELECT COUNT(*) FROM course_questions WHERE quiz_id = ?", quizId), 506);
});

test("deleting is all or nothing and is refused once a friend has taken the quiz, but not for the owner's own tries", async (t) => {
  const { app, owner, friend, quizId, questionIds } = await setup(t, { sharing: "everyone", questions: 4 });
  for (const body of [{ questionIds: [] }, { questionIds: ["1"] }, { questionIds: [0] }, { questionId: 1, questionIds: [1] }, {}]) assert.equal((await owner.delete(Q, { quizId, ...body })).status, 400);
  assert.equal((await owner.delete(Q, { quizId, questionIds: [questionIds[0], 9999] })).status, 404);
  assert.equal(app.value("SELECT COUNT(*) FROM course_questions"), 4);
  await owner.post("/api/quiz-attempts", { quizId, answers: [] });
  assert.deepEqual((await owner.delete(Q, { quizId, questionId: questionIds[0] })).body.deletedIds, [questionIds[0]]);
  assert.equal(app.value("SELECT status FROM course_quizzes"), "published", "deleting a question does not hide the quiz");
  assert.equal(app.value("SELECT COUNT(*) FROM question_bank_items"), 4, "the bank keeps its copy");
  await friend.post("/api/quiz-attempts", { quizId, answers: [] });
  assert.equal((await owner.delete(Q, { quizId, questionIds: [questionIds[1]] })).status, 409);
  assert.equal((await owner.delete("/api/library/content", { entity: "quiz", id: quizId })).status, 409);
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_attempts"), 2);
});

test("a friend submitting between the check and the delete still prevents it", async (t) => {
  const { app, owner, quizId, questionIds } = await setup(t, { sharing: "everyone" });
  const batch = app.db.batch.bind(app.db);
  app.db.batch = (statements) => { app.run("INSERT INTO course_quiz_attempts (id, user_id, quiz_id, score, total, submitted_at) VALUES ('late', 'ban-a', ?, 0, 2, '')", quizId); app.db.batch = batch; return batch(statements); };
  assert.equal((await owner.delete(Q, { quizId, questionIds })).status, 409);
  assert.equal(app.value("SELECT COUNT(*) FROM course_questions"), 2);
});

test("an unfinished question does not block the quiz: it is left out while studying and named when approved", async (t) => {
  const { app, owner, friend, quizId, questionIds: [a, b, c] } = await setup(t, { sharing: "everyone", questions: 3 });
  app.run("UPDATE course_questions SET review_status = 'needs_review' WHERE id IN (?, ?)", b, c);
  app.run("DELETE FROM course_answer_options WHERE question_id = ? AND is_correct = 1", c);
  const published = await owner.patch(Q, { action: "publish", quizId });
  assert.deepEqual([published.status, published.body.readyCount, published.body.skippedCount], [200, 1, 2]);
  const seen = (await friend.get(`/api/quizzes?quizId=${quizId}&mode=study`)).body.quiz;
  assert.deepEqual([seen.questions.map((item) => item.id), seen.skippedCount], [[a], 2]);
  const { id, courseId, importWarningCount } = (await owner.get("/api/bootstrap")).body.courses[0].quizzes[0];
  assert.deepEqual([(await owner.get(`/api/course-counts?courseId=${courseId}`)).body.quizzes[id], importWarningCount], [{ questionCount: 3, readyCount: 1 }, 2]);

  const approved = (await owner.patch(Q, { action: "approve-many", quizId, questionIds: [b, c] })).body;
  assert.deepEqual([approved.approvedIds, approved.rejected.map((item) => item.id)], [[b], [c]]);
  assert.match(approved.rejected[0].reason, /đáp án đúng/);
  assert.equal((await owner.patch(Q, { action: "approve", quizId, questionId: c })).status, 400);
  assert.equal((await owner.patch(Q, { action: "approve-many", quizId, questionIds: [a, 9999] })).status, 404);
  assert.equal((await friend.get(`/api/quizzes?quizId=${quizId}`)).body.quiz.questionCount, 2);
});

test("a quiz without a usable question cannot be shown and says so to both sides", async (t) => {
  const { app, owner, quizId } = await setup(t, { questions: 0 });
  assert.match((await owner.patch(Q, { action: "publish", quizId })).body.error, /chưa có câu hỏi/);
  app.run("INSERT INTO course_questions (quiz_id, prompt, position) VALUES (?, 'Trống', 0)", quizId);
  assert.equal((await owner.patch(Q, { action: "publish", quizId })).status, 409);
  const opened = await owner.get(`/api/quizzes?quizId=${quizId}`);
  assert.equal(opened.status, 409); assert.match(opened.body.error, /soạn quiz/);
});

test("quiz title and time limit are saved together and bounded", async (t) => {
  const { app, owner, quizId } = await setup(t, { questions: 1 });
  await owner.patch(Q, { action: "meta", quizId, title: " Mới ", durationMinutes: 9999 });
  assert.deepEqual(app.one("SELECT title, duration_minutes AS minutes FROM course_quizzes"), { title: "Mới", minutes: 600 });
  assert.equal((await owner.patch(Q, { action: "meta", quizId, title: " " })).status, 400);
  assert.equal((await owner.patch(Q, { action: "xóa hết", quizId })).status, 400);
});

test("R42: an edit can stay in one quiz, leaving the bank and the other quizzes alone", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), { courseId, quizId, questionIds: [id] } = await courseWithQuiz(owner, { questions: 1 });
  const { body: { quizId: copy } } = await owner.post("/api/library/quizzes", { action: "duplicate-quiz", quizId });
  const open = async (quiz) => (await owner.get(`/api/quizzes?quizId=${quiz}&mode=edit`)).body.quiz.questions[0], before = await open(quizId);
  assert.equal(before.otherQuizCount, 1);
  const save = (extra) => owner.patch("/api/library/quizzes", { action: "question", quizId, questionId: id, ...question(0, { answers: [1], ...extra }) });
  assert.equal((await save({ prompt: "Chỉ ở đây", onlyThisQuiz: true })).status, 200);
  const here = await open(quizId), there = await open(copy);
  assert.deepEqual([here.prompt, here.answers, here.otherQuizCount], ["Chỉ ở đây", [1], 0]); assert.notEqual(here.bankQuestionId, before.bankQuestionId);
  assert.deepEqual([there.prompt, there.answers, there.reviewStatus, there.bankQuestionId], ["Câu 1", [0], "ready", before.bankQuestionId]);
  assert.equal(app.value("SELECT prompt FROM question_bank_items WHERE id = ?", before.bankQuestionId), "Câu 1");
  assert.equal(app.value("SELECT COUNT(*) FROM question_bank_items WHERE course_id = ?", courseId), 2);
  assert.equal((await owner.patch("/api/library/quizzes", { action: "question", quizId: copy, questionId: there.id, ...question(0, { answers: [2] }) })).status, 200);
  assert.equal((await open(quizId)).reviewStatus, "ready", "the separated question is no longer compared");
});

test("R12: the owner adds, renames, orders and deletes chapters without losing a question", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a"), C = "/api/library/content";
  const { courseId, quizId } = await courseWithQuiz(owner, { sharing: "everyone" });
  const chapters = async () => (await owner.get("/api/bootstrap")).body.courses[0].chapters, titles = async () => (await chapters()).map((chapter) => chapter.title);
  const first = (await chapters())[0].id, second = (await owner.post(C, { entity: "chapter", courseId, title: "  Chương   2 " })).body.chapterId;
  assert.deepEqual(await titles(), ["Chương 1", "Chương 2"]);
  assert.equal((await owner.post(C, { entity: "chapter", courseId, title: "chương 2" })).status, 409); assert.equal((await owner.post(C, { entity: "chapter", courseId, title: " " })).status, 400);
  app.run("UPDATE chapters SET position = 0");
  await owner.patch(C, { entity: "chapter", id: second, direction: -1 }); assert.deepEqual(await titles(), ["Chương 2", "Chương 1"], "also when positions were equal");
  await owner.patch(C, { entity: "chapter", id: second, direction: -1 }); assert.deepEqual(await titles(), ["Chương 2", "Chương 1"]);
  assert.equal((await owner.patch(C, { entity: "chapter", id: first, title: "Chương 2" })).status, 409);
  assert.equal((await owner.patch(C, { entity: "chapter", id: first, title: "Hệ xương" })).status, 200);
  for (const [method, body] of [["post", { courseId, title: "x" }], ["patch", { id: first, title: "x" }], ["patch", { id: first, direction: 1 }], ["delete", { id: first }]]) assert.equal((await friend[method](C, { entity: "chapter", ...body })).status, 404, method);
  assert.deepEqual((await owner.get(`/api/course-counts?courseId=${courseId}`)).body.chapters, { [first]: 2 });
  assert.equal((await owner.delete(C, { entity: "chapter", id: first, moveTo: first })).status, 400);
  assert.equal((await owner.delete(C, { entity: "chapter", id: first, moveTo: second })).status, 200);
  const asked = async () => (await owner.get(`/api/quizzes?quizId=${quizId}&mode=edit`)).body.quiz.questions.map((item) => item.chapterTitle);
  assert.deepEqual([await titles(), await asked()], [["Chương 2"], ["Chương 2", "Chương 2"]]);
  await owner.delete(C, { entity: "chapter", id: second });
  assert.deepEqual([await titles(), await asked()], [[], [null, null]]); assert.equal(app.value("SELECT COUNT(*) FROM question_bank_items"), 2);
});
