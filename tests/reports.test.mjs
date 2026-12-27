import assert from "node:assert/strict";
import test from "node:test";
import { courseWithQuiz, createApp, question } from "./helpers/app.mjs";

const R = "/api/question-reports", L = "/api/library/question-reports", Q = "/api/library/quizzes";
async function setup(t) {
  const app = createApp(t), owner = await app.person("lan-anh"), a = await app.person("ban-a"), b = await app.person("ban-b"), made = await courseWithQuiz(owner, { sharing: "everyone" });
  const send = (person, extra = {}) => person.post(R, { quizId: made.quizId, questionId: made.questionIds[0], reason: "wrong_answer", details: "Đáp án B mới đúng", ...extra });
  const open = async (person = owner) => (await person.get(L)).body.reports;
  return { app, owner, a, b, send, open, ...made };
}

test("a report reaches only the course owner, once per person, without showing the answer key back", async (t) => {
  const { app, owner, a, b, send, open, questionIds, quizId } = await setup(t), admin = await app.person("chuweb", { role: "admin" });
  const first = await send(a);
  assert.equal(first.body.alreadyReported, false); assert.ok(!JSON.stringify(first.body).includes("Đúng"));
  assert.equal((await send(a)).body.alreadyReported, true); await send(b);
  const reports = await open();
  assert.deepEqual([reports.length, reports[0].editQuizId, reports[0].editQuestionId, reports[0].snapshot.options.length], [2, quizId, questionIds[0], 3]);
  assert.deepEqual([await open(a), await open(admin)], [[], []]);
  assert.equal((await owner.get("/api/bootstrap")).body.questionReportCount, 2);
  assert.equal((await admin.get("/api/bootstrap")).body.questionReportCount, 0);
  assert.equal((await admin.patch(L, { id: reports[0].id, expectedRevision: 1, outcome: "correct" })).status, 409);
});

test("invalid reports and reports on questions that cannot be opened are refused", async (t) => {
  const { app, owner, a, send, courseId } = await setup(t);
  for (const bad of [{ reason: "x" }, { details: 1 }, { reason: "other", details: "a" }, { questionId: "1" }]) assert.equal((await send(a, bad)).status, 400);
  assert.equal((await send(a, { questionId: 999 })).status, 404); assert.equal((await send(owner)).status, 409, "the owner edits instead");
  await owner.put("/api/library/sharing", { courseId, sharing: "private" });
  assert.equal((await send(a)).status, 404); assert.equal(app.value("SELECT COUNT(*) FROM course_question_reports"), 0);
});

test("fixing the question closes its reports and tells the person who reported it", async (t) => {
  const { owner, a, b, send, open, quizId, questionIds } = await setup(t); await send(a); await send(b);
  const flagged = (await owner.get(`/api/quizzes?quizId=${quizId}&mode=edit`)).body.quiz.questions[0];
  assert.deepEqual([flagged.reviewStatus, flagged.openReportCount], ["needs_review", 2]);
  assert.equal((await a.get(`/api/quizzes?quizId=${quizId}`)).body.quiz.questions.length, 2, "one report does not remove a question from the quiz");
  await owner.patch(Q, { action: "question", quizId, questionId: questionIds[0], ...question(0, { answers: [1] }) });
  assert.deepEqual(await open(), []);
  assert.equal((await owner.get("/api/bootstrap")).body.questionReportCount, 0);
  const mine = (await a.get(`/api/quizzes?quizId=${quizId}&mode=study`)).body.quiz.questions[0].myReport;
  assert.equal(mine.status, "resolved"); assert.ok(mine.resolutionNote);
  assert.equal((await send(a)).body.alreadyReported, false, "it can be reported again after the fix");
});

test("a report from a private practice copy points the owner to the original question", async (t) => {
  const { a, open, courseId, quizId, owner, questionIds } = await setup(t);
  const practice = (await a.post("/api/learner/practice-quizzes", { courseId })).body.quizId;
  const copy = (await a.get(`/api/quizzes?quizId=${practice}`)).body.quiz.questions.find((item) => item.prompt === "Câu 1");
  await a.post(R, { quizId: practice, questionId: copy.id, reason: "unclear", details: "" });
  const [report] = await open();
  assert.deepEqual([report.editQuizId, report.editQuestionId], [quizId, questionIds[0]]);
  assert.equal((await a.post("/api/learner/practice-quizzes", { courseId, questionCount: 50 })).body.questionCount, 1, "a reported question is not practised until checked");
  await owner.patch(Q, { action: "approve", quizId, questionId: questionIds[0] });
  assert.deepEqual(await open(), []);
  assert.equal((await a.post("/api/learner/practice-quizzes", { courseId, questionCount: 50 })).body.questionCount, 2);
});

test("closing a report needs the revision that was read, so a newer report is never lost", async (t) => {
  const { app, owner, a, send, open } = await setup(t); await send(a);
  const [report] = await open();
  assert.equal((await owner.patch(L, { id: report.id, expectedRevision: report.revision + 1 })).status, 409);
  assert.equal((await owner.patch(L, { id: report.id, expectedRevision: report.revision, outcome: "correct" })).status, 200);
  assert.match(app.value("SELECT resolution_note FROM course_question_reports"), /đáp án đúng/);
  await send(a, { details: "Vẫn sai" });
  assert.equal((await owner.patch(L, { id: report.id, expectedRevision: report.revision })).status, 409);
  assert.equal((await open()).length, 1);
});

test("a report arriving while the owner saves stays open", async (t) => {
  const { app, owner, a, b, send, open, quizId, questionIds } = await setup(t); await send(a);
  const batch = app.db.batch.bind(app.db);
  app.db.batch = async (statements) => { app.db.batch = batch; await send(b); return batch(statements); };
  assert.equal((await owner.patch(Q, { action: "question", quizId, questionId: questionIds[0], ...question(0, { answers: [1] }) })).status, 200);
  assert.deepEqual((await open()).map((report) => report.learnerUsername), ["ban-b"]);
});

test("a failed save keeps both the old question and its open report", async (t) => {
  const { app, owner, a, send, open, quizId, questionIds } = await setup(t); await send(a); t.mock.method(console, "error", () => {});
  app.sqlite.exec("CREATE TRIGGER fail BEFORE UPDATE ON course_question_reports BEGIN SELECT RAISE(ABORT, 'synthetic'); END;");
  assert.equal((await owner.patch(Q, { action: "question", quizId, questionId: questionIds[0], ...question(7) })).status, 500);
  assert.equal(app.value("SELECT prompt FROM course_questions WHERE id = ?", questionIds[0]), "Câu 1"); assert.equal((await open()).length, 1);
});

test("the report list is paged", async (t) => {
  const { app, owner, questionIds } = await setup(t);
  for (let index = 0; index < 45; index++) { app.run("INSERT INTO users (id, email, username, display_name, role, created_at, updated_at) VALUES (?, ?, ?, 'x', 'learner', '', '')", `u${index}`, `u${index}`, `u${index}`);
    app.run("INSERT INTO course_question_reports (id, question_id, user_id, reason, snapshot_json, created_at, updated_at) VALUES (?, ?, ?, 'unclear', '{}', '', ?)", `r${index}`, questionIds[0], `u${index}`, `2026-01-${index % 3 + 1}`); }
  const seen = new Set(); let cursor = null, pages = 0;
  do { const page = (await owner.get(`${L}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`)).body; page.reports.forEach((report) => seen.add(report.id)); cursor = page.nextCursor; pages++; } while (cursor);
  assert.deepEqual([seen.size, pages], [45, 3]);
  for (const bad of ["status=x", "quizId=0", "cursor=abc"]) assert.equal((await owner.get(`${L}?${bad}`)).status, 400);
});

test("looking for an open report on a question uses an index", (t) => {
  const app = createApp(t);
  for (const column of ["question_id", "bank_question_id"]) {
    const plan = app.all(`EXPLAIN QUERY PLAN SELECT 1 FROM course_question_reports r WHERE r.${column} = 1 AND r.status = 'open'`).map((row) => row.detail).join();
    assert.match(plan, /SEARCH .*INDEX/, `${column}: ${plan}`);
  }
});

/** The same bank question in a second, newer quiz. */
async function withCopy(t) {
  const made = await setup(t), { app, owner, courseId, questionIds } = made;
  const second = (await owner.post("/api/library/content", { entity: "quiz", courseId, title: "Chương 2" })).body.quizId;
  await owner.post(Q, { action: "add-from-bank", quizId: second, bankQuestionIds: [app.value("SELECT bank_question_id FROM course_questions WHERE id = ?", questionIds[0])] });
  await owner.patch(Q, { action: "publish", quizId: second });
  return { ...made, second, copyId: app.value("SELECT id FROM course_questions WHERE quiz_id = ?", second), status: (id) => app.value("SELECT review_status FROM course_questions WHERE id = ?", id) };
}

test("R42: a report opens the quiz it was made in, not another quiz with the same question", async (t) => {
  const { a, send, open, quizId, questionIds } = await withCopy(t); await send(a);
  const [report] = await open();
  assert.deepEqual([report.editQuizId, report.editQuestionId], [quizId, questionIds[0]]);
});

test("R42: correcting an answer sends every copy with another answer back for review, practice copies too", async (t) => {
  const { app, owner, a, quizId, courseId, questionIds, second, copyId, status } = await withCopy(t);
  const practice = (await a.post("/api/learner/practice-quizzes", { courseId, questionCount: 50 })).body.quizId;
  const practiceCopy = app.value("SELECT id FROM course_questions WHERE quiz_id = ? AND prompt = 'Câu 1'", practice);
  const save = (extra) => owner.patch(Q, { action: "question", quizId, questionId: questionIds[0], ...question(0, extra) });
  await save({ explanation: "Rõ hơn", options: ["Sai", "Đúng", "Khác"], answers: [1] });
  assert.deepEqual([copyId, practiceCopy].map(status), ["ready", "ready"], "same answer in another order is not a disagreement");
  await save({ answers: [1] });
  assert.deepEqual([questionIds[0], copyId, practiceCopy].map(status), ["ready", "needs_review", "needs_review"]);
  assert.equal((await a.get(`/api/quizzes?quizId=${second}`)).status, 409, "friends do not see the old answer until it is checked");
  assert.match((await owner.get(`/api/quizzes?quizId=${second}&mode=edit`)).body.quiz.questions[0].warnings.join(), /quiz khác/);
  await owner.patch(Q, { action: "question", quizId: second, questionId: copyId, ...question(0, { answers: [1] }) });
  assert.deepEqual([questionIds[0], copyId].map(status), ["ready", "ready"]);
});

test("R42: approving another copy does not close a report while the reported question keeps a different answer", async (t) => {
  const { app, owner, a, send, open, questionIds, second, copyId, status } = await withCopy(t);
  app.run("UPDATE course_answer_options SET is_correct = (content = 'Sai') WHERE question_id = ?", questionIds[0]);
  await send(a); await owner.patch(Q, { action: "approve", quizId: second, questionId: copyId });
  assert.deepEqual([(await open()).length, status(questionIds[0]), status(copyId)], [0, "needs_review", "ready"]);
});
