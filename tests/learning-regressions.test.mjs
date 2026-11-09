import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { loadModule as loadSourceModule } from "./helpers/load-module.mjs";

const loadModule = (relativePath, auth) => loadSourceModule(new URL(relativePath, import.meta.url), auth);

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

  const db = {
    prepare(sql) {
      let bindings = [];
      return {
        bind(...values) { bindings = values; return this; },
        async first() { return sqlite.prepare(sql).get(...bindings) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...bindings) }; },
        async run() { return sqlite.prepare(sql).run(...bindings); },
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = await Promise.all(statements.map((statement) => statement.run()));
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  let user;
  const requireUser = async () => ({ db, user });
  const auth = { requireUser, requireReadyUser: requireUser, requireAdmin: requireUser };
  return {
    sqlite,
    login(id) { user = { id, role: id === "admin" ? "admin" : "learner", mustChangePassword: false }; },
    bootstrap: await loadModule("../app/api/bootstrap/route.ts", auth),
    details: await loadModule("../app/api/quizzes/route.ts", auth),
    attempts: await loadModule("../app/api/quiz-attempts/route.ts", auth),
    adminQuizzes: await loadModule("../app/api/admin/quizzes/route.ts", auth),
  };
}

async function get(route, query = "") {
  const response = await route.GET(new Request(`http://studyflow.test/api${query}`));
  assert.equal(response.status, 200);
  return response.json();
}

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
