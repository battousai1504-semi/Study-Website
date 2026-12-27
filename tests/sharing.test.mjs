import assert from "node:assert/strict";
import test from "node:test";
import { courseWithQuiz, createApp, question, uploadPdf } from "./helpers/app.mjs";

const titles = async (person) => (await person.get("/api/bootstrap")).body.courses.map((course) => course.title);

test("a new course is private: no other person, including the site owner, can find or open anything in it", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), admin = await app.person("chuweb", { role: "admin" }), other = await app.person("minh");
  const { courseId, quizId } = await courseWithQuiz(owner, { publish: true });
  app.run("INSERT INTO documents (id, course_id, object_key, name, size, content_type, created_at) VALUES ('pdf', ?, 'k', 'a.pdf', 1, 'application/pdf', '')", courseId);
  app.files.set("k", new ArrayBuffer(1));
  assert.deepEqual(await titles(owner), ["Giải phẫu"]);
  for (const person of [admin, other]) {
    assert.deepEqual(await titles(person), []);
    for (const path of [`/api/quizzes?quizId=${quizId}`, `/api/quizzes?quizId=${quizId}&mode=study`, `/api/quizzes?quizId=${quizId}&mode=edit`, `/api/quiz-drafts?quizId=${quizId}`, `/api/study-progress?quizId=${quizId}`, "/api/documents?id=pdf", "/api/upload?id=pdf", `/api/library/sharing?courseId=${courseId}`, `/api/library/question-bank?courseId=${courseId}`]) {
      assert.equal((await person.get(path)).status, 404, path);
    }
    assert.equal((await person.post("/api/quiz-attempts", { quizId, answers: [] })).status, 404);
    assert.equal((await person.post("/api/learner/practice-quizzes", { courseId })).status, 404);
    assert.equal((await person.post("/api/learner/wrong-questions", { courseId })).status, 404);
  }
  assert.equal((await owner.get("/api/documents?id=pdf")).status, 200);
});

test("the three sharing modes decide who sees the course, and stopping keeps results", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), a = await app.person("ban-a"), b = await app.person("ban-b");
  const { courseId, quizId, questionIds } = await courseWithQuiz(owner, { sharing: "selected", userIds: ["ban-a"] });
  assert.deepEqual([await titles(a), await titles(b)], [["Giải phẫu"], []]);
  assert.equal((await a.post("/api/quiz-attempts", { quizId, answers: [{ questionId: questionIds[0], optionIndices: [0] }] })).body.score, 1);

  await owner.put("/api/library/sharing", { courseId, sharing: "everyone" });
  assert.deepEqual([await titles(a), await titles(b)], [["Giải phẫu"], ["Giải phẫu"]]);
  await owner.put("/api/library/sharing", { courseId, sharing: "private" });
  assert.deepEqual([await titles(a), await titles(b)], [[], []]);
  assert.equal(app.value("SELECT COUNT(*) FROM course_quiz_attempts"), 1);
  // The chosen people are remembered for next time.
  const state = (await owner.get(`/api/library/sharing?courseId=${courseId}`)).body;
  assert.deepEqual(state.people.map((person) => [person.id, person.selected]), [["ban-a", true], ["ban-b", false]]);
  assert.deepEqual(Object.keys(state.people[0]).sort(), ["displayName", "id", "selected"], "only names are listed");
});

test("sharing input is validated and cannot grant unapproved or locked people", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh");
  await app.person("cho-duyet", { approval: "pending" }); await app.person("bi-khoa", { active: 0 });
  const { courseId } = await courseWithQuiz(owner);
  for (const body of [{ sharing: "public" }, { sharing: "selected", userIds: [] }, {}]) assert.equal((await owner.put("/api/library/sharing", { courseId, ...body })).status, 400);
  await owner.put("/api/library/sharing", { courseId, sharing: "selected", userIds: ["cho-duyet", "bi-khoa", "khong-co"] });
  assert.equal(app.value("SELECT COUNT(*) FROM enrollments"), 0);
});

test("friends see only visible quizzes and documents; the owner studies hidden ones too", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a");
  const { courseId, quizId } = await courseWithQuiz(owner, { sharing: "everyone", publish: false });
  app.run("INSERT INTO documents (id, course_id, object_key, name, size, content_type, is_visible_to_learners, created_at) VALUES ('an', ?, 'k', 'an.pdf', 1, 'application/pdf', 0, '')", courseId);
  let course = (await friend.get("/api/bootstrap")).body.courses[0];
  assert.deepEqual([course.quizzes.length, course.documents.length, course.isOwner, course.ownerName], [0, 0, false, "Name lan-anh"]);
  assert.equal((await friend.get("/api/documents?id=an")).status, 404);
  assert.equal((await friend.get(`/api/quizzes?quizId=${quizId}`)).status, 404);
  assert.equal((await owner.get(`/api/quizzes?quizId=${quizId}&mode=study`)).status, 200, "YC-01: study your own quiz without sharing it");

  await owner.put("/api/library/sharing", { courseId, sharing: "everyone", showAllQuizzes: true });
  course = (await friend.get("/api/bootstrap")).body.courses[0];
  assert.equal(course.quizzes.length, 1);
  assert.equal((await friend.get(`/api/quizzes?quizId=${quizId}`)).status, 200);
  await owner.patch("/api/library/quizzes", { action: "unpublish", quizId });
  assert.equal((await friend.get(`/api/quizzes?quizId=${quizId}`)).status, 404);
});

test("only the owner can change a course, even when it is shared and even for the site owner", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), admin = await app.person("chuweb", { role: "admin" });
  const { courseId, quizId, questionIds } = await courseWithQuiz(owner, { sharing: "everyone" });
  const before = JSON.stringify([app.all("SELECT * FROM courses"), app.all("SELECT * FROM course_quizzes"), app.all("SELECT * FROM course_questions")]);
  const refused = await Promise.all([
    admin.patch("/api/library/content", { entity: "course", id: courseId, title: "Đổi" }), admin.delete("/api/library/content", { entity: "course", id: courseId }),
    admin.delete("/api/library/content", { entity: "quiz", id: quizId }), admin.post("/api/library/content", { entity: "quiz", courseId, title: "Chèn" }),
    admin.put("/api/library/sharing", { courseId, sharing: "private" }), admin.post("/api/library/quizzes", { action: "add", quizId, ...question() }),
    admin.patch("/api/library/quizzes", { action: "question", quizId, questionId: questionIds[0], ...question(9) }), admin.delete("/api/library/quizzes", { quizId, questionIds }),
    admin.delete("/api/library/question-bank", { courseId, questionIds: [1] }), admin.get(`/api/quizzes?quizId=${quizId}&mode=edit`),
    uploadPdf(admin, courseId),
  ]);
  assert.deepEqual([...new Set(refused.map((response) => response.status))], [404]);
  assert.equal(JSON.stringify([app.all("SELECT * FROM courses"), app.all("SELECT * FROM course_quizzes"), app.all("SELECT * FROM course_questions")]), before);
});

test("archiving hides a course from everyone but keeps its content; restoring brings it back private", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a");
  const { courseId, quizId } = await courseWithQuiz(owner, { sharing: "everyone" });
  assert.equal((await owner.delete("/api/library/content", { entity: "course", id: courseId })).status, 200);
  assert.deepEqual(await titles(friend), []);
  assert.equal((await friend.get(`/api/quizzes?quizId=${quizId}`)).status, 404);
  const mine = (await owner.get("/api/bootstrap")).body.courses[0];
  assert.deepEqual([mine.isArchived, mine.quizzes.length], [true, 0]);
  assert.equal((await owner.post("/api/library/quizzes", { action: "add", quizId, ...question() })).status, 409);
  assert.equal(app.value("SELECT COUNT(*) FROM course_questions"), 2);
  assert.equal((await owner.patch("/api/library/content", { entity: "course", action: "restore", id: courseId })).status, 200);
  const restored = (await owner.get("/api/bootstrap")).body.courses[0];
  assert.deepEqual([restored.isArchived, restored.sharing, restored.quizzes.length], [false, "private", 1]);
  assert.deepEqual(await titles(friend), []);
});

test("bootstrap never exposes answers, other people's counts or the bank to friends", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a"), other = await app.person("ban-b");
  const { quizId, questionIds } = await courseWithQuiz(owner, { sharing: "everyone" });
  for (const person of [friend, other, owner]) await person.post("/api/quiz-attempts", { quizId, answers: [{ questionId: questionIds[0], optionIndices: [1] }] });
  const seen = (await friend.get("/api/bootstrap")).body, course = seen.courses[0], quiz = course.quizzes[0];
  assert.deepEqual([course.sharedCount, quiz.attemptCount, quiz.userAttemptCount, quiz.lastScore], [0, 0, 1, 0]);
  assert.ok(!JSON.stringify(seen).includes("Đúng"));
  assert.equal((await owner.get("/api/bootstrap")).body.courses[0].quizzes[0].attemptCount, 2, "the owner's own attempts are not counted as friends'");
  const opened = async (person) => (await person.get(`/api/quizzes?quizId=${quizId}`)).body.quiz.attemptCount;
  assert.deepEqual([await opened(friend), await opened(owner)], [0, 2], "opening the quiz tells friends no more than the first screen");
  const taking = (await friend.get(`/api/quizzes?quizId=${quizId}`)).body.quiz;
  assert.ok(taking.questions.every((item) => !("answers" in item) && item.explanation === ""), "taking a quiz must not reveal answers");
});

test("signed-out and first-login people get nothing", async (t) => {
  const app = createApp(t), fresh = await app.person("moi", { mustChange: 1 });
  const { quizId } = await courseWithQuiz(await app.person("lan-anh"), { sharing: "everyone" });
  assert.equal((await app.anonymous.get("/api/bootstrap")).status, 401);
  assert.equal((await app.anonymous.get(`/api/quizzes?quizId=${quizId}&mode=study`)).status, 401);
  assert.equal((await fresh.get(`/api/quizzes?quizId=${quizId}&mode=study`)).status, 403);
  assert.deepEqual((await fresh.get("/api/bootstrap")).body.courses, []);
});

test("a friend's storage is limited, the site owner's is not, and files other than PDF are refused", async (t) => {
  const app = createApp(t), friend = await app.person("ban-a"), admin = await app.person("chuweb", { role: "admin" });
  for (const [person, status] of [[friend, 413], [admin, 200]]) {
    const { courseId } = await courseWithQuiz(person);
    assert.equal((await uploadPdf(person, courseId, "<html>")).status, 400);
    assert.equal((await uploadPdf(person, courseId, "%PDF-1.4", { type: "text/html" })).status, 400);
    app.run("INSERT INTO documents (id, course_id, object_key, name, size, content_type, created_at) VALUES (?, ?, ?, 'big.pdf', ?, 'application/pdf', '')", person.id, courseId, person.id, 300 * 1024 * 1024);
    assert.equal((await uploadPdf(person, courseId)).status, status);
  }
  assert.equal(app.files.size, 1);
});

test("deleting a PDF reports its impact and keeps quizzes, bank questions and results", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh");
  const { courseId, quizId } = await courseWithQuiz(owner);
  const { body: { id } } = await uploadPdf(owner, courseId, "%PDF-1.4", { name: "nguồn.pdf" });
  app.run("UPDATE course_quizzes SET source_document_id = ?", id); app.run("UPDATE question_bank_items SET source_document_id = ?", id); app.run("UPDATE course_questions SET source_document_id = ?", id);
  await owner.post("/api/quiz-attempts", { quizId, answers: [] });
  assert.deepEqual((await owner.get(`/api/upload?id=${id}`)).body, { name: "nguồn.pdf", quizCount: 1, attemptedQuizCount: 1, bankCount: 2 });
  assert.equal((await owner.delete("/api/upload", { id })).status, 200);
  assert.equal(app.files.size, 0);
  assert.deepEqual(app.one("SELECT (SELECT COUNT(*) FROM course_questions) AS q, (SELECT COUNT(*) FROM question_bank_items) AS b, (SELECT COUNT(*) FROM course_quiz_attempts) AS a"), { q: 2, b: 2, a: 1 });
});

test("R22: a PDF is streamed to storage as sent, and a rejected or unregistered file leaves nothing behind", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), { courseId } = await courseWithQuiz(owner); t.mock.method(console, "error", () => {});
  const content = "%PDF-1.4 nội dung", { status, body } = await uploadPdf(owner, courseId, content, { name: "Giải phẫu & sinh lý.pdf" });
  assert.equal(status, 200);
  assert.deepEqual(app.one("SELECT name, size FROM documents WHERE id = ?", body.id), { name: "Giải phẫu & sinh lý.pdf", size: Buffer.byteLength(content) });
  assert.equal(await (await owner.get(`/api/documents?id=${body.id}`)).response.text(), content);
  assert.equal((await uploadPdf(owner, courseId, "%PDF-1.4", { size: 20 * 1024 * 1024 + 1 })).status, 413);
  for (const size of [0, "x"]) assert.equal((await uploadPdf(owner, courseId, "%PDF-1.4", { size })).status, 400);
  assert.equal((await uploadPdf(owner, courseId, "hello")).status, 400);
  assert.equal((await uploadPdf(owner, courseId, "%PDF-1.4", { name: " " })).status, 400);
  app.sqlite.exec("CREATE TRIGGER fail BEFORE INSERT ON documents BEGIN SELECT RAISE(ABORT, 'synthetic'); END;");
  assert.equal((await uploadPdf(owner, courseId)).status, 500);
  assert.deepEqual([app.files.size, app.value("SELECT COUNT(*) FROM documents")], [1, 1]);
});

test("R69: the first screen does not count every question; one course is counted when it is opened", async (t) => {
  const app = createApp(t), owner = await app.person("lan-anh"), friend = await app.person("ban-a"), stranger = await app.person("ban-b");
  const { courseId, quizId, questionIds } = await courseWithQuiz(owner, { sharing: "selected", userIds: ["ban-a"], questions: 3 });
  const hidden = (await owner.post("/api/library/content", { entity: "quiz", courseId, title: "Chưa cho xem" })).body.quizId;
  app.run("UPDATE course_questions SET review_status = 'needs_review' WHERE id = ?", questionIds[0]);
  for (const person of [owner, friend]) {
    app.resetMetrics(); assert.equal((await person.get("/api/bootstrap")).status, 200);
    assert.ok(!app.metrics.statements.some((sql) => /course_answer_options|question_bank/.test(sql)), "counting per question made one page load read 180,000 rows");
  }
  const counts = async (person) => (await person.get(`/api/course-counts?courseId=${courseId}`));
  assert.deepEqual((await counts(owner)).body, { courseId, bankQuestionCount: 3, chapters: { [app.one("SELECT chapter_id AS id FROM question_bank_items").id]: 3 }, quizzes: { [quizId]: { questionCount: 3, readyCount: 2 }, [hidden]: { questionCount: 0, readyCount: 0 } } });
  assert.deepEqual((await counts(friend)).body, { courseId, bankQuestionCount: 0, chapters: {}, quizzes: { [quizId]: { questionCount: 3, readyCount: 2 } } }, "hidden quizzes and the bank stay private");
  assert.equal((await counts(stranger)).status, 404); assert.equal((await stranger.get(`/api/learner/practice-quizzes?courseId=${courseId}`)).status, 404);
});
