import assert from "node:assert/strict";
import test from "node:test";
import { courseWithQuiz, createApp, question } from "./helpers/app.mjs";

const pick = (questionIds, index) => questionIds.map((questionId) => ({ questionId, optionIndices: [index] }));
async function setup(t, options = { sharing: "everyone" }) {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a");
  return { app, owner, friend, ...await courseWithQuiz(owner, options) };
}

test("YC-01: the owner takes and studies their own quiz and gets their own progress", async (t) => {
  const { owner, quizId, questionIds } = await setup(t, {});
  const result = await owner.post("/api/quiz-attempts", { quizId, answers: pick(questionIds, 0) });
  assert.deepEqual([result.status, result.body.score, result.body.total], [200, 2, 2]);
  const { summary, history } = (await owner.get("/api/progress")).body;
  assert.deepEqual([summary.attemptCount, summary.accuracy, history.length], [1, 100, 1]);
});

test("R03/R25: submitting the same attempt twice, even at once, counts once and returns the same result", async (t) => {
  const { app, friend, quizId, questionIds } = await setup(t), attemptId = crypto.randomUUID();
  const body = { quizId, attemptId, answers: pick(questionIds, 1), questionIds };
  const [first, second] = await Promise.all([friend.post("/api/quiz-attempts", body), friend.post("/api/quiz-attempts", body)]);
  const third = await friend.post("/api/quiz-attempts", body);
  assert.deepEqual([first.status, second.status, third.status], [200, 200, 200]);
  assert.deepEqual([first.body.id, second.body.id, third.body.id], [attemptId, attemptId, attemptId]);
  assert.deepEqual(third.body.responses, first.body.responses);
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_attempts"), 1);
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_responses"), 2);
});

test("an attempt id belonging to someone else reveals nothing", async (t) => {
  const { app, friend, owner, quizId, questionIds } = await setup(t), attemptId = crypto.randomUUID();
  await owner.post("/api/quiz-attempts", { quizId, attemptId, answers: pick(questionIds, 0) });
  const stolen = await friend.post("/api/quiz-attempts", { quizId, attemptId, answers: [] });
  assert.equal(stolen.status, 409); assert.ok(!("responses" in stolen.body));
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_attempts"), 1);
});

test("grading: the result carries correct answers and explanations; multiple answers need the exact set", async (t) => {
  const { app, owner, friend, quizId } = await setup(t);
  const { questionId } = (await owner.post("/api/library/quizzes", { action: "add", quizId, ...question(5, { answers: [0, 2] }) })).body;
  const score = async (optionIndices) => (await friend.post("/api/quiz-attempts", { quizId, questionIds: [questionId], answers: [{ questionId, optionIndices }] })).body;
  assert.equal((await score([2, 0, 0])).score, 1); assert.equal((await score([0])).score, 0); assert.equal((await score([0, 1, 2])).score, 0);
  const result = await score([1]);
  assert.deepEqual([result.total, result.responses[0].correctIndices, result.responses[0].explanation], [1, [0, 2], "Vì 6"]);
  assert.equal((await friend.post("/api/quiz-attempts", { quizId, answers: [{ questionId, optionIndices: [9] }] })).status, 409);
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_attempts"), 4);
});

test("a question added while someone is answering is not counted as unanswered", async (t) => {
  const { owner, friend, quizId, questionIds } = await setup(t);
  await owner.post("/api/library/quizzes", { action: "add", quizId, ...question(9) });
  const result = await friend.post("/api/quiz-attempts", { quizId, questionIds, answers: pick(questionIds, 0) });
  assert.deepEqual([result.body.score, result.body.total], [2, 2]);
});

test("R24: a draft comes back with its attempt id, is private, and a late save cannot revive a submitted quiz", async (t) => {
  const { app, owner, friend, quizId, questionIds } = await setup(t), attemptId = crypto.randomUUID();
  const draft = { quizId, attemptId, answers: { [questionIds[0]]: [1], x: [1], [questionIds[1]]: ["bad"] }, flaggedQuestionIds: [questionIds[1], "z"], currentIndex: 1, secondsLeft: 90 };
  assert.equal((await friend.put("/api/quiz-drafts", draft)).body.success, true);
  const saved = (await friend.get(`/api/quiz-drafts?quizId=${quizId}`)).body.draft;
  assert.deepEqual({ ...saved, updatedAt: 0 }, { answers: { [questionIds[0]]: [1] }, flaggedQuestionIds: [questionIds[1]], currentIndex: 1, secondsLeft: 90, attemptId, updatedAt: 0 });
  assert.equal((await owner.get(`/api/quiz-drafts?quizId=${quizId}`)).body.draft, null);
  const { unfinished } = (await friend.get("/api/progress")).body;
  assert.deepEqual([unfinished.length, unfinished[0].mode, unfinished[0].answeredCount], [1, "exam", 1]);

  await friend.post("/api/quiz-attempts", { quizId, attemptId, answers: [] });
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_drafts"), 0);
  assert.equal((await friend.put("/api/quiz-drafts", draft)).body.skipped, true);
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_drafts"), 0);
});

test("a failed submission keeps the draft and records no partial attempt", async (t) => {
  const { app, friend, quizId, questionIds } = await setup(t); t.mock.method(console, "error", () => {});
  await friend.put("/api/quiz-drafts", { quizId, answers: { [questionIds[0]]: [0] } });
  app.sqlite.exec("CREATE TRIGGER fail BEFORE INSERT ON course_quiz_responses BEGIN SELECT RAISE(ABORT, 'synthetic'); END;");
  assert.equal((await friend.post("/api/quiz-attempts", { quizId, answers: [] })).status, 500);
  assert.deepEqual([app.value("SELECT COUNT(*) FROM course_quiz_attempts"), app.value("SELECT COUNT(*) FROM course_quiz_drafts")], [0, 1]);
});

test("the number of wrong questions shown equals the number offered, and answering correctly clears them", async (t) => {
  const { app, friend, courseId, quizId, questionIds } = await setup(t, { sharing: "everyone", questions: 4 });
  await friend.post("/api/quiz-attempts", { quizId, answers: pick(questionIds, 1) });
  app.run("UPDATE course_quiz_attempts SET submitted_at = '2026-01-01T00:00:00.000Z'");
  const count = async () => (await friend.get("/api/progress")).body.wrongByCourse;
  assert.deepEqual(await count(), [{ courseId, count: 4 }]);
  const retry = (await friend.post("/api/learner/wrong-questions", { courseId, questionCount: 40 })).body;
  assert.equal(retry.questionCount, 4);
  const quiz = (await friend.get(`/api/quizzes?quizId=${retry.quizId}&mode=study`)).body.quiz;
  const answers = quiz.questions.map((item, index) => ({ questionId: item.id, optionIndices: index < 3 ? item.answers : [(item.answers[0] + 1) % 3] }));
  assert.equal((await friend.post("/api/quiz-attempts", { quizId: retry.quizId, answers })).body.score, 3);
  assert.deepEqual(await count(), [{ courseId, count: 1 }]);
  assert.equal((await friend.get("/api/bootstrap")).body.courses[0].quizzes.filter((item) => item.kind === "practice").length, 1);
});

test("wrong questions disappear with the course when it is no longer shared", async (t) => {
  const { owner, friend, courseId, quizId } = await setup(t);
  await friend.post("/api/quiz-attempts", { quizId, answers: [] });
  await owner.put("/api/library/sharing", { courseId, sharing: "private" });
  const progress = (await friend.get("/api/progress")).body;
  assert.deepEqual([progress.wrongByCourse, progress.history.length, progress.history[0].canOpen], [[], 1, false]);
  assert.equal((await friend.post("/api/learner/wrong-questions", { courseId })).status, 404);
});

test("practice quizzes are private, use only visible ready questions and respect chapters", async (t) => {
  const { app, owner, friend, courseId } = await setup(t, { sharing: "everyone", questions: 3 });
  const hidden = (await owner.post("/api/library/content", { entity: "quiz", courseId, title: "Chưa cho xem" })).body.quizId;
  await owner.post("/api/library/quizzes", { action: "add", quizId: hidden, ...question(20, { chapterTitle: "Bí mật" }) });
  const make = (person, body = {}) => person.post("/api/learner/practice-quizzes", { courseId, questionCount: 50, ...body });
  assert.equal((await make(owner)).body.questionCount, 4);
  const mine = (await make(friend)).body; assert.equal(mine.questionCount, 3, "questions of a hidden quiz stay hidden");
  const [open, secret] = ["Chương 1", "Bí mật"].map((title) => app.value("SELECT id FROM chapters WHERE title = ?", title));
  assert.equal((await make(friend, { chapterIds: [open] })).body.questionCount, 3);
  assert.equal((await make(friend, { chapterIds: [secret] })).status, 422);
  assert.equal((await make(friend, { chapterIds: [999] })).status, 400);
  assert.equal((await owner.get(`/api/quizzes?quizId=${mine.quizId}`)).status, 404, "not even the course owner opens it");
  assert.equal((await owner.delete("/api/learner/practice-quizzes", { quizId: mine.quizId })).status, 404);
  assert.equal((await friend.delete("/api/learner/practice-quizzes", { quizId: mine.quizId })).status, 200);
  assert.deepEqual((await friend.get(`/api/learner/practice-quizzes?courseId=${courseId}`)).body, { chapters: [{ chapterId: open, questionCount: 3 }] }, "the count shown equals what is offered");
});

test("options that refer to other options keep their order in practice quizzes", async (t) => {
  const { app, owner, courseId, quizId } = await setup(t, { questions: 0 });
  await owner.post("/api/library/quizzes", { action: "add", quizId, ...question(0, { options: ["Một", "Hai", "Cả A và B", "Tất cả đều sai"], answers: [2] }) });
  for (let round = 0; round < 8; round++) {
    const practice = (await owner.post("/api/learner/practice-quizzes", { courseId })).body.quizId;
    assert.deepEqual(app.all("SELECT o.content FROM course_answer_options o JOIN course_questions q ON q.id = o.question_id WHERE q.quiz_id = ? ORDER BY o.position", practice).map((row) => row.content), ["Một", "Hai", "Cả A và B", "Tất cả đều sai"]);
  }
});

test("a failed practice quiz leaves no empty quiz behind", async (t) => {
  const { app, owner, courseId } = await setup(t, {}); t.mock.method(console, "error", () => {});
  app.sqlite.exec("CREATE TRIGGER fail BEFORE INSERT ON course_answer_options BEGIN SELECT RAISE(ABORT, 'synthetic'); END;");
  assert.equal((await owner.post("/api/learner/practice-quizzes", { courseId })).status, 500);
  assert.equal(app.value("SELECT COUNT(*) FROM course_quizzes"), 1);
});

test("self-study progress is private, refuses a stale tab and never touches results", async (t) => {
  const { app, owner, friend, quizId, questionIds } = await setup(t), study = app.load("app/lib/quiz-study.ts"), saved = app.load("app/lib/study-progress.ts");
  const quiz = (await friend.get(`/api/quizzes?quizId=${quizId}&mode=study`)).body.quiz;
  const state = study.reduceStudy(study.createStudyState(quiz.questions), { type: "choose", questionId: questionIds[0], optionIndex: 0 }, quiz.questions);
  const snapshot = saved.studySnapshot(state, saved.studyVersions(quiz.questions));
  const put = (person, baseRevision) => person.put("/api/study-progress", { quizId, baseRevision, snapshot });
  assert.equal((await put(friend, 0)).body.revision, 1); assert.equal((await put(friend, 0)).status, 409); assert.equal((await put(friend, 1)).body.revision, 2);
  assert.equal((await owner.get(`/api/study-progress?quizId=${quizId}`)).body.progress, null);
  assert.equal((await friend.put("/api/study-progress", { quizId, baseRevision: 2, snapshot: { v: 1 } })).status, 400);
  assert.deepEqual([app.value("SELECT COUNT(*) FROM course_quiz_attempts"), app.value("SELECT COUNT(*) FROM course_quiz_drafts")], [0, 0]);
  const { unfinished } = (await friend.get("/api/progress")).body;
  assert.deepEqual([unfinished.length, unfinished[0].mode, unfinished[0].answeredCount], [1, "study", 1]);
});

test("a 506-question quiz opens with a few statements", async (t) => {
  const { app, friend, quizId } = await setup(t);
  app.sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 504) INSERT INTO course_questions (quiz_id, prompt, position) SELECT ${quizId}, 'Câu ' || i, i + 5 FROM n;
    INSERT INTO course_answer_options (question_id, content, is_correct, position) SELECT q.id, v.c, v.k, v.p FROM course_questions q, (SELECT 'A' c, 1 k, 0 p UNION ALL SELECT 'B', 0, 1) v WHERE q.bank_question_id IS NULL;`);
  app.resetMetrics();
  assert.equal((await friend.get(`/api/quizzes?quizId=${quizId}&mode=study`)).body.quiz.questions.length, 506);
  assert.ok(app.metrics.statements.length <= 3, `${app.metrics.statements.length} statements`);
});

test("R26: reordering or removing options while someone answers never changes which option they chose", async (t) => {
  const { owner, friend, quizId, questionIds: [id] } = await setup(t, { sharing: "everyone", questions: 1 }), Q = "/api/library/quizzes";
  const open = async () => (await friend.get(`/api/quizzes?quizId=${quizId}`)).body.quiz.questions[0];
  const seen = await open(), chosen = seen.optionIds[seen.options.indexOf("Đúng")];
  await friend.put("/api/quiz-drafts", { quizId, answers: { [id]: [chosen] } });
  await owner.patch(Q, { action: "question", quizId, questionId: id, ...question(0, { options: ["Sai", "Khác", "Đúng"], answers: [2] }) });

  const draft = (await friend.get(`/api/quiz-drafts?quizId=${quizId}`)).body.draft, now = await open();
  assert.equal(now.options[now.optionIds.indexOf(draft.answers[id][0])], "Đúng", "a resumed draft still marks the same text");
  const submit = () => friend.post("/api/quiz-attempts", { quizId, answers: [{ questionId: id, optionIds: [chosen] }] });
  const { score, responses } = (await submit()).body;
  assert.deepEqual([score, responses[0].correctOptionIds], [1, [chosen]]);

  await owner.patch(Q, { action: "question", quizId, questionId: id, ...question(0, { options: ["Sai", "Khác"], answers: [1] }) });
  assert.equal((await submit()).status, 409, "an option that is gone is reported, not graded as another one");
});

test("a quiz of 1,500 questions can be saved, submitted and graded", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), { quizId } = await courseWithQuiz(owner, { questions: 1 });
  app.run(`INSERT INTO course_questions (id, quiz_id, prompt, explanation, position) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1499) SELECT 1000000 + i, ?, 'Câu dài ' || i, '', i FROM n`, quizId);
  app.run("INSERT INTO course_answer_options (id, question_id, content, is_correct, position) SELECT cq.id * 10 + j.value, cq.id, 'L' || j.value, j.value = 0, j.value FROM course_questions cq, json_each('[0,1,2,3]') j WHERE cq.id > 1000000");
  const { questions } = (await owner.get(`/api/quizzes?quizId=${quizId}`)).body.quiz, attemptId = crypto.randomUUID();
  assert.equal(questions.length, 1500);
  const answers = Object.fromEntries(questions.map((question) => [question.id, [question.optionIds[0]]]));
  assert.equal((await owner.put("/api/quiz-drafts", { quizId, attemptId, answers, flaggedQuestionIds: questions.map((question) => question.id), currentIndex: 1499, secondsLeft: 60 })).status, 200);
  const sent = await owner.post("/api/quiz-attempts", { quizId, attemptId, questionIds: questions.map((question) => question.id), answers: questions.map((question) => ({ questionId: question.id, optionIds: [question.optionIds[0]] })) });
  assert.deepEqual([sent.status, sent.body.score, sent.body.total], [200, 1500, 1500]);
});

test("the light progress answer equals the full one, without history and chapters", async (t) => {
  const { friend, quizId, questionIds } = await setup(t);
  await friend.post("/api/quiz-attempts", { quizId, attemptId: crypto.randomUUID(), questionIds, answers: [] });
  const full = (await friend.get("/api/progress")).body, light = (await friend.get("/api/progress?summary=1")).body;
  assert.equal(full.history.length, 1); assert.ok(full.chapterStats.length); assert.ok(full.wrongQuestions.length);
  const rest = { ...full }; delete rest.history; delete rest.chapterStats;
  assert.deepEqual(light, rest);
});

test("one person cannot use up the site's daily writes with practice quizzes", async (t) => {
  const { app, friend, owner, courseId } = await setup(t), make = (person) => person.post("/api/learner/practice-quizzes", { courseId, questionCount: 20 });
  const first = await make(friend); assert.equal(first.status, 200);
  app.run("INSERT INTO course_questions (quiz_id, prompt, explanation, position) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1998) SELECT ?, 'x', '', i FROM n", first.body.quizId);
  const blocked = await make(friend); assert.equal(blocked.status, 429); assert.match(blocked.body.error, /24 giờ/);
  assert.equal((await make(owner)).status, 200, "other people are not affected");
  app.run("UPDATE course_quizzes SET created_at = '2026-01-01T00:00:00.000Z' WHERE id = ?", first.body.quizId);
  assert.equal((await make(friend)).status, 200, "the next day it works again");
});
