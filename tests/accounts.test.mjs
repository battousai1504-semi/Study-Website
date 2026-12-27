import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { courseWithQuiz, createApp } from "./helpers/app.mjs";

const signup = (extra = {}) => ({ displayName: "Bạn Mới", username: "banmoi", password: "MatKhau123", note: "Lớp Y2", ...extra });
const login = (app, username, password) => app.anonymous.post("/api/auth/login", { username, password });

test("sign-up waits for approval; the account works only after the site owner approves it", async (t) => {
  const app = createApp(t), admin = await app.person("chuweb", { role: "admin" });
  assert.deepEqual((await app.anonymous.post("/api/auth/register", signup())).body, { ok: true, status: "pending" });
  const waiting = await login(app, "banmoi", "MatKhau123");
  assert.deepEqual([waiting.status, waiting.body.code, waiting.headers.get("set-cookie")], [403, "ACCOUNT_PENDING", null]);
  assert.equal((await login(app, "banmoi", "SaiMatKhau1")).status, 401, "the waiting state is told only to who knows the password");
  assert.equal((await admin.get("/api/bootstrap")).body.pendingMemberCount, 1);

  const member = (await admin.get("/api/admin/users")).body.members[0];
  assert.deepEqual([member.approval, member.requestNote, member.username], ["pending", "Lớp Y2", "banmoi"]);
  assert.equal((await admin.patch("/api/admin/users", { userId: member.id, action: "approve" })).status, 200);
  const session = (await login(app, "banmoi", "MatKhau123")).headers.get("set-cookie").split(";")[0];
  const friend = app.client({ cookie: session });
  assert.equal((await friend.get("/api/bootstrap")).body.user.mustChangePassword, false);
  assert.equal((await courseWithQuiz(friend)).questionIds.length, 2, "friends create their own courses");
});

test("rejected and locked accounts cannot sign in, and a session opened earlier stops working", async (t) => {
  const app = createApp(t), admin = await app.person("chuweb", { role: "admin" });
  await app.anonymous.post("/api/auth/register", signup());
  const id = app.value("SELECT id FROM users WHERE username = 'banmoi'");
  const cookie = await app.session(id);
  assert.equal((await app.client({ cookie }).get("/api/bootstrap")).status, 401, "a pending account has no usable session");
  await admin.patch("/api/admin/users", { userId: id, action: "reject" });
  assert.equal((await login(app, "banmoi", "MatKhau123")).body.code, "ACCOUNT_REJECTED");
  await admin.patch("/api/admin/users", { userId: id, action: "approve" });
  assert.equal((await app.client({ cookie }).get("/api/bootstrap")).status, 200);
  await admin.patch("/api/admin/users", { userId: id, action: "set-active", isActive: false });
  assert.equal((await login(app, "banmoi", "MatKhau123")).body.code, "ACCOUNT_LOCKED");
  assert.equal((await app.client({ cookie }).get("/api/bootstrap")).body.code, "ACCOUNT_LOCKED");
});

test("sign-up cannot choose a role, take a name in use or flood the waiting list", async (t) => {
  const app = createApp(t); await app.person("dacos");
  await app.anonymous.post("/api/auth/register", signup({ role: "admin", approval: "approved" }));
  assert.deepEqual(app.one("SELECT role, approval FROM users WHERE username = 'banmoi'"), { role: "learner", approval: "pending" });
  assert.equal((await app.anonymous.post("/api/auth/register", signup({ username: "DaCoS" }))).status, 409);
  for (const bad of [{ username: "a b" }, { password: "ngan" }, { displayName: "x" }]) assert.equal((await app.anonymous.post("/api/auth/register", signup(bad))).status, 400);
  const statuses = [];
  for (let index = 0; index < 5; index++) statuses.push((await app.anonymous.post("/api/auth/register", signup({ username: `nguoi${index}` }))).status);
  assert.equal(statuses.at(-1), 429);
  for (let index = 0; index < 60; index++) app.run("INSERT INTO users (id, email, username, display_name, role, approval, created_at, updated_at) VALUES (?, ?, ?, 'x', 'learner', 'pending', '', '')", `p${index}`, `p${index}@test`, `pend${index}`);
  app.run("DELETE FROM login_rate_limits");
  assert.equal((await app.anonymous.post("/api/auth/register", signup({ username: "saucung" }))).status, 429);
});

test("only the site owner manages accounts; the list holds last study time and quiz count, never results", async (t) => {
  const app = createApp(t), admin = await app.person("chuweb", { role: "admin" }), friend = await app.person("ban-a");
  for (const [method, path] of [["get", "/api/admin/users"], ["post", "/api/admin/users"], ["patch", "/api/admin/users"], ["delete", "/api/admin/users"], ["get", "/api/admin/audit"]]) {
    assert.equal((await friend[method](path, method === "get" ? undefined : {})).status, 403, `${method} ${path}`);
    assert.equal((await app.anonymous[method](path, method === "get" ? undefined : {})).status, 401);
  }
  const { quizId, questionIds } = await courseWithQuiz(friend);
  await friend.post("/api/quiz-attempts", { quizId, answers: [{ questionId: questionIds[0], optionIndices: [0] }] });
  const member = (await admin.get("/api/admin/users")).body.members[0];
  assert.equal(member.attemptCount, 1); assert.ok(member.lastStudyAt);
  assert.ok(!Object.keys(member).some((key) => /score|answer|course|quiz|hash|salt|sub/i.test(key)), Object.keys(member).join());
});

test("temporary passwords are strong, shown once, never cached or logged, and must be changed", async (t) => {
  const app = createApp(t), admin = await app.person("chuweb", { role: "admin" });
  const made = await admin.post("/api/admin/users", { displayName: "Bạn A", username: "ban.a" });
  assert.match(made.headers.get("cache-control"), /no-store/);
  const signed = await login(app, "ban.a", made.body.temporaryPassword);
  assert.equal(signed.body.user.mustChangePassword, true);
  const old = app.client({ cookie: signed.headers.get("set-cookie").split(";")[0] });
  assert.equal((await old.post("/api/library/content", { entity: "course", title: "x" })).status, 403);

  const other = app.client({ cookie: await app.session(made.body.userId) });
  assert.equal((await old.post("/api/auth/change-password", { currentPassword: made.body.temporaryPassword, newPassword: "MatKhauMoi9" })).status, 200);
  assert.equal((await old.get("/api/bootstrap")).status, 200, "the tab that changed it stays signed in");
  assert.equal((await other.get("/api/bootstrap")).status, 401, "other devices are signed out");

  const reset = await admin.patch("/api/admin/users", { userId: made.body.userId, action: "reset-password" });
  assert.notEqual(reset.body.temporaryPassword, made.body.temporaryPassword);
  assert.equal((await old.get("/api/bootstrap")).status, 401);
  assert.equal((await login(app, "ban.a", "MatKhauMoi9")).status, 401);
  assert.ok(!JSON.stringify(app.all("SELECT * FROM admin_audit_events")).includes(reset.body.temporaryPassword));
});

test("an account with study history or content is locked instead of deleted", async (t) => {
  const app = createApp(t), admin = await app.person("chuweb", { role: "admin" }), maker = await app.person("co-khoa");
  await app.person("trong"); await courseWithQuiz(maker);
  assert.equal((await admin.delete("/api/admin/users", { userId: "co-khoa" })).status, 409);
  assert.equal((await admin.delete("/api/admin/users", { userId: "chuweb" })).status, 409);
  assert.equal((await admin.delete("/api/admin/users", { userId: "trong" })).status, 200);
  assert.deepEqual(app.all("SELECT id FROM users ORDER BY id").map((row) => row.id), ["chuweb", "co-khoa"]);
});

test("login limits persist, count unknown names and do not create unbounded buckets for one address", async (t) => {
  const app = createApp(t); await app.person("ban-a", { secret: "MatKhau123" });
  const statuses = [];
  for (let index = 0; index < 12; index++) statuses.push((await login(app, "ban-a", "SaiMatKhau1")).status);
  assert.deepEqual([statuses[0], statuses.at(-1)], [401, 429]);
  assert.equal((await login(app, "ban-a", "MatKhau123")).status, 429, "the right password does not bypass the limit");
  assert.equal(app.value("SELECT COUNT(*) FROM sessions WHERE created_at != '2026-01-01'"), 0);
  for (let index = 0; index < 60; index++) await login(app, `khong-co-${index}`, "x");
  assert.ok(app.value("SELECT COUNT(*) FROM login_rate_limits") < 60);
});

test("signing in correctly is not counted: a class behind one address does not lock itself out", async (t) => {
  const app = createApp(t); await app.person("ban-a", { secret: "MatKhau123" });
  for (let index = 0; index < 45; index++) assert.equal((await login(app, "ban-a", "MatKhau123")).status, 200, `sign-in ${index + 1}`);
  for (let index = 0; index < 9; index++) await login(app, "ban-a", "SaiMatKhau1");
  assert.equal((await login(app, "ban-a", "MatKhau123")).status, 200, "nine mistakes and then the right password");
});

test("guesses against one account from many addresses are stopped, and other accounts still work", async (t) => {
  const app = createApp(t); await app.person("ban-a", { secret: "MatKhau123" }); await app.person("ban-b", { secret: "MatKhau123" });
  const statuses = [];
  for (let index = 0; index < 60; index++) statuses.push((await app.client({ "cf-connecting-ip": `203.0.113.${index}` }).post("/api/auth/login", { username: "ban-a", password: "SaiMatKhau1" })).status);
  assert.deepEqual([statuses[49], statuses[50]], [401, 429]);
  assert.equal((await login(app, "ban-b", "MatKhau123")).status, 200);
});

test("the current password cannot be guessed from a signed-in computer either", async (t) => {
  const app = createApp(t), friend = await app.person("ban-a", { secret: "MatKhau123" }), change = (currentPassword) => friend.post("/api/auth/change-password", { currentPassword, newPassword: "MatKhauMoi9" });
  const statuses = [];
  for (let index = 0; index < 11; index++) statuses.push((await change("SaiMatKhau1")).status);
  assert.deepEqual([statuses[0], statuses.at(-1)], [400, 429]);
  assert.equal((await change("MatKhau123")).status, 429);
  app.run("DELETE FROM login_rate_limits"); assert.equal((await change("MatKhau123")).status, 200);
});

test("broken JSON is the sender's mistake, not a server failure", async (t) => {
  const app = createApp(t), admin = await app.person("chuweb", { role: "admin", secret: "MatKhau123" });
  for (const [method, path] of [["post", "/api/auth/change-password"], ["post", "/api/library/quiz-imports"], ["patch", "/api/library/quiz-imports"], ["delete", "/api/library/quiz-imports"], ["post", "/api/admin/flashcards"], ["post", "/api/learner/flashcards"]]) {
    assert.equal((await admin[method](path, "{hỏng")).status, 400, `${method} ${path}`);
  }
});

// ── Google ────────────────────────────────────────────────
const google = { clientId: "client-id", clientSecret: "client-secret" };
async function startGoogle(app) {
  const start = await app.anonymous.get("/api/auth/google/start");
  const target = new URL(start.headers.get("location"));
  return { target, state: target.searchParams.get("state"), nonce: target.searchParams.get("nonce"), cookie: start.headers.get("set-cookie").split(";")[0] };
}
function fakeGoogle(t, claims) {
  const original = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, init) => { sent.push({ url: String(url), body: String(init.body) }); return Response.json({ id_token: `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s` }); };
  t.after(() => { globalThis.fetch = original; });
  return sent;
}
const claims = (nonce, extra = {}) => ({ iss: "https://accounts.google.com", aud: "client-id", exp: Date.now() / 1000 + 600, nonce, sub: "g-1", email: "Ban.Moi@gmail.com", email_verified: true, name: "Bạn Mới", ...extra });
const finish = (app, flow, state = flow.state) => app.client({ cookie: flow.cookie }).get(`/api/auth/google/callback?code=abc&state=${state}`);
const outcome = (response) => new URL(response.headers.get("location")).searchParams.get("auth");

test("Google sign-in is offered only when configured, and starts with state, nonce and PKCE", async (t) => {
  const off = createApp(t);
  assert.deepEqual((await off.anonymous.get("/api/auth/register")).body, { google: false });
  assert.equal(outcome(await off.anonymous.get("/api/auth/google/start")), "google_off");
  const app = createApp(t, { google });
  assert.deepEqual((await app.anonymous.get("/api/auth/register")).body, { google: true });
  const { target, cookie, state, nonce } = await startGoogle(app);
  assert.equal(target.origin, "https://accounts.google.com");
  assert.equal(target.searchParams.get("redirect_uri"), "http://localhost/api/auth/google/callback");
  assert.equal(target.searchParams.get("code_challenge_method"), "S256");
  assert.ok(state.length > 30 && nonce.length > 30 && cookie.includes(state));
  assert.ok(!target.href.includes("client-secret"));
});

test("a first Google sign-in creates a waiting account; after approval the same Google account signs in", async (t) => {
  const app = createApp(t, { google }), admin = await app.person("chuweb", { role: "admin" });
  let flow = await startGoogle(app); const sent = fakeGoogle(t, claims(flow.nonce));
  let done = await finish(app, flow);
  assert.equal(outcome(done), "pending"); assert.ok(!done.headers.get("set-cookie").includes("studyflow_session"));
  assert.equal(sent[0].url, "https://oauth2.googleapis.com/token"); assert.match(sent[0].body, /code_verifier=/);
  const member = app.one("SELECT id, username, email, approval, role FROM users WHERE google_sub = 'g-1'");
  assert.deepEqual({ ...member, id: 0 }, { id: 0, username: "ban.moi", email: "ban.moi@gmail.com", approval: "pending", role: "learner" });

  await admin.patch("/api/admin/users", { userId: member.id, action: "approve" });
  flow = await startGoogle(app); fakeGoogle(t, claims(flow.nonce));
  done = await finish(app, flow);
  assert.equal(outcome(done), null); assert.match(done.headers.get("set-cookie"), /studyflow_session=[^;]+/);
  assert.equal(app.value("SELECT COUNT(*) FROM users WHERE google_sub = 'g-1'"), 1);
});

test("forged, replayed or mismatched Google answers create nothing", async (t) => {
  const app = createApp(t, { google });
  const flow = await startGoogle(app);
  fakeGoogle(t, claims(flow.nonce));
  assert.equal(outcome(await finish(app, flow, "khac")), "google_failed");
  assert.equal(outcome(await app.anonymous.get(`/api/auth/google/callback?code=abc&state=${flow.state}`)), "google_failed", "another browser has no cookie");
  assert.equal(outcome(await app.anonymous.get("/api/auth/google/callback?error=access_denied")), "google_cancelled");
  t.mock.method(console, "error", () => {});
  for (const bad of [{ nonce: "khac" }, { aud: "other" }, { iss: "https://evil.example" }, { exp: 1 }, { email_verified: false }]) {
    fakeGoogle(t, claims(flow.nonce, bad));
    assert.equal(outcome(await finish(app, flow)), "google_failed", JSON.stringify(bad));
  }
  assert.equal(app.value("SELECT COUNT(*) FROM users"), 0);
});

test("a Google e-mail equal to an existing account never takes that account over", async (t) => {
  const app = createApp(t, { google });
  await app.person("ban.moi"); app.run("UPDATE users SET email = 'ban.moi@gmail.com'");
  const flow = await startGoogle(app); fakeGoogle(t, claims(flow.nonce));
  const done = await finish(app, flow);
  assert.notEqual(outcome(done), null); assert.ok(!done.headers.get("set-cookie").includes("studyflow_session"));
  assert.equal(app.value("SELECT google_sub FROM users WHERE id = 'ban.moi'"), null);
});

test("audit events are paged and filterable for the site owner", async (t) => {
  const app = createApp(t), admin = await app.person("chuweb", { role: "admin" });
  for (let index = 0; index < 60; index++) app.run("INSERT INTO admin_audit_events (actor_id, action, entity_type, entity_id, created_at) VALUES ('chuweb', ?, ?, '1', ?)", index % 2 ? "course.create" : "learner.lock", index % 2 ? "course" : "learner", `2026-01-01T00:00:${String(index).padStart(2, "0")}`);
  const first = (await admin.get("/api/admin/audit?action=course")).body;
  assert.ok(first.events.length > 0 && first.events.length <= 50 && first.events.every((event) => event.action.startsWith("course.")));
});

test("no secret reaches the source: Google and Gemini credentials come only from the environment", async () => {
  const source = await readFile(new URL("../db/runtime.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /AIza[\w-]{20,}|GOCSPX-[\w-]{10,}/);
});

test("login limits never store the plain username or IP address", async (t) => {
  const app = createApp(t), visitor = app.client({ "cf-connecting-ip": "203.0.113.77" });
  assert.equal((await visitor.post("/api/auth/login", { username: "nguyenvana", password: "SaiMatKhau1" })).status, 401);
  const keys = app.all("SELECT key FROM login_rate_limits").map((row) => row.key);
  assert.ok(keys.length > 0, "a wrong password is counted");
  assert.ok(keys.every((key) => !key.includes("203.0.113.77") && !key.includes("nguyenvana")), keys.join());
});
