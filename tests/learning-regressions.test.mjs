import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { d1Fixture } from "./helpers/d1-fixture.mjs";
import { loadModule as loadSourceModule } from "./helpers/load-module.mjs";

const databaseErrors = await loadSourceModule(new URL("../lib/database-errors.ts", import.meta.url));
const loadModule = (relativePath, auth) => loadSourceModule(new URL(relativePath, import.meta.url), auth, {
  "@/lib/database-errors": databaseErrors,
});

const { reorderVisibleCards } = await loadModule("../app/lib/flashcard-order.ts");
const ids = (cards) => cards.map((card) => card.id);

test("filtered flashcard moves preserve hidden cards and do not mutate the original list", () => {
  const cards = [1, 2, 3, 4, 5, 6].map((id) => Object.freeze({ id }));
  Object.freeze(cards);
  const reordered = reorderVisibleCards(cards, [2, 4, 6], 2, 4);
  assert.deepEqual(ids(reordered), [1, 4, 3, 2, 5, 6]);
  assert.deepEqual(ids(cards), [1, 2, 3, 4, 5, 6]);
  assert.equal(reordered[0], cards[0]);
  assert.equal(reordered[2], cards[2]);
  assert.equal(reordered[4], cards[4]);
});

test("filtered drag and drop supports both directions and nonadjacent targets", () => {
  const cards = [1, 2, 3, 4, 5, 6].map((id) => ({ id }));
  assert.deepEqual(ids(reorderVisibleCards(cards, [2, 4, 6], 2, 6)), [1, 4, 3, 6, 5, 2]);
  assert.deepEqual(ids(reorderVisibleCards(cards, [2, 4, 6], 6, 2)), [1, 6, 3, 2, 5, 4]);
  assert.deepEqual(ids(reorderVisibleCards(cards, [2, 6], 2, 6)), [1, 6, 3, 4, 5, 2]);
});

test("flashcard reorder ignores missing or hidden drag targets and supports unfiltered lists", () => {
  const cards = [1, 2, 3].map((id) => ({ id }));
  for (const [from, to] of [[1, 2], [2, 1], [2, 2], [2, 99]]) {
    assert.equal(reorderVisibleCards(cards, [2, 3], from, to), cards);
  }
  assert.equal(reorderVisibleCards(cards, [], 1, 2), cards);
  assert.deepEqual(ids(reorderVisibleCards(cards, [1, 2, 3], 1, 3)), [2, 3, 1]);
});

async function createFixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(await readFile(new URL("../scripts/local-schema.sql", import.meta.url), "utf8"));
  const now = new Date().toISOString();
  for (const id of ["admin", "a", "b"]) {
    sqlite.prepare(`INSERT INTO users (id, email, username, display_name, role, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, `${id}@test.invalid`, id, id, id === "admin" ? "admin" : "learner", now, now);
  }
  sqlite.prepare("INSERT INTO courses (id, code, title, created_at, updated_at) VALUES (1, 'C1', 'Course', ?, ?)").run(now, now);
  for (const id of ["a", "b"]) {
    sqlite.prepare("INSERT INTO enrollments (user_id, course_id, enrolled_at) VALUES (?, 1, ?)").run(id, now);
  }
  for (const [id, kind, status, creator] of [[1, "manual", "published", "admin"], [2, "manual", "published", "admin"], [3, "practice", "published", "b"], [4, "manual", "draft", "admin"]]) {
    sqlite.prepare(`INSERT INTO course_quizzes (id, course_id, title, kind, status, created_by, created_at, updated_at)
      VALUES (?, 1, ?, ?, ?, ?, ?, ?)`).run(id, `Quiz ${id}`, kind, status, creator, now, now);
  }
  sqlite.exec("INSERT INTO course_questions (id, quiz_id, prompt, position) VALUES (1, 1, 'Question', 0)");
  sqlite.exec("INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (1, 'A', 1, 0), (1, 'B', 0, 1)");
  for (let index = 0; index < 13; index++) {
    sqlite.prepare("INSERT INTO course_quiz_attempts (id, user_id, quiz_id, score, total, submitted_at) VALUES (?, 'a', 1, 1, 1, ?)")
      .run(`attempt-${index}`, now);
  }

  const { db, metrics, resetMetrics } = d1Fixture(sqlite);
  let user;
  const requireUser = async () => ({ db, user });
  const auth = { requireUser, requireReadyUser: requireUser, requireAdmin: requireUser };
  return {
    sqlite, db, metrics, resetMetrics,
    login(id) { user = { id, role: id === "admin" ? "admin" : "learner", mustChangePassword: false }; },
    bootstrap: await loadModule("../app/api/bootstrap/route.ts", auth),
    details: await loadModule("../app/api/quizzes/route.ts", auth),
    attempts: await loadModule("../app/api/quiz-attempts/route.ts", auth),
    adminQuizzes: await loadModule("../app/api/admin/quizzes/route.ts", auth),
    notifications: await loadModule("../app/api/notifications/read/route.ts", auth),
    reloadBootstrap: () => loadModule("../app/api/bootstrap/route.ts", auth),
  };
}

async function markRead(fixture, notificationIds, extra = {}) {
  return fixture.notifications.PATCH(new Request("http://studyflow.test/api/notifications/read", {
    method: "PATCH", body: JSON.stringify({ notificationIds, ...extra }),
  }));
}

test("notification reads survive a fresh bootstrap after logging back in and remain private to each account", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("a");
  assert.deepEqual((await get(fixture.bootstrap)).readNotificationIds, []);
  assert.equal((await markRead(fixture, ["quiz-1", "hist-attempt-1"], { userId: "b" })).status, 200);
  fixture.login("b");
  assert.deepEqual((await get(await fixture.reloadBootstrap())).readNotificationIds, []);
  assert.equal((await markRead(fixture, ["quiz-2"])).status, 200);
  fixture.login("a");
  const data = await get(await fixture.reloadBootstrap());
  assert.deepEqual(new Set(data.readNotificationIds), new Set(["quiz-1", "hist-attempt-1"]));
  assert.equal(data.readNotificationIds.includes("quiz-2"), false, "A new notification stays unread");
  for (const section of ["courses", "learners", "history"]) {
    assert.deepEqual(new Set((await get(fixture.bootstrap, `?section=${section}`)).readNotificationIds), new Set(data.readNotificationIds));
  }
  fixture.login("admin");
  assert.deepEqual((await get(fixture.bootstrap)).readNotificationIds, []);
  assert.equal((await markRead(fixture, ["admin-warnings", "admin-hist-attempt-1"])).status, 200);
  assert.equal((await get(await fixture.reloadBootstrap())).readNotificationIds.length, 2);
});

test("marking notification batches read adds to earlier reads and is idempotent", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("a");
  await markRead(fixture, ["quiz-1"]);
  const before = fixture.sqlite.prepare("SELECT read_at FROM user_notification_reads WHERE user_id = 'a' AND notification_id = 'quiz-1'").get();
  const response = await markRead(fixture, ["quiz-1", "hist-attempt-2", "hist-attempt-2"]);
  assert.deepEqual((await response.json()).readNotificationIds, ["quiz-1", "hist-attempt-2"]);
  assert.deepEqual(fixture.sqlite.prepare("SELECT read_at FROM user_notification_reads WHERE user_id = 'a' AND notification_id = 'quiz-1'").get(), before);
  await markRead(fixture, ["quiz-2"]);
  assert.equal((await get(fixture.bootstrap)).readNotificationIds.length, 3);
  fixture.sqlite.prepare("DELETE FROM users WHERE id = 'a'").run();
  assert.equal(fixture.sqlite.prepare("SELECT COUNT(*) AS count FROM user_notification_reads").get().count, 0);
});

test("notification API rejects malformed batches without partially marking anything read", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("a");
  for (const value of [null, "quiz-1", [], ["quiz-1", 2], ["quiz-1", "unknown"], ["hist-"], Array(101).fill("quiz-1")]) {
    assert.equal((await markRead(fixture, value)).status, 400);
  }
  for (const body of ["null", "{", "[]"]) {
    assert.equal((await fixture.notifications.PATCH(new Request("http://studyflow.test/api/notifications/read", { method: "PATCH", body }))).status, 400);
  }
  assert.equal((await fixture.notifications.PATCH(new Request("http://studyflow.test/api/notifications/read", { method: "PATCH", body: " ".repeat(20_001) }))).status, 413);
  assert.equal(fixture.sqlite.prepare("SELECT COUNT(*) AS count FROM user_notification_reads").get().count, 0);
});

test("notification reads require a ready authenticated user and do not pretend a failed write succeeded", async () => {
  for (const status of [401, 403]) {
    const route = await loadModule("../app/api/notifications/read/route.ts", {
      requireReadyUser: async () => { throw new Response(null, { status }); },
    });
    assert.equal((await route.PATCH(new Request("http://studyflow.test", { method: "PATCH", body: "invalid" }))).status, status);
  }
  const route = await loadModule("../app/api/notifications/read/route.ts", {
    requireReadyUser: async () => ({ user: { id: "a" }, db: {
      prepare: () => ({ bind() { return this; } }),
      batch: async () => { throw new Error("Test database unavailable"); },
    } }),
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await route.PATCH(new Request("http://studyflow.test", { method: "PATCH", body: JSON.stringify({ notificationIds: ["quiz-1"] }) }));
    assert.equal(response.status, 500);
    assert.match((await response.json()).error, /Chưa lưu được/);
  } finally { console.error = originalError; }
});

test("notification migration adds read storage to an existing database without changing quiz results", async (t) => {
  const fixture = await createFixture(t);
  fixture.sqlite.exec("DROP TABLE user_notification_reads");
  const before = fixture.sqlite.prepare("SELECT COUNT(*) AS count, SUM(score) AS score FROM course_quiz_attempts").get();
  fixture.sqlite.exec(await readFile(new URL("../drizzle/0012_outstanding_next_avengers.sql", import.meta.url), "utf8"));
  assert.deepEqual(fixture.sqlite.prepare("SELECT COUNT(*) AS count, SUM(score) AS score FROM course_quiz_attempts").get(), before);
  fixture.login("a");
  assert.equal((await markRead(fixture, ["quiz-1"])).status, 200);
  assert.deepEqual((await get(fixture.bootstrap)).readNotificationIds, ["quiz-1"]);
});

async function get(route, query = "") {
  const response = await route.GET(new Request(`http://studyflow.test/api${query}`));
  assert.equal(response.status, 200);
  return response.json();
}

test("study keys require an explicit mode, stay private and do not expose admin review metadata", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("a");
  const normal = (await get(fixture.details, "?quizId=1")).quiz;
  assert.equal(Object.hasOwn(normal.questions[0], "answers"), false);
  const response = await fixture.details.GET(new Request("http://studyflow.test/api/quizzes?quizId=1&mode=study"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const { quiz } = await response.json();
  assert.deepEqual(quiz.questions[0].answers, [0]);
  for (const name of ["confidence", "warnings", "reviewStatus", "sourceDocumentId", "bankQuestionId"]) {
    assert.equal(Object.hasOwn(quiz.questions[0], name), false);
  }
  assert.equal(Object.hasOwn((await get(fixture.details, "?quizId=1")).quiz.questions[0], "answers"), false);
  assert.equal((await fixture.details.GET(new Request("http://studyflow.test/api/quizzes?quizId=1&mode=unknown"))).status, 400);
});

test("study access respects enrollment expiry, publication, archival and private practice ownership", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("a");
  const status = async (id = 1) => (await fixture.details.GET(new Request(`http://studyflow.test/api/quizzes?quizId=${id}&mode=study`))).status;
  assert.equal(await status(), 200);
  assert.equal(await status(3), 404, "Another learner's private quiz");
  assert.equal(await status(4), 404, "Draft quiz");
  fixture.sqlite.exec("UPDATE course_quizzes SET is_archived = 1 WHERE id = 1");
  assert.equal(await status(), 404);
  fixture.sqlite.exec("UPDATE course_quizzes SET is_archived = 0 WHERE id = 1; UPDATE courses SET status = 'draft' WHERE id = 1");
  assert.equal(await status(), 404);
  fixture.sqlite.exec("UPDATE courses SET status = 'published' WHERE id = 1; UPDATE enrollments SET expires_at = '2000-01-01T00:00:00.000Z' WHERE user_id = 'a'");
  assert.equal(await status(), 404);
  fixture.sqlite.exec("DELETE FROM enrollments WHERE user_id = 'a'");
  assert.equal(await status(), 404);
  fixture.login("b");
  fixture.sqlite.exec("INSERT INTO course_questions (id, quiz_id, prompt, position) VALUES (2, 3, 'Private question', 0); INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (2, 'Yes', 1, 0), (2, 'No', 0, 1)");
  assert.equal(await status(3), 200, "Owner can study a personal quiz");
});

test("study rejects unauthenticated users and pending password changes before loading any answer key", async () => {
  for (const status of [401, 403]) {
    const route = await loadModule("../app/api/quizzes/route.ts", {
      requireReadyUser: async () => { throw new Response(null, { status }); },
    });
    assert.equal((await route.GET(new Request("http://studyflow.test/api/quizzes?quizId=1&mode=study"))).status, status);
  }
});

test("study refuses empty, unreviewed or ungradable quizzes instead of teaching an invalid answer", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("a");
  const response = async (id = 1) => fixture.details.GET(new Request(`http://studyflow.test/api/quizzes?quizId=${id}&mode=study`));
  assert.equal((await response(2)).status, 409);
  fixture.sqlite.exec("UPDATE course_questions SET review_status = 'needs_review' WHERE id = 1");
  assert.equal((await response()).status, 409);
  fixture.sqlite.exec("UPDATE course_questions SET review_status = 'ready', prompt = ' ' WHERE id = 1");
  assert.equal((await response()).status, 409);
  fixture.sqlite.exec("UPDATE course_questions SET prompt = 'Question' WHERE id = 1; UPDATE course_answer_options SET is_correct = 0 WHERE question_id = 1");
  assert.equal((await response()).status, 409);
  fixture.sqlite.exec("UPDATE course_answer_options SET is_correct = 1, content = ' ' WHERE question_id = 1 AND position = 0");
  assert.equal((await response()).status, 409);
});

test("506-question study loads with two read-only queries and leaves drafts, attempts and notifications intact", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("a");
  for (let index = 2; index <= 506; index++) {
    fixture.sqlite.prepare("INSERT INTO course_questions (id, quiz_id, prompt, position) VALUES (?, 1, 'Study question', ?)").run(index, index);
    // Non-contiguous stored positions must still map to the displayed option indices.
    fixture.sqlite.prepare("INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, 'First', 1, 2), (?, 'Middle', 0, 5), (?, 'Last', 1, 9)").run(index, index, index);
  }
  fixture.sqlite.prepare("INSERT INTO course_quiz_drafts (user_id, quiz_id, answers_json, flagged_question_ids_json, current_index, updated_at) VALUES ('a', 1, '{}', '[]', 0, ?)").run(new Date().toISOString());
  await markRead(fixture, ["quiz-1"]);
  const snapshot = () => ["course_quiz_drafts", "course_quiz_attempts", "course_quiz_responses", "user_notification_reads"].map((table) => fixture.sqlite.prepare(`SELECT * FROM ${table}`).all());
  const before = snapshot();
  fixture.resetMetrics();
  const { quiz } = await get(fixture.details, "?quizId=1&mode=study");
  assert.equal(quiz.questionCount, 506);
  assert.deepEqual(quiz.questions[505].answers, [0, 2]);
  assert.equal(quiz.questions[505].isMultipleSelect, true);
  assert.equal(fixture.metrics.calls, 2);
  for (const sql of fixture.metrics.statements) assert.match(sql.trim(), /^SELECT/);
  assert.deepEqual(snapshot(), before);
});

test("quiz counts belong to the current learner and preserve Admin totals", async (t) => {
  const fixture = await createFixture(t);
  for (const [userId, personalCount] of [["a", 13], ["b", 0], ["admin", 0]]) {
    fixture.login(userId);
    const data = await get(fixture.bootstrap);
    const quiz = data.courses[0].quizzes.find((quiz) => quiz.id === 1);
    assert.equal(quiz.attemptCount, 13);
    assert.equal(quiz.userAttemptCount, personalCount);
    assert.equal((await get(fixture.details, "?quizId=1")).quiz.userAttemptCount, personalCount);
    if (userId === "a") assert.equal(data.quizHistory.length, 12);
  }
});

test("submitting a quiz updates only that learner's new-quiz status on course refresh", async (t) => {
  const fixture = await createFixture(t);
  const newQuizIds = (data) => data.courses.flatMap((course) => course.quizzes)
    .filter((quiz) => quiz.status === "published" && quiz.kind !== "practice" && quiz.userAttemptCount === 0)
    .map((quiz) => quiz.id).sort();
  fixture.login("b");
  assert.deepEqual(newQuizIds(await get(fixture.bootstrap)), [1, 2]);
  const submitted = await fixture.attempts.POST(new Request("http://studyflow.test/api/quiz-attempts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quizId: 1, answers: [{ questionId: 1, optionIndices: [0] }] }),
  }));
  assert.equal(submitted.status, 200);
  const refreshed = await get(fixture.bootstrap, "?section=courses");
  assert.deepEqual(newQuizIds(refreshed), [2]);
  const quiz = (await get(fixture.details, "?quizId=1")).quiz;
  assert.equal(quiz.userAttemptCount, 1);
  assert.equal(quiz.attemptCount, 14);
  fixture.login("a");
  assert.equal((await get(fixture.details, "?quizId=1")).quiz.userAttemptCount, 13);
  fixture.login("admin");
  assert.equal((await get(fixture.details, "?quizId=1")).quiz.attemptCount, 14);
});

async function mutate(route, method, body) {
  return route[method](new Request("http://studyflow.test/api/admin/quizzes", {
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
}

function addReviewQuestion(fixture, overrides = {}) {
  const { prompt = "Review me", options = ["A", "B"], correct = [0], status = "needs_review" } = overrides;
  const inserted = fixture.sqlite.prepare(`INSERT INTO course_questions (quiz_id, prompt, position, review_status, warnings)
    VALUES (4, ?, 0, ?, '["Review needed"]') RETURNING id`).get(prompt, status);
  for (const [position, content] of options.entries()) {
    fixture.sqlite.prepare("INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)")
      .run(inserted.id, content, correct.includes(position) ? 1 : 0, position);
  }
  return Number(inserted.id);
}

test("approval rejects invalid questions without clearing their review flags", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("admin");
  for (const input of [{ prompt: " " }, { correct: [] }, { options: ["A"] }, { options: ["A", " "] }, { options: Array(9).fill("A") }, { prompt: "[Cần bổ sung nội dung câu 1]" }, { options: ["A", "[Cần bổ sung đáp án B]"] }]) {
    const questionId = addReviewQuestion(fixture, input);
    const response = await mutate(fixture.adminQuizzes, "PATCH", { quizId: 4, questionId, action: "approve" });
    assert.equal(response.status, 400);
    assert.equal(fixture.sqlite.prepare("SELECT review_status FROM course_questions WHERE id = ?").get(questionId).review_status, "needs_review");
  }
});

test("publishing requires all questions reviewed and current review badges clear after approval", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("admin");
  const questionId = addReviewQuestion(fixture);
  assert.equal((await mutate(fixture.adminQuizzes, "PATCH", { quizId: 4, action: "publish" })).status, 400);
  assert.equal((await get(fixture.details, "?quizId=4")).quiz.importWarningCount, 1);
  assert.equal((await mutate(fixture.adminQuizzes, "PATCH", { quizId: 4, questionId, action: "approve" })).status, 200);
  assert.equal((await get(fixture.details, "?quizId=4")).quiz.importWarningCount, 0);
  const data = await get(fixture.bootstrap, "?section=courses");
  assert.equal(data.courses[0].quizzes.find(q => q.id === 4).importWarningCount, 0);
  assert.equal((await mutate(fixture.adminQuizzes, "PATCH", { quizId: 4, action: "publish" })).status, 200);
});

test("publish blocks empty quizzes and malformed ready questions; duplication retains review status", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("admin");
  assert.equal((await mutate(fixture.adminQuizzes, "PATCH", { quizId: 4, action: "publish" })).status, 400);
  const questionId = addReviewQuestion(fixture);
  const duplicate = await mutate(fixture.adminQuizzes, "POST", { quizId: 4, questionId, action: "duplicate-question" });
  assert.equal(duplicate.status, 200);
  const duplicateId = (await duplicate.json()).questionId;
  assert.equal(fixture.sqlite.prepare("SELECT review_status FROM course_questions WHERE id = ?").get(duplicateId).review_status, "needs_review");
  fixture.sqlite.exec("UPDATE course_questions SET review_status = 'ready' WHERE quiz_id = 4");
  fixture.sqlite.prepare("UPDATE course_answer_options SET content = ' ' WHERE question_id = ? AND position = 0").run(questionId);
  assert.equal((await mutate(fixture.adminQuizzes, "PATCH", { quizId: 4, action: "publish" })).status, 400);
  assert.equal((await mutate(fixture.adminQuizzes, "PATCH", { quizId: 9999, action: "publish" })).status, 404);
});

test("bank selection rejects foreign, missing and duplicate questions before adding any rows", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("admin");
  const now = new Date().toISOString();
  fixture.sqlite.prepare("INSERT INTO courses (id, code, title, created_at, updated_at) VALUES (2, 'C2', 'Other', ?, ?)").run(now, now);
  for (const [id, courseId] of [[1, 1], [2, 2]]) {
    fixture.sqlite.prepare("INSERT INTO question_bank_items (id, course_id, prompt, created_at, updated_at) VALUES (?, ?, 'Bank', ?, ?)")
      .run(id, courseId, now, now);
    fixture.sqlite.prepare("INSERT INTO question_bank_options (bank_question_id, content, is_correct, position) VALUES (?, 'A', 1, 0), (?, 'B', 0, 1)").run(id, id);
  }
  for (const bankQuestionIds of [[2], [1, 2], [1, 9999], [1, -1]]) {
    assert.equal((await mutate(fixture.adminQuizzes, "POST", { quizId: 4, action: "add-from-bank", bankQuestionIds })).status, 400);
    assert.equal(fixture.sqlite.prepare("SELECT COUNT(*) n FROM course_questions WHERE quiz_id = 4").get().n, 0);
  }
  const added = await mutate(fixture.adminQuizzes, "POST", { quizId: 4, action: "add-from-bank", bankQuestionIds: [1, 1] });
  assert.equal(added.status, 200);
  assert.equal((await added.json()).addedCount, 1);
  assert.equal((await mutate(fixture.adminQuizzes, "POST", { quizId: 4, action: "add-from-bank", bankQuestionIds: [1] })).status, 409);
  assert.equal(fixture.sqlite.prepare("SELECT COUNT(*) n FROM course_questions WHERE quiz_id = 4").get().n, 1);
});

test("Admin history shows learner identities and results while learner history stays private", async (t) => {
  const fixture = await createFixture(t);
  const now = new Date().toISOString();
  fixture.sqlite.prepare("INSERT INTO course_quiz_attempts (id, user_id, quiz_id, score, total, submitted_at) VALUES ('b-latest', 'b', 1, 1, 1, ?), ('admin-latest', 'admin', 1, 1, 1, ?)").run(now, now);
  fixture.login("admin");
  const admin = await get(fixture.bootstrap, "?section=history");
  assert.ok(admin.quizHistory.some(item => item.id === "b-latest" && item.learnerName === "b" && item.learnerUsername === "b"));
  assert.ok(admin.quizHistory.every(item => item.id !== "admin-latest"));
  fixture.login("b");
  const learner = await get(fixture.bootstrap, "?section=history");
  assert.deepEqual(learner.quizHistory.map(item => item.id), ["b-latest"]);
  assert.ok(learner.quizHistory.every(item => !("learnerName" in item)));
});

test("bank validation covers every batch before inserting and supports large valid selections", async (t) => {
  const fixture = await createFixture(t);
  fixture.login("admin");
  const now = new Date().toISOString();
  const selected = Array.from({ length: 81 }, (_, index) => index + 1);
  for (const id of selected) {
    fixture.sqlite.prepare("INSERT INTO question_bank_items (id, course_id, prompt, created_at, updated_at) VALUES (?, 1, 'Bank', ?, ?)").run(id, now, now);
    fixture.sqlite.prepare("INSERT INTO question_bank_options (bank_question_id, content, is_correct, position) VALUES (?, 'A', 1, 0), (?, 'B', 0, 1)").run(id, id);
  }
  const invalid = await mutate(fixture.adminQuizzes, "POST", { quizId: 4, action: "add-from-bank", bankQuestionIds: [...selected, 9999] });
  assert.equal(invalid.status, 400);
  assert.equal(fixture.sqlite.prepare("SELECT COUNT(*) n FROM course_questions WHERE quiz_id = 4").get().n, 0);
  const valid = await mutate(fixture.adminQuizzes, "POST", { quizId: 4, action: "add-from-bank", bankQuestionIds: selected });
  assert.equal(valid.status, 200);
  assert.equal((await valid.json()).addedCount, 81);
  assert.equal(fixture.sqlite.prepare("SELECT COUNT(*) n FROM course_questions WHERE quiz_id = 4").get().n, 81);
});

test("bulk approval approves valid questions, retains invalid flags and synchronizes their bank items", async (t) => {
  const f = await createFixture(t); f.login("admin");
  const valid = addReviewQuestion(f);
  const invalid = addReviewQuestion(f, { correct: [] });
  const now = new Date().toISOString();
  f.sqlite.prepare("INSERT INTO question_bank_items(id,course_id,prompt,review_status,warnings,created_at,updated_at) VALUES(77,1,'Bank','needs_review','[\"Check\"]',?,?)").run(now, now);
  f.sqlite.prepare("UPDATE course_questions SET bank_question_id=77 WHERE id=?").run(valid);
  const response = await mutate(f.adminQuizzes, "PATCH", { quizId: 4, action: "approve-many", questionIds: [valid, valid, invalid] });
  assert.equal(response.status, 200);
  const result = await response.json(); assert.deepEqual(result.approvedIds, [valid]); assert.equal(result.rejected[0].id, invalid);
  assert.match(result.rejected[0].reason, /đáp án đúng/);
  assert.equal(f.sqlite.prepare("SELECT review_status FROM course_questions WHERE id=?").get(valid).review_status, "ready");
  assert.equal(f.sqlite.prepare("SELECT review_status FROM course_questions WHERE id=?").get(invalid).review_status, "needs_review");
  assert.equal(f.sqlite.prepare("SELECT review_status FROM question_bank_items WHERE id=77").get().review_status, "ready");
  assert.equal((await get(f.details,"?quizId=4")).quiz.importWarningCount, 1);
  assert.equal((await mutate(f.adminQuizzes,"PATCH",{quizId:4,action:"publish"})).status,400);
});

test("bulk approval validates all batches before writes, rejects foreign/invalid IDs and respects attempt locks", async (t) => {
  const f = await createFixture(t); f.login("admin");
  const ids = Array.from({length:81}, () => addReviewQuestion(f));
  for (const questionIds of [[], [ids[0], 1], [...ids, 999999], [ids[0], 0], [ids[0], "2"], Array(1501).fill(ids[0])]) {
    assert.equal((await mutate(f.adminQuizzes,"PATCH",{quizId:4,action:"approve-many",questionIds})).status,400);
    assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM course_questions WHERE quiz_id=4 AND review_status='ready'").get().n,0);
  }
  assert.equal((await mutate(f.adminQuizzes,"PATCH",{quizId:1,action:"approve-many",questionIds:[1]})).status,409);
  const good = await mutate(f.adminQuizzes,"PATCH",{quizId:4,action:"approve-many",questionIds:ids});
  assert.equal(good.status,200); assert.equal((await good.json()).approvedIds.length,81);
  assert.equal((await get(f.details,"?quizId=4")).quiz.importWarningCount,0);
  assert.equal((await mutate(f.adminQuizzes,"PATCH",{quizId:4,action:"publish"})).status,200);
});

test("bulk review and publication cannot accept parser placeholder content", async(t)=>{
 const f=await createFixture(t);f.login("admin");
 const ids=[addReviewQuestion(f,{prompt:"[Cần bổ sung nội dung câu 1]"}),addReviewQuestion(f,{options:["A","[Cần bổ sung đáp án B]"]})];
 const r=await mutate(f.adminQuizzes,"PATCH",{quizId:4,action:"approve-many",questionIds:ids});
 assert.equal(r.status,200);const result=await r.json();assert.equal(result.approvedIds.length,0);assert.equal(result.rejected.length,2);
 assert.equal((await mutate(f.adminQuizzes,"PATCH",{quizId:4,action:"question",questionId:ids[0],prompt:"[Cần bổ sung nội dung câu 1]",options:["A","B"],answers:[0]})).status,400);
 f.sqlite.exec("UPDATE course_questions SET review_status='ready' WHERE quiz_id=4");
 assert.equal((await mutate(f.adminQuizzes,"PATCH",{quizId:4,action:"publish"})).status,400);
});

test("D1 daily quota is a temporary outage, including wrapped errors, without leaking query details", async () => {
  for (const kind of ["read", "write"]) {
    const inner = new Error(`Your account has exceeded D1's free tier daily row ${kind} limit. SQL secret-bindings`);
    const outer = new Error("D1_ERROR: query failed", { cause: inner });
    const response = databaseErrors.databaseQuotaResponse(outer);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.ok(Number(response.headers.get("Retry-After")) > 0);
    assert.ok(Number(response.headers.get("Retry-After")) <= 86400);
    const body = await response.json();
    assert.equal(body.code, "DATABASE_DAILY_LIMIT");
    assert.match(body.error, /07:00/);
    assert.doesNotMatch(JSON.stringify(body), /SQL|secret-bindings/);
  }
  assert.equal(databaseErrors.databaseQuotaResponse(new Error("no such table")), null);
  const circular = new Error("different error"); circular.cause = circular;
  assert.equal(databaseErrors.databaseQuotaResponse(circular), null);
});

test("login and bootstrap report D1 exhaustion without creating a session or changing credentials", async () => {
  const quota = new Error("Your account has exceeded D1's free tier daily row read limit.");
  let sessions = 0;
  const login = await loadSourceModule(new URL("../app/api/auth/login/route.ts", import.meta.url), {
    createSession: async () => { sessions++; },
  }, {
    "@/db/password": { verifyPassword: async () => { throw new Error("must not verify when DB fails"); } },
    "@/db/runtime": { getDatabase: () => ({ batch: async () => { throw quota; }, prepare: () => ({ bind: () => ({ first: async () => { throw quota; } }) }) }) },
    "@/db/setup": { DEFAULT_ADMIN_USERNAME: "test-admin", ensureDefaultAdmin: async () => { throw new Error("must not reset admin"); } },
    "@/lib/database-errors": databaseErrors,
  });
  const response = await login.POST(new Request("https://studyflow.test/api/auth/login", {
    method: "POST", body: JSON.stringify({ username: "synthetic", password: "Synthetic1", role: "learner" }),
  }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "DATABASE_DAILY_LIMIT");
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(sessions, 0);
  const bootstrap = await loadModule("../app/api/bootstrap/route.ts", { requireUser: async () => { throw quota; } });
  assert.equal((await bootstrap.GET(new Request("https://studyflow.test/api/bootstrap"))).status, 503);
  const unauthorized = await loadModule("../app/api/bootstrap/route.ts", { requireUser: async () => { throw new Response(null, { status: 401 }); } });
  assert.equal((await unauthorized.GET(new Request("https://studyflow.test/api/bootstrap"))).status, 401);
});

test("quiz deletion migration indexes foreign key checks and preserves unrelated learning data", async (t) => {
  const f = await createFixture(t);
  const indexes = ["idx_course_quiz_drafts_quiz_id", "idx_course_quiz_responses_question_id", "idx_course_quiz_responses_selected_option_id"];
  for (const name of indexes) f.sqlite.exec(`DROP INDEX ${name}`);
  const plan = () => [
    "DELETE FROM course_quizzes WHERE id = ?",
    "DELETE FROM course_questions WHERE id = ?",
    "DELETE FROM course_answer_options WHERE id = ?",
  ].flatMap((sql) => f.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(4))
    .map((row) => row.detail).join("\n");
  const oldPlan = plan();
  assert.match(oldPlan, /SCAN course_quiz_responses/);
  const before = f.sqlite.prepare("SELECT id, score, total FROM course_quiz_attempts ORDER BY id").all();
  const migration = await readFile(new URL("../drizzle/0013_quiz_delete_indexes.sql", import.meta.url), "utf8");
  f.sqlite.exec(migration);
  f.sqlite.exec(migration); // Safe to retry after a quota interruption.
  const newPlan = plan();
  assert.doesNotMatch(newPlan, /SCAN course_quiz_responses|SCAN course_quiz_drafts/);
  for (const name of indexes) assert.ok(newPlan.includes(name), name);
  f.sqlite.exec("INSERT INTO course_questions (id, quiz_id, prompt, position) VALUES (99, 4, 'Disposable draft', 0)");
  f.sqlite.exec("INSERT INTO course_answer_options (question_id, content, is_correct, position) VALUES (99, 'A', 1, 0)");
  f.sqlite.exec("INSERT INTO course_quiz_drafts (user_id, quiz_id, updated_at) VALUES ('a', 4, '2026-11-11')");
  f.sqlite.exec("DELETE FROM course_quizzes WHERE id = 4");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM course_questions WHERE quiz_id = 4").get().n, 0);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM course_quiz_drafts WHERE quiz_id = 4").get().n, 0);
  assert.deepEqual(f.sqlite.prepare("SELECT id, score, total FROM course_quiz_attempts ORDER BY id").all(), before);
  assert.equal(f.sqlite.prepare("PRAGMA foreign_key_check").all().length, 0);
});

test("a 506-question copy keeps ordering/options/review flags within the Free plan query budget", async (t) => {
  const f = await createFixture(t); f.login("admin");
  for (let i = 0; i < 506; i++) {
    const id = addReviewQuestion(f, { prompt: `Question ${i}`, options: ["A", "B", "C", "D"], correct: [i % 4] });
    // Duplicate source positions must still map each question's options correctly.
    f.sqlite.prepare("UPDATE course_questions SET position = ? WHERE id = ?").run(Math.floor(i / 2), id);
  }
  f.resetMetrics();
  const response = await mutate(f.adminQuizzes, "POST", { quizId: 4, action: "duplicate-quiz" });
  assert.equal(response.status, 200);
  const { quizId } = await response.json();
  assert.ok(f.metrics.calls < 10, `${f.metrics.calls} D1 calls`);
  const copy = f.sqlite.prepare("SELECT id, prompt, position, review_status FROM course_questions WHERE quiz_id = ? ORDER BY position").all(quizId);
  assert.equal(copy.length, 506);
  assert.ok(copy.every((q, i) => q.prompt === `Question ${i}` && q.position === i && q.review_status === "needs_review"));
  for (let i = 0; i < copy.length; i++) {
    const options = f.sqlite.prepare("SELECT content, is_correct FROM course_answer_options WHERE question_id = ? ORDER BY position").all(copy[i].id);
    assert.equal(options.length, 4); assert.equal(options[i % 4].is_correct, 1);
  }
});

test("large bank selections and bank option lookup stay below D1 query/binding limits", async (t) => {
  const f = await createFixture(t); f.login("admin");
  for (let id = 1; id <= 300; id++) {
    f.sqlite.prepare("INSERT INTO question_bank_items (id, course_id, prompt, created_at, updated_at, review_status) VALUES (?, 1, ?, '', '', 'needs_review')").run(id, `Bank ${id}`);
    f.sqlite.prepare("INSERT INTO question_bank_options (bank_question_id, content, is_correct, position) VALUES (?, 'A', 1, 0), (?, 'B', 0, 1)").run(id, id);
  }
  const bank = await loadModule("../app/api/admin/question-bank/route.ts", { requireAdmin: async () => ({ db: f.db, user: { id: "admin" } }) });
  const bankRows = []; let cursor = null;
  do {
    const response = await bank.GET(new Request(`https://test/bank?courseId=1&limit=100${cursor ? `&cursor=${cursor}` : ""}`));
    assert.equal(response.status, 200);
    const page = await response.json(); bankRows.push(...page.questions); cursor = page.nextCursor;
  } while (cursor);
  assert.equal(bankRows.length, 300);
  assert.equal(new Set(bankRows.map((q) => q.id)).size, 300);
  f.resetMetrics();
  const ids = Array.from({ length: 300 }, (_, i) => 300 - i);
  const added = await mutate(f.adminQuizzes, "POST", { quizId: 4, action: "add-from-bank", bankQuestionIds: ids });
  assert.equal(added.status, 200); assert.equal((await added.json()).addedCount, 300);
  assert.ok(f.metrics.calls < 10, `${f.metrics.calls} calls`);
  const rows = f.sqlite.prepare("SELECT id, prompt, review_status FROM course_questions WHERE quiz_id = 4 ORDER BY position").all();
  assert.equal(rows.length, 300); assert.equal(rows[0].prompt, "Bank 300");
  assert.ok(rows.every(q => q.review_status === "needs_review"));
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM course_answer_options ao JOIN course_questions cq ON cq.id=ao.question_id WHERE cq.quiz_id=4").get().n, 600);
});

test("bulk bank add and question editing roll back old data on failed option writes", async (t) => {
  const f = await createFixture(t); f.login("admin");
  f.sqlite.exec("INSERT INTO question_bank_items(id,course_id,prompt,created_at,updated_at) VALUES(1,1,'Old','','')");
  f.sqlite.exec("INSERT INTO question_bank_options(bank_question_id,content,is_correct,position) VALUES(1,'A',1,0),(1,'B',0,1)");
  f.sqlite.exec("CREATE TRIGGER fail_option BEFORE INSERT ON course_answer_options BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  assert.equal((await mutate(f.adminQuizzes, "POST", { quizId: 4, action: "add-from-bank", bankQuestionIds: [1] })).status, 500);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM course_questions WHERE quiz_id=4").get().n, 0);
  f.sqlite.exec("DROP TRIGGER fail_option");
  const id = addReviewQuestion(f);
  f.sqlite.prepare("UPDATE course_questions SET bank_question_id=1 WHERE id=?").run(id);
  const before = f.sqlite.prepare("SELECT * FROM course_questions WHERE id=?").get(id);
  f.sqlite.exec("CREATE TRIGGER fail_option BEFORE INSERT ON course_answer_options BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  const updated = await mutate(f.adminQuizzes, "PATCH", { quizId: 4, questionId: id, action: "question", prompt: "New", options: ["New A", "New B"], answers: [1] });
  assert.equal(updated.status, 500);
  assert.deepEqual(f.sqlite.prepare("SELECT * FROM course_questions WHERE id=?").get(id), before);
  assert.equal(f.sqlite.prepare("SELECT prompt FROM question_bank_items WHERE id=1").get().prompt, "Old");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM course_answer_options WHERE question_id=?").get(id).n, 2);
});

test("import batch replacement is atomic, replayable, and cannot retire an existing quiz on an empty import", async (t) => {
  const f = await createFixture(t); f.login("admin");
  f.sqlite.exec("INSERT INTO documents(id,course_id,object_key,name,size,content_type,created_at) VALUES('doc',1,'synthetic','Synthetic',1,'application/pdf','')");
  f.sqlite.exec("INSERT INTO quiz_import_jobs(id,course_id,document_id,quiz_id,created_by,created_at,updated_at) VALUES('job',1,'doc',4,'admin','','')");
  const imports = await loadModule("../app/api/admin/quiz-imports/route.ts", { requireAdmin: async () => ({ db: f.db, user: { id: "admin" } }) });
  const payload = { jobId: "job", offset: 0, questions: [{ prompt: "Original", chapterTitle: "Chapter", options: [{ content: "A", isCorrect: true }, { content: "B", isCorrect: false }], reviewStatus: "ready", confidence: 100 }] };
  assert.equal((await mutate(imports, "PATCH", payload)).status, 200);
  const before = f.sqlite.prepare("SELECT * FROM course_questions WHERE quiz_id=4").all();
  f.sqlite.exec("CREATE TRIGGER fail_import BEFORE INSERT ON course_answer_options BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
  const changed = { ...payload, questions: [{ ...payload.questions[0], prompt: "Replacement" }] };
  assert.equal((await mutate(imports, "PATCH", changed)).status, 500);
  assert.deepEqual(f.sqlite.prepare("SELECT * FROM course_questions WHERE quiz_id=4").all(), before);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM question_bank_options").get().n, 2);
  f.sqlite.exec("DROP TRIGGER fail_import");
  assert.equal((await mutate(imports, "PATCH", changed)).status, 200);
  assert.equal((await mutate(imports, "PATCH", changed)).status, 200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM course_questions WHERE quiz_id=4").get().n, 1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM question_bank_items").get().n, 1);
  // An empty replacement job must not archive/delete the valid old import.
  f.sqlite.exec("INSERT INTO course_quizzes(id,course_id,title,created_at,updated_at,source_document_id,is_archived) VALUES(5,1,'Empty','','','doc',1)");
  f.sqlite.exec("INSERT INTO quiz_import_jobs(id,course_id,document_id,quiz_id,created_by,created_at,updated_at) VALUES('empty',1,'doc',5,'admin','','')");
  f.sqlite.exec("UPDATE course_quizzes SET source_document_id='doc', kind='full', is_archived=0 WHERE id=4");
  const complete = await mutate(imports, "PATCH", { jobId: "empty", complete: true });
  assert.equal(complete.status, 422);
  assert.equal(f.sqlite.prepare("SELECT is_archived FROM course_quizzes WHERE id=4").get().is_archived, 0);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM question_bank_items").get().n, 1);
});

test("source explanations survive import, Admin approval, bank copies and learner study details", async (t) => {
  const f = await createFixture(t); f.login("admin");
  const { parseQuizLineFixtures } = await loadModule("../lib/pdf-quiz-parser.ts");
  const [question] = parseQuizLineFixtures([
    { text: "Question 1: Which transform matches the sequence?" },
    { text: "A. 1" }, { text: "B. 0" }, { text: "C. 2" }, { text: "D. -1" }, { text: "Đáp án A" },
    { text: "Giải thích: Với x[n] = δ[n], X(ω) = 1." },
    { text: "A. Đáp án này dùng định nghĩa biến đổi, không phải lựa chọn mới." },
  ]);
  assert.equal(question.options.length, 4);
  f.sqlite.exec("INSERT INTO documents(id,course_id,object_key,name,size,content_type,created_at) VALUES('explanations',1,'synthetic','Synthetic explanation PDF',1,'application/pdf','')");
  f.sqlite.exec("INSERT INTO quiz_import_jobs(id,course_id,document_id,quiz_id,created_by,created_at,updated_at) VALUES('explanation-job',1,'explanations',4,'admin','','')");
  const imports = await loadModule("../app/api/admin/quiz-imports/route.ts", { requireAdmin: async () => ({ db: f.db, user: { id: "admin" } }) });
  const response = await mutate(imports, "PATCH", {
    jobId: "explanation-job", offset: 0,
    questions: [{ ...question, confidence: 99, extractionSource: "ai" }],
  });
  assert.equal(response.status, 200);
  const stored = f.sqlite.prepare("SELECT id, explanation, review_status, bank_question_id FROM course_questions WHERE quiz_id = 4").get();
  assert.equal(stored.explanation, question.explanation);
  assert.equal(stored.review_status, "needs_review", "Adding an explanation must never bypass AI review");
  assert.equal(f.sqlite.prepare("SELECT explanation FROM question_bank_items WHERE id = ?").get(stored.bank_question_id).explanation, question.explanation);
  assert.equal((await mutate(f.adminQuizzes, "PATCH", { quizId: 4, action: "approve", questionId: stored.id })).status, 200);
  assert.equal((await mutate(f.adminQuizzes, "PATCH", { quizId: 4, action: "publish" })).status, 200);
  f.login("a");
  assert.equal((await get(f.details, "?quizId=4&mode=study")).quiz.questions[0].explanation, question.explanation);
  assert.equal((await get(f.details, "?quizId=4")).quiz.questions[0].explanation, question.explanation);
  f.login("admin");
  assert.equal((await mutate(f.adminQuizzes, "POST", { quizId: 2, action: "add-from-bank", bankQuestionIds: [stored.bank_question_id] })).status, 200);
  assert.equal(f.sqlite.prepare("SELECT explanation FROM course_questions WHERE quiz_id = 2").get().explanation, question.explanation);
});

test("attempt and draft cleanup commit together and duplicate answer indices cannot inflate scores", async (t) => {
  const f = await createFixture(t); f.login("b");
  f.sqlite.exec("UPDATE course_answer_options SET is_correct=1 WHERE question_id=1");
  f.sqlite.exec("INSERT INTO course_quiz_drafts(user_id,quiz_id,updated_at) VALUES('b',1,'')");
  const response = await mutate(f.attempts, "POST", { quizId: 1, answers: [{ questionId: 1, optionIndices: [0, 0] }] });
  assert.equal(response.status, 200); assert.equal((await response.json()).score, 0);
  f.sqlite.exec("INSERT INTO course_quiz_drafts(user_id,quiz_id,updated_at) VALUES('b',1,'')");
  f.sqlite.exec("CREATE TRIGGER fail_response BEFORE INSERT ON course_quiz_responses BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
  const before = f.sqlite.prepare("SELECT COUNT(*) n FROM course_quiz_attempts").get().n;
  assert.equal((await mutate(f.attempts, "POST", { quizId: 1, answers: [] })).status, 500);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM course_quiz_attempts").get().n, before);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM course_quiz_drafts WHERE user_id='b'").get().n, 1);
});

test("course access accepts 200 grants without exceeding the D1 binding cap", async (t) => {
  const f = await createFixture(t);
  for (let id=2; id<=200; id++) f.sqlite.prepare("INSERT INTO courses(id,code,title,created_at,updated_at) VALUES(?,?,'Course','','')").run(id, `C${id}`);
  const access = await loadModule("../app/api/admin/course-access/route.ts", { requireAdmin: async () => ({ db: f.db, user: { id: "admin" } }) });
  const response = await mutate(access, "PUT", { userId: "a", revision: 0, access: Array.from({ length: 200 }, (_, i) => ({ courseId: i+1 })) });
  assert.equal(response.status, 200);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM enrollments WHERE user_id='a'").get().n, 200);
});

test("learner credential update and session revocation are atomic", async (t) => {
  const f = await createFixture(t);
  f.sqlite.exec("INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at) VALUES('s','a','synthetic','9999','')");
  const users = await loadSourceModule(new URL("../app/api/admin/users/route.ts", import.meta.url), {
    requireAdmin: async () => ({ db: f.db, user: { id: "admin" } }),
  }, { "@/db/password": { hashPassword: async () => ({ hash: "synthetic-hash", salt: "synthetic-salt" }) } });
  f.sqlite.exec("CREATE TRIGGER fail_revoke BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
  const payload = { userId: "a", action: "reset-password" };
  assert.equal((await mutate(users, "PATCH", payload)).status, 500);
  const unchanged = f.sqlite.prepare("SELECT username, display_name, password_hash FROM users WHERE id='a'").get();
  assert.equal(unchanged.username, "a"); assert.equal(unchanged.display_name, "a"); assert.equal(unchanged.password_hash, null);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM sessions").get().n, 1);
  f.sqlite.exec("DROP TRIGGER fail_revoke");
  assert.equal((await mutate(users, "PATCH", payload)).status, 200);
  assert.equal(f.sqlite.prepare("SELECT username FROM users WHERE id='a'").get().username, "a");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM sessions").get().n, 0);
});
