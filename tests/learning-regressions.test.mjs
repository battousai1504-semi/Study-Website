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
  sqlite.prepare("INSERT INTO courses (id, code, title, created_by, sharing, created_at, updated_at) VALUES (1, 'C1', 'Course', 'admin', 'selected', ?, ?)").run(now, now);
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
    adminQuizzes: await loadModule("../app/api/library/quizzes/route.ts", auth),
    reloadBootstrap: () => loadModule("../app/api/bootstrap/route.ts", auth),
  };
}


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

