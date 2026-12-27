import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { d1Fixture } from "./d1-fixture.mjs";
import { moduleLoader } from "./load-module.mjs";

const schema = readFileSync(new URL("../../scripts/local-schema.sql", import.meta.url), "utf8");
const shared = moduleLoader(null, { "./runtime": {}, "@/db/runtime": {} });
export const password = shared("db/password.ts");

/**
 * The real API routes with real sessions on an empty database. Only Cloudflare's
 * bindings (D1, R2, secrets) are replaced, so access rules are tested as deployed.
 */
export function createApp(t, { google = null } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(schema);
  const { db, metrics, resetMetrics } = d1Fixture(sqlite);
  const files = new Map();
  const runtime = {
    getDatabase: () => db,
    getGoogleCredentials: () => google,
    getDocumentBucket: () => ({
      put: async (key, value) => { files.set(key, await new Response(value).arrayBuffer()); },
      get: async (key, { range } = {}) => files.has(key) ? { arrayBuffer: async () => files.get(key).slice(0, range?.length) } : null,
      delete: async (key) => { files.delete(key); },
    }),
  };
  const load = moduleLoader(null, { "@/db/runtime": runtime, "./runtime": runtime, "@google/genai": {} });
  const run = (sql, ...values) => sqlite.prepare(sql).run(...values);
  const all = (sql, ...values) => sqlite.prepare(sql).all(...values).map((row) => ({ ...row }));
  const one = (sql, ...values) => all(sql, ...values)[0];
  const value = (sql, ...values) => { const row = one(sql, ...values); return row && Object.values(row)[0]; };

  async function call(method, path, body, headers = {}) {
    const url = new URL(path, "http://localhost"), file = `app${url.pathname}/route.ts`;
    if (!existsSync(new URL(`../../${file}`, import.meta.url))) throw new Error(`No route: ${file}`);
    const handler = load(file)[method];
    if (!handler) throw new Error(`No ${method} in ${file}`);
    const response = await handler(new Request(url, { method, headers, ...(body === undefined ? {} : { body: typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body) }) }));
    const text = await response.clone().text();
    let data = null; try { data = JSON.parse(text); } catch { /* redirects and files */ }
    return { status: response.status, body: data, headers: response.headers, response };
  }
  const client = (headers = {}) => Object.fromEntries(["GET", "POST", "PUT", "PATCH", "DELETE"].map((method) => [method.toLowerCase(), (path, body, extra) => call(method, path, body, { ...headers, ...extra })]));

  /** Create an approved person (or the given variation) and return a client signed in as them. */
  async function person(id, { role = "learner", approval = "approved", active = 1, mustChange = 0, secret } = {}) {
    const saved = secret ? await password.hashPassword(secret) : { hash: null, salt: null };
    run(`INSERT INTO users (id, email, username, display_name, role, password_hash, password_salt, must_change_password, is_active, approval, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-01-01', '2026-01-01')`, id, `${id}@test.invalid`, id, `Name ${id}`, role, saved.hash, saved.salt, mustChange, active, approval);
    return { id, ...client({ cookie: await session(id) }) };
  }
  async function session(id) {
    const token = crypto.randomUUID();
    run("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, '2999-01-01', '2026-01-01')", crypto.randomUUID(), id, await password.hashSessionToken(token));
    return `studyflow_session=${token}`;
  }

  return { sqlite, db, metrics, resetMetrics, files, load, run, all, one, value, person, session, client, anonymous: client() };
}

/** A course with one quiz made through the API, exactly as the screens do it. */
export async function courseWithQuiz(owner, { questions = 2, sharing = "private", userIds, publish = sharing !== "private" } = {}) {
  const { body: { courseId } } = await owner.post("/api/library/content", { entity: "course", title: "Giải phẫu" });
  const { body: { quizId } } = await owner.post("/api/library/content", { entity: "quiz", courseId, title: "Chương 1" });
  const questionIds = [];
  for (let index = 0; index < questions; index++) questionIds.push((await owner.post("/api/library/quizzes", { action: "add", quizId, ...question(index) })).body.questionId);
  if (publish) await owner.patch("/api/library/quizzes", { action: "publish", quizId });
  if (sharing !== "private") await owner.put("/api/library/sharing", { courseId, sharing, userIds });
  return { courseId, quizId, questionIds };
}
/** Send a PDF the way the browser does: the file itself is the request body. */
export function uploadPdf(person, courseId, content = "%PDF-1.4", { name = "a.pdf", type = "application/pdf", size } = {}) {
  const bytes = new TextEncoder().encode(content);
  return person.post(`/api/upload?${new URLSearchParams({ courseId, name })}`, bytes, { "content-type": type, "content-length": String(size ?? bytes.length) });
}
export const question = (index = 0, extra = {}) => ({ prompt: `Câu ${index + 1}`, options: ["Đúng", "Sai", "Khác"], answers: [0], explanation: `Vì ${index + 1}`, chapterTitle: "Chương 1", ...extra });
