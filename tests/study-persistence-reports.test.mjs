import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";
import { d1Fixture } from "./helpers/d1-fixture.mjs";

const study = await loadModule(new URL("../app/lib/quiz-study.ts", import.meta.url));
const persistence = await loadModule(new URL("../app/lib/study-progress.ts", import.meta.url), {}, { "./quiz-study": study });
const { createStudyState, reduceStudy } = study;
const { studyVersions, studySnapshot, readStudySnapshot, restoreStudy } = persistence;
const draftSave = await loadModule(new URL("../app/lib/draft-save.ts", import.meta.url));
const { createStudySession } = await loadModule(new URL("../app/lib/study-session.ts", import.meta.url), {}, {
  "./draft-save": draftSave, "./quiz-study": study, "./study-progress": persistence,
});
const questions = [
  { id: 1, prompt: "First", options: ["Yes", "No"], answers: [0], explanation: "Source" },
  { id: 2, prompt: "Multiple", options: ["A", "B", "C"], answers: [0, 2], explanation: "Source" },
  { id: 3, prompt: "Last", options: ["Yes", "No"], answers: [1], explanation: "Source" },
];
const choose = (questionId, optionIndex) => ({ type: "choose", questionId, optionIndex });
const move = (index) => ({ type: "move", index });
const apply = (state, ...actions) => actions.reduce((current, action) => reduceStudy(current, action, questions), state);
const snapshot = (state) => studySnapshot(state, studyVersions(questions));

test("study roundtrip preserves checked feedback, unconfirmed multiple selections, navigation and first choices", () => {
  const state = apply(createStudyState(questions), choose(1, 1), move(1), choose(2, 2));
  const serialized = JSON.parse(JSON.stringify(snapshot(state)));
  assert.deepEqual(restoreStudy(readStudySnapshot(serialized), questions), { state, changed: false });
  serialized.responses[0].push("unexpected correctness");
  assert.equal(readStudySnapshot(serialized), null);
});

test("study retry and completed rounds survive reopening without inflating first-round correctness", () => {
  const first = apply(createStudyState(questions), choose(1, 1), move(1), choose(2, 0), choose(2, 2), { type: "check", questionId: 2 }, move(2), choose(3, 1), { type: "finish" });
  assert.deepEqual(restoreStudy(snapshot(first), questions).state, first);
  const retry = apply(first, { type: "retry" }, choose(1, 0));
  const restored = restoreStudy(snapshot(retry), questions).state;
  assert.deepEqual(restored, retry);
  assert.equal(restored.responses[1].correct, true);
  assert.equal(restored.firstResponses[1].correct, false);
  assert.equal(restored.round, 2);
});

test("content revisions invalidate only changed questions, discard foreign IDs and regrade rather than trust saved scores", () => {
  const state = apply(createStudyState(questions), choose(1, 0), move(1), choose(2, 2), choose(2, 0), { type: "check", questionId: 2 });
  const saved = snapshot(state);
  const changed = [{ ...questions[0], answers: [1] }, questions[1], questions[2]];
  const restored = restoreStudy(saved, changed);
  assert.equal(restored.changed, true);
  assert.equal(restored.state.responses[1], undefined);
  assert.equal(restored.state.firstResponses[1], undefined);
  assert.deepEqual(restored.state.responses[2], state.responses[2]);
  assert.equal(restoreStudy(saved, questions.map((q) => ({ ...q, explanation: "Reworded explanation" }))).changed, false);
  const foreign = restoreStudy(saved, [questions[1]]);
  assert.deepEqual(foreign.state.questionIds, [2]);
  assert.equal(foreign.state.responses[1], undefined);
  assert.equal(foreign.state.firstResponses[1], undefined);
});

test("study wire validation rejects invalid tuples, excessive payloads, duplicate IDs and invalid navigation", () => {
  const valid = snapshot(apply(createStudyState(questions), choose(1, 0)));
  for (const value of [null, {}, { ...valid, version: 2 }, { ...valid, currentIndex: -1 }, { ...valid, round: 0 },
    { ...valid, responses: [[1, [0, 0], true]] }, { ...valid, responses: [[1, [8], true]] },
    { ...valid, responses: [[1, [], true]] }, { ...valid, questionIds: [1, 1] },
    { ...valid, responses: [[99, [0], true]] }, { ...valid, questionIds: Array(1501).fill(1) }]) assert.equal(readStudySnapshot(value), null);
});

function deviceStorage() {
  const items = new Map();
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}

test("study session checkpoints immediately, serializes saves with current revisions and skips unchanged writes", async () => {
  const storage = deviceStorage();
  const writes = [];
  let release;
  const session = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage,
    write: async (next, base) => { writes.push({ next, base }); if (writes.length === 1) await new Promise((resolve) => { release = resolve; }); return { revision: base + 1 }; },
  });
  await session.save(); assert.equal(writes.length, 0);
  session.dispatch(choose(1, 0));
  assert.equal(JSON.parse(storage.getItem("studyflow:study:v1:a:1")).snapshot.responses.length, 1, "Cache is written before waiting for a network/effect");
  const first = session.save(); await Promise.resolve();
  session.dispatch(move(1)); session.dispatch(choose(2, 2));
  const second = session.save(); release(); await Promise.all([first, second]);
  assert.deepEqual(writes.map((item) => item.base), [0, 1]);
  assert.equal(writes[1].next.currentIndex, 1);
  assert.equal(session.getSnapshot().status, "saved");
  await session.save(); assert.equal(writes.length, 2);
  session.dispatch(move(2)); session.dispatch(move(1));
  await session.save(); assert.equal(writes.length, 2, "Navigating away and back to a saved snapshot costs no request");
  assert.equal(session.getSnapshot().status, "saved");
  const cache = JSON.parse(storage.getItem("studyflow:study:v1:a:1"));
  assert.equal(cache.baseRevision, 2); assert.equal(cache.dirty, false);
});

test("offline progress recovers on the same account/device; conflicts and quota failures pause background retries", async () => {
  const storage = deviceStorage();
  const failed = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage, write: async () => { throw Error("Offline"); } });
  failed.dispatch(choose(1, 1)); assert.equal(await failed.save(), false);
  const recovered = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage, write: async () => ({ revision: 1 }) });
  assert.equal(recovered.getSnapshot().state.responses[1].correct, false);
  assert.equal(await recovered.save(), true);
  const other = createStudySession({ quiz: { id: 1, questions }, learnerId: "b", saved: null, storage, write: async () => ({ revision: 1 }) });
  assert.deepEqual(other.getSnapshot().state.responses, {});
  for (const code of ["DATABASE_DAILY_LIMIT", "STUDY_PROGRESS_CONFLICT"]) {
    let calls = 0;
    const session = createStudySession({ quiz: { id: 9, questions }, learnerId: "a", saved: null, storage,
      write: async () => { calls++; throw Object.assign(Error("Unavailable"), { code }); } });
    session.dispatch(choose(1, 0)); await session.save();
    session.dispatch(move(1)); await session.save(); await session.save();
    assert.equal(calls, 1);
    await session.retry(); assert.equal(calls, 2);
  }
});

test("a newer server version cannot silently discard an unsynced local checkpoint from a reload during a save", async () => {
  const storage = deviceStorage();
  const old = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage, write: async () => ({ revision: 1 }) });
  old.dispatch(choose(1, 0));
  const server = snapshot(old.getSnapshot().state);
  old.dispatch(move(1)); old.dispatch(choose(2, 2));
  const writes = [];
  const next = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: { snapshot: server, revision: 1, updatedAt: "now" }, storage,
    write: async (saved, base) => { writes.push({ saved, base }); return { revision: 2 }; } });
  assert.equal(next.getSnapshot().recoveryAvailable, true);
  assert.equal(await next.save(), false);
  assert.equal(writes.length, 0);
  next.chooseRecovery(true);
  assert.equal(next.getSnapshot().state.currentIndex, 1);
  assert.deepEqual(next.getSnapshot().state.responses[2].selected, [2]);
  await next.save(); assert.equal(writes[0].base, 1);
  assert.equal(next.getSnapshot().status, "saved");
});

test("blocked local storage remains visible while server progress can still save", async () => {
  const session = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null,
    storage: { getItem: () => null, setItem() { throw Error("Storage quota"); } }, write: async () => ({ revision: 1 }) });
  session.dispatch(choose(1, 0));
  assert.match(session.getSnapshot().localError, /không lưu được/);
  assert.equal(await session.save(), true);
  assert.equal(session.getSnapshot().status, "saved");
});

test("a server-normalized snapshot reopens without a redundant write or false conflict", async () => {
  const source = snapshot(apply(createStudyState(questions), choose(1, 0), move(1), choose(2, 2)));
  const normalized = readStudySnapshot(JSON.parse(JSON.stringify(source)));
  assert.equal(JSON.stringify(normalized), JSON.stringify(source), "Wire normalization preserves stable checkpoint serialization");
  let writes = 0;
  const session = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: { snapshot: normalized, revision: 1, updatedAt: "now" },
    storage: deviceStorage(), write: async () => { writes++; return { revision: 2 }; } });
  assert.equal(session.getSnapshot().status, "saved");
  await session.save();
  assert.equal(writes, 0);
});

async function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(await readFile(new URL("../scripts/local-schema.sql", import.meta.url), "utf8"));
  for (const user of ["admin", "a", "b"]) sqlite.prepare("INSERT INTO users(id,email,username,display_name,role,created_at,updated_at) VALUES(?,?,?,?,?,'','')")
    .run(user, `${user}@test.invalid`, user, user, user === "admin" ? "admin" : "learner");
  sqlite.exec("INSERT INTO courses(id,code,title,created_at,updated_at) VALUES(1,'C1','First','',''),(2,'C2','Other','',''); INSERT INTO enrollments(user_id,course_id,enrolled_at) VALUES('a',1,''),('b',1,'')");
  for (const [quizId, courseId, kind, status, owner] of [[1, 1, "manual", "published", "admin"], [2, 2, "manual", "published", "admin"], [3, 1, "practice", "published", "a"], [4, 1, "practice", "published", "b"], [5, 1, "manual", "draft", "admin"]]) {
    sqlite.prepare("INSERT INTO course_quizzes(id,course_id,title,kind,status,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,'','')").run(quizId, courseId, `Quiz ${quizId}`, kind, status, owner);
    sqlite.prepare("INSERT INTO course_questions(id,quiz_id,prompt,explanation,position) VALUES(?,?,?,'Original explanation',0)").run(quizId, quizId, `Question ${quizId}`);
    sqlite.prepare("INSERT INTO course_answer_options(question_id,content,is_correct,position) VALUES(?,'Correct',1,0),(?,'Incorrect',0,1)").run(quizId, quizId);
  }
  sqlite.exec("INSERT INTO question_bank_items(id,course_id,prompt,explanation,created_at,updated_at) VALUES(1,1,'Source','Source explanation','',''); INSERT INTO question_bank_options(bank_question_id,content,is_correct,position) VALUES(1,'Correct',1,0),(1,'Incorrect',0,1); UPDATE course_questions SET bank_question_id=1 WHERE id IN(1,3,4)");
  sqlite.exec("INSERT INTO course_quiz_attempts(id,user_id,quiz_id,score,total,submitted_at) VALUES('past','a',1,1,1,'2026-01-01')");
  const { db, metrics, resetMetrics } = d1Fixture(sqlite);
  let user = { id: "a", role: "learner", mustChangePassword: false };
  const auth = {
    requireReadyUser: async () => { if (!user) throw new Response(null, { status: 401 }); if (user.mustChangePassword) throw new Response(null, { status: 403 }); return { db, user }; },
    requireUser: async () => { if (!user) throw new Response(null, { status: 401 }); return { db, user }; },
    requireAdmin: async () => { if (!user || user.role !== "admin") throw new Response(null, { status: user ? 403 : 401 }); return { db, user }; },
  };
  const route = (path) => loadModule(new URL(`../${path}`, import.meta.url), auth, { "@/app/lib/study-progress": persistence });
  return { sqlite, db, metrics, resetMetrics,
    login(id, mustChangePassword = false) { user = id ? { id, role: id === "admin" ? "admin" : "learner", mustChangePassword } : null; },
    progress: await route("app/api/study-progress/route.ts"), reports: await route("app/api/question-reports/route.ts"),
    adminReports: await route("app/api/admin/question-reports/route.ts"), quiz: await route("app/api/quizzes/route.ts"),
    bootstrap: await route("app/api/bootstrap/route.ts"), edit: await route("app/api/admin/quizzes/route.ts"), practice: await route("app/api/learner/practice-quizzes/route.ts"),
    notifications: await route("app/api/notifications/read/route.ts"),
  };
}
const req = (query = "") => new Request(`http://studyflow.test/api${query}`);
const mutate = (route, method, body) => route[method](new Request("http://studyflow.test/api", { method, body: JSON.stringify(body) }));
const saveBody = (baseRevision = 0) => ({ quizId: 1, baseRevision, snapshot: snapshot(apply(createStudyState(questions), choose(1, 0))) });
const send = (f, extra = {}) => mutate(f.reports, "POST", { quizId: 1, questionId: 1, reason: "wrong_answer", details: "Please check the source answer", ...extra });
const getJson = async (route, query) => { const response = await route.GET(req(query)); assert.equal(response.status, 200); return response.json(); };

test("server study progress survives logout/relogin, stays account-scoped and never touches exam history or drafts", async (t) => {
  const f = await fixture(t);
  f.sqlite.exec("INSERT INTO course_quiz_drafts(user_id,quiz_id,answers_json,updated_at) VALUES('a',1,'{\"1\":[1]}','unchanged')");
  const baseline = f.sqlite.prepare("SELECT * FROM course_quiz_drafts").all();
  assert.equal((await getJson(f.progress, "?quizId=1")).progress, null);
  const put = await mutate(f.progress, "PUT", { ...saveBody(), userId: "b" });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).revision, 1);
  f.login(null);
  assert.equal((await f.progress.GET(req("?quizId=1"))).status, 401);
  f.login("b");
  assert.equal((await getJson(f.progress, "?quizId=1")).progress, null);
  f.login("a");
  const restored = (await getJson(f.progress, "?quizId=1")).progress;
  assert.deepEqual(restored.snapshot, saveBody().snapshot);
  assert.deepEqual(f.sqlite.prepare("SELECT * FROM course_quiz_drafts").all(), baseline);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM course_quiz_attempts").get().n, 1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM user_notification_reads").get().n, 0);
});

test("study checkpoints reject stale tabs, invalid snapshots and revoked/private quiz access", async (t) => {
  const f = await fixture(t);
  assert.equal((await mutate(f.progress, "PUT", saveBody())).status, 200);
  assert.equal((await mutate(f.progress, "PUT", saveBody())).status, 409);
  assert.equal((await mutate(f.progress, "PUT", saveBody(1))).status, 200);
  assert.equal((await mutate(f.progress, "PUT", saveBody(1))).status, 409);
  for (const quizId of [2, 4, 5, 999]) {
    assert.equal((await f.progress.GET(req(`?quizId=${quizId}`))).status, 404);
    assert.equal((await mutate(f.progress, "PUT", { ...saveBody(), quizId })).status, 404);
  }
  assert.equal((await mutate(f.progress, "PUT", { ...saveBody(), quizId: 3 })).status, 200);
  for (const snapshot of [null, {}, { ...saveBody().snapshot, currentIndex: 999 }]) assert.equal((await mutate(f.progress, "PUT", { ...saveBody(), snapshot })).status, 400);
  f.sqlite.exec("UPDATE enrollments SET expires_at='2000' WHERE user_id='a'");
  assert.equal((await f.progress.GET(req("?quizId=1"))).status, 404);
  f.login("admin");
  assert.equal((await mutate(f.progress, "PUT", saveBody())).status, 403);
});

test("large study checkpoints have constant query count without reading question/option rows", async (t) => {
  const f = await fixture(t);
  const largeQuestions = Array.from({ length: 506 }, (_, i) => ({ ...questions[0], id: i + 1 }));
  const state = createStudyState(largeQuestions);
  const large = studySnapshot(state, studyVersions(largeQuestions));
  f.resetMetrics();
  assert.equal((await mutate(f.progress, "PUT", { ...saveBody(), snapshot: large })).status, 200);
  assert.equal(f.metrics.calls, 2);
  assert.ok(f.metrics.statements.every((sql) => !/course_answer_options|course_questions\b/.test(sql)), "No N-question scan per autosave");
});

test("reports are idempotent, protect learner access and never reveal the answer-key snapshot", async (t) => {
  const f = await fixture(t);
  const first = await send(f); assert.equal(first.status, 200);
  const result = await first.json();
  assert.equal(result.report.status, "open");
  assert.equal(result.snapshot, undefined);
  assert.equal(result.report.snapshotJson, undefined);
  assert.equal(result.report.answers, undefined);
  const duplicate = await (await send(f, { details: "Changed duplicate" })).json();
  assert.equal(duplicate.alreadyReported, true);
  assert.equal(duplicate.report.details, "Please check the source answer");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM course_question_reports").get().n, 1);
  for (const [quizId, questionId] of [[1, 3], [2, 2], [4, 4], [5, 5]]) assert.equal((await send(f, { quizId, questionId })).status, 404);
  assert.equal((await send(f, { reason: "other", details: "" })).status, 400);
  assert.equal((await send(f, { details: "x".repeat(2001) })).status, 400);
  f.login("a", true);
  assert.equal((await send(f)).status, 403);
  f.login("admin");
  assert.equal((await send(f)).status, 403);
});

test("private practice reports reach canonical Admin review, preserve history and keep existing study sessions available", async (t) => {
  const f = await fixture(t);
  // Distinct, randomized order in the learner's actual private quiz.
  f.sqlite.exec("UPDATE course_answer_options SET position = 10 - position WHERE question_id=3");
  assert.equal((await send(f, { quizId: 3, questionId: 3, reason: "explanation" })).status, 200);
  const seen = await getJson(f.quiz, "?quizId=3&mode=study");
  assert.equal(seen.quiz.questions[0].myReport.status, "open");
  assert.equal(seen.quiz.questions[0].openReportCount, 1);
  assert.equal((await mutate(f.practice, "POST", { courseId: 1, questionCount: 1 })).status, 422);
  f.login("admin");
  const source = (await getJson(f.quiz, "?quizId=1")).quiz;
  assert.equal(source.questions[0].reviewStatus, "needs_review");
  assert.equal(source.importWarningCount, 1);
  const bootstrap = await getJson(f.bootstrap, "?section=courses");
  assert.equal(bootstrap.questionReportCount, 1);
  assert.equal(bootstrap.courses.find((c) => c.id === 1).quizzes.find((q) => q.id === 1).importWarningCount, 1);
  const queue = await getJson(f.adminReports, "?quizId=1");
  assert.equal(queue.reports.length, 1);
  assert.equal(queue.reports[0].editQuizId, 1);
  assert.deepEqual(queue.reports[0].snapshot.options.map((o) => o.content), ["Incorrect", "Correct"]);
  assert.equal(f.sqlite.prepare("SELECT review_status FROM course_questions WHERE id=1").get().review_status, "ready", "Reports are separate review work, not changes to historical question content");
  assert.equal((await mutate(f.edit, "PATCH", { quizId: 1, action: "publish" })).status, 409);
  assert.equal((await mutate(f.edit, "PATCH", { quizId: 1, action: "approve", questionId: 1 })).status, 409);
  assert.equal(f.sqlite.prepare("SELECT score FROM course_quiz_attempts WHERE id='past'").get().score, 1);
});

test("only Admin resolves reports, outstanding sibling reports retain review state and stale reviews cannot close reopened reports", async (t) => {
  const f = await fixture(t);
  await send(f);
  f.login("b"); await send(f);
  assert.equal((await f.adminReports.GET(req())).status, 403);
  f.login("admin");
  const list = await getJson(f.adminReports, "");
  assert.equal(list.reports.length, 2);
  const report = list.reports[0];
  const resolution = { id: report.id, expectedRevision: report.revision };
  assert.equal((await mutate(f.adminReports, "PATCH", { ...resolution, expectedRevision: 0 })).status, 400);
  assert.equal((await mutate(f.adminReports, "PATCH", resolution)).status, 200);
  assert.equal((await mutate(f.adminReports, "PATCH", resolution)).status, 409);
  assert.equal((await getJson(f.quiz, "?quizId=1")).quiz.questions[0].reviewStatus, "needs_review");
  const remaining = (await getJson(f.adminReports, "")).reports[0];
  assert.equal((await mutate(f.adminReports, "PATCH", { ...resolution, id: remaining.id, expectedRevision: remaining.revision })).status, 200);
  assert.equal((await getJson(f.quiz, "?quizId=1")).quiz.questions[0].reviewStatus, "ready");
  f.login(report.learnerUsername);
  const own = (await getJson(f.quiz, "?quizId=1")).quiz.questions[0].myReport;
  assert.equal(own.status, "resolved");
  assert.equal(own.resolutionNote, "");
  assert.equal((await send(f)).status, 200);
  f.login("admin");
  assert.equal((await mutate(f.adminReports, "PATCH", resolution)).status, 409, "Same-millisecond reopen still has a distinct revision");
});

test("report lists paginate without leaking the queue to learners; new tables cascade through indexed foreign keys", async (t) => {
  const f = await fixture(t);
  f.login("admin");
  for (let i = 0; i < 22; i++) {
    const id = `learner-${i}`;
    f.sqlite.prepare("INSERT INTO users(id,email,display_name,created_at,updated_at) VALUES(?,?,?,'','')").run(id, `${id}@test.invalid`, id);
    f.sqlite.prepare("INSERT INTO course_question_reports(id,question_id,bank_question_id,user_id,reason,snapshot_json,created_at,updated_at) VALUES(?,1,1,?,'unclear','{}','','same')").run(`report-${String(i).padStart(3, "0")}`, id);
  }
  const first = await getJson(f.adminReports, "");
  assert.equal(first.reports.length, 20);
  const second = await getJson(f.adminReports, `?cursor=${encodeURIComponent(first.nextCursor)}`);
  assert.equal(second.reports.length, 2);
  assert.equal(new Set([...first.reports, ...second.reports].map((r) => r.id)).size, 22);
  assert.equal(second.nextCursor, null);
  f.sqlite.exec("DELETE FROM course_quizzes WHERE id=1");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM course_question_reports").get().n, 0);
});

test("report notifications retain read state, while a reopened report has a new unread identity", async (t) => {
  const f = await fixture(t);
  await send(f); f.login("admin");
  const before = await getJson(f.bootstrap, "?section=courses");
  assert.match(before.questionReportNotificationId, /^admin-report-/);
  assert.equal((await mutate(f.notifications, "PATCH", { notificationIds: [before.questionReportNotificationId] })).status, 200);
  assert.ok((await getJson(f.bootstrap, "?section=courses")).readNotificationIds.includes(before.questionReportNotificationId));
  const report = (await getJson(f.adminReports, "")).reports[0];
  await mutate(f.adminReports, "PATCH", { id: report.id, expectedRevision: report.revision, resolutionNote: "Đã đối chiếu nguồn." });
  f.login("a"); await send(f); f.login("admin");
  const after = await getJson(f.bootstrap, "?section=courses");
  assert.notEqual(after.questionReportNotificationId, before.questionReportNotificationId);
  assert.equal(after.readNotificationIds.includes(after.questionReportNotificationId), false);
});

test("report lookups use indexed question/bank probes instead of scanning all open reports for each choice", async (t) => {
  const f = await fixture(t);
  await send(f); f.login("admin"); f.resetMetrics();
  await getJson(f.quiz, "?quizId=1");
  const query = f.metrics.statements.find((sql) => sql.includes("AS openReportCount"));
  const plan = f.sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all("admin", 1).map((row) => row.detail).join("\n");
  assert.match(plan, /SEARCH r USING.*idx_question_reports_question_user/);
  assert.match(plan, /SEARCH r USING.*idx_question_reports_bank_status/);
  assert.doesNotMatch(plan, /SCAN r\b/);
});

test("the pending migration adds both isolated features without changing existing accounts, attempts or exam drafts", async (t) => {
  const f = await fixture(t);
  f.sqlite.exec("DROP TABLE course_question_reports; DROP TABLE course_study_progress");
  const users = f.sqlite.prepare("SELECT * FROM users").all();
  const attempts = f.sqlite.prepare("SELECT * FROM course_quiz_attempts").all();
  const migration = await readFile(new URL("../drizzle/0015_study_progress_question_reports.sql", import.meta.url), "utf8");
  f.sqlite.exec(migration); f.sqlite.exec(migration);
  assert.deepEqual(f.sqlite.prepare("SELECT * FROM users").all(), users);
  assert.deepEqual(f.sqlite.prepare("SELECT * FROM course_quiz_attempts").all(), attempts);
  assert.equal(f.sqlite.prepare("PRAGMA foreign_key_check").all().length, 0);
});

test("save and confirm resolves direct and bank-linked reports with the question and refreshes queue/badges", async (t) => {
  const f = await fixture(t);
  await send(f);
  f.login('b'); await send(f);
  f.login('a'); await send(f, { quizId: 3, questionId: 3 });
  await send(f, { quizId: 5, questionId: 5 }); // inaccessible draft, not a report
  f.sqlite.exec("INSERT INTO course_question_reports(id,question_id,user_id,reason,snapshot_json,created_at,updated_at) VALUES('unrelated',5,'a','unclear','{}','',''); DELETE FROM course_quiz_attempts WHERE quiz_id=1; UPDATE course_questions SET review_status='needs_review' WHERE id=1");
  f.login('admin');
  const response = await mutate(f.edit, 'PATCH', { quizId: 1, action: 'question', questionId: 1, prompt: 'Corrected question', options: ['Yes','No'], answers: [0], explanation: 'Corrected explanation' });
  assert.equal(response.status, 200);
  assert.equal((await getJson(f.adminReports, '?quizId=1')).reports.length, 0);
  const closed = (await getJson(f.adminReports, '?status=resolved&quizId=1')).reports;
  assert.equal(closed.length, 3);
  assert.ok(closed.every(r => r.resolutionNote === '' && r.revision === 2));
  assert.equal(f.sqlite.prepare("SELECT resolved_by FROM course_question_reports WHERE question_id=3").get().resolved_by, 'admin');
  assert.equal(f.sqlite.prepare("SELECT status FROM course_question_reports WHERE id='unrelated'").get().status, 'open');
  const quiz = (await getJson(f.quiz, '?quizId=1')).quiz;
  assert.equal(quiz.questions[0].reviewStatus, 'ready');
  assert.equal(quiz.questions[0].openReportCount, 0);
  assert.equal((await getJson(f.bootstrap, '?section=courses')).questionReportCount, 1);
  f.login('a');
  assert.equal((await getJson(f.quiz, '?quizId=3&mode=study')).quiz.questions[0].myReport.status, 'resolved');
});

test("single and bulk review resolve reports only for valid approved questions", async (t) => {
  const f = await fixture(t);
  await send(f);
  f.sqlite.exec("DELETE FROM course_quiz_attempts WHERE quiz_id=1");
  f.login('admin');
  assert.equal((await mutate(f.edit, 'PATCH', { quizId: 1, action: 'approve', questionId: 1 })).status, 200);
  assert.equal((await getJson(f.adminReports, '')).reports.length, 0);
  f.login('a'); await send(f);
  f.sqlite.exec("INSERT INTO course_questions(id,quiz_id,prompt,position) VALUES(6,1,'Incomplete',1); INSERT INTO course_question_reports(id,question_id,user_id,reason,snapshot_json,created_at,updated_at) VALUES('invalid',6,'a','missing_content','{}','','')");
  f.login('admin');
  const response = await mutate(f.edit, 'PATCH', { quizId: 1, action: 'approve-many', questionIds: [1,6] });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.approvedIds, [1]);
  assert.equal(result.rejected[0].id, 6);
  assert.deepEqual((await getJson(f.adminReports, '')).reports.map(r => r.id), ['invalid']);
  assert.equal((await mutate(f.edit, 'PATCH', { quizId: 1, action: 'publish' })).status, 409);
});

test("failed question save rolls back question, bank, options and report resolution together", async (t) => {
  const f = await fixture(t);
  await send(f);
  f.sqlite.exec("DELETE FROM course_quiz_attempts WHERE quiz_id=1; CREATE TRIGGER fail_save BEFORE UPDATE ON course_quizzes BEGIN SELECT RAISE(ABORT,'injected failure'); END");
  f.login('admin');
  const response = await mutate(f.edit, 'PATCH', { quizId: 1, action: 'question', questionId: 1, prompt: 'Must roll back', options: ['New','Other'], answers: [1] });
  assert.equal(response.status, 500);
  assert.equal(f.sqlite.prepare('SELECT prompt FROM course_questions WHERE id=1').get().prompt, 'Question 1');
  assert.equal(f.sqlite.prepare('SELECT prompt FROM question_bank_items WHERE id=1').get().prompt, 'Source');
  assert.equal(f.sqlite.prepare('SELECT content FROM course_answer_options WHERE question_id=1 ORDER BY position LIMIT 1').get().content, 'Correct');
  assert.equal(f.sqlite.prepare('SELECT status,revision FROM course_question_reports').get().status, 'open');
  assert.equal(f.sqlite.prepare('SELECT revision FROM course_question_reports').get().revision, 1);
});

test("review cannot close a concurrently reopened report or a new report arriving during the save", async (t) => {
  const f = await fixture(t);
  await send(f);
  f.sqlite.exec('DELETE FROM course_quiz_attempts WHERE quiz_id=1');
  const batch = f.db.batch.bind(f.db);
  f.db.batch = async (statements) => {
    f.sqlite.exec("UPDATE course_question_reports SET revision=revision+2 WHERE user_id='a'; INSERT INTO course_question_reports(id,question_id,bank_question_id,user_id,reason,snapshot_json,created_at,updated_at) VALUES('arrived',1,1,'b','unclear','{}','','')");
    return batch(statements);
  };
  f.login('admin');
  assert.equal((await mutate(f.edit, 'PATCH', { quizId: 1, action: 'question', questionId: 1, prompt: 'Reviewed', options: ['Yes','No'], answers: [0] })).status, 200);
  assert.equal((await getJson(f.adminReports, '')).reports.length, 2);
  assert.equal((await getJson(f.quiz, '?quizId=1')).quiz.questions[0].reviewStatus, 'needs_review');
});

test("synchronized review uses indexed report probes rather than scanning all open reports", async (t) => {
  const f = await fixture(t);
  await send(f);
  f.sqlite.exec('DELETE FROM course_quiz_attempts WHERE quiz_id=1');
  f.login('admin'); f.resetMetrics();
  assert.equal((await mutate(f.edit, 'PATCH', { quizId: 1, action: 'approve', questionId: 1 })).status, 200);
  const capture = f.metrics.statements.find(sql => sql.includes('SELECT r.id, r.revision'));
  const update = f.metrics.statements.find(sql => sql.includes("UPDATE course_question_reports SET status = 'resolved'"));
  const capturePlan = f.sqlite.prepare('EXPLAIN QUERY PLAN '+capture).all(1,'[1]',1,'[1]').map(r => r.detail).join('\n');
  const updatePlan = f.sqlite.prepare('EXPLAIN QUERY PLAN '+update).all('admin','now','[{"id":"example","revision":1}]').map(r => r.detail).join('\n');
  assert.match(capturePlan, /SEARCH r USING INDEX idx_question_reports_question_user/);
  assert.match(capturePlan, /SEARCH r USING INDEX idx_question_reports_bank_status/);
  assert.doesNotMatch(capturePlan+'\n'+updatePlan, /SCAN (?:r|course_question_reports)\b|idx_question_reports_status_updated/);
  assert.match(updatePlan, /SEARCH course_question_reports USING INTEGER PRIMARY KEY/);
});
