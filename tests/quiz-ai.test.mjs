import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const extraction = await loadModule(new URL("../lib/quiz-extraction.ts", import.meta.url));
const { AiError } = await loadModule(new URL("../lib/ai.ts", import.meta.url));
const aiErrors = await loadModule(new URL("../lib/ai-errors.ts", import.meta.url), {}, { "@/lib/ai": { AiError } });
const claude = { provider: "claude", apiKey: "test-key", model: "test-model", backups: [] };
const { validateAiExtraction, mergeAiQuestions, planAiBatches } = extraction;
const candidate = (overrides = {}) => ({ sourcePage: 2, sourceNumber: 7, chapterTitle: "Chapter", prompt: "Original wording?", options: [{ label: "A", content: "One" }, { label: "B", content: "Two" }], correctLabels: ["B"], answerEvidence: "B. Two is underlined", explanation: "Giữ nguyên lời giải tiếng Việt: x[n] = δ[n].\nA. Đây là nhận xét trong lời giải, không phải lựa chọn mới.", ...overrides });

test("AI answers need source evidence and every extracted question requires Admin review", () => {
  const withEvidence = validateAiExtraction({ questions: [candidate()], warnings: [] }, [2]);
  assert.deepEqual(withEvidence.questions[0].correctIndices, [1]);
  assert.equal(withEvidence.questions[0].reviewStatus, "needs_review");
  assert.equal(withEvidence.questions[0].extractionSource, "ai");
  const noEvidence = validateAiExtraction({ questions: [candidate({ answerEvidence: "" })] }, [2]);
  assert.deepEqual(noEvidence.questions[0].correctIndices, []);
  assert.ok(noEvidence.questions[0].options.every(option => !option.isCorrect));
});

test("AI schema validation rejects foreign pages, bad labels, duplicate questions and invalid answers", () => {
  for (const item of [candidate({ sourcePage: 99 }), candidate({ prompt: "" }), candidate({ correctLabels: ["C"] }), candidate({ options: [{ label: "A", content: "One" }, { label: "A", content: "Two" }] })]) {
    assert.throws(() => validateAiExtraction({ questions: [item] }, [2]));
  }
  assert.throws(() => validateAiExtraction({ questions: [candidate(), candidate()] }, [2]));
});

test("AI extraction preserves source explanations verbatim and rejects missing, invalid or truncated explanations", () => {
  const input = candidate();
  const parsed = validateAiExtraction({ questions: [input] }, [2]).questions[0];
  assert.equal(parsed.explanation, input.explanation);
  assert.equal(parsed.reviewStatus, "needs_review");
  assert.ok(extraction.extractionSchema.properties.questions.items.required.includes("explanation"));
  for (const explanation of [undefined, null, 42, {}, "x".repeat(12001)]) {
    assert.throws(() => validateAiExtraction({ questions: [candidate({ explanation })] }, [2]), /giải thích/);
  }
  const empty = validateAiExtraction({ questions: [candidate({ explanation: "" })] }, [2]).questions[0];
  assert.equal(empty.explanation, "", "Never invent an explanation when the source has none");
  const noKey = validateAiExtraction({ questions: [candidate({ answerEvidence: "" })] }, [2]).questions[0];
  assert.equal(noKey.explanation, input.explanation);
  assert.deepEqual(noKey.correctIndices, [], "An explanation alone is not answer-key evidence");
});

test("AI merge retains a parser explanation when AI cannot read it and uses a supplied source explanation when available", () => {
  const incoming = validateAiExtraction({ questions: [candidate({ explanation: "" })] }, [2]).questions;
  const original = { ...incoming[0], explanation: "Original source explanation", extractionSource: "parser", reviewStatus: "needs_review" };
  assert.equal(mergeAiQuestions([original], incoming, [2]).questions[0].explanation, original.explanation);
  const complete = validateAiExtraction({ questions: [candidate()] }, [2]).questions;
  assert.equal(mergeAiQuestions([original], complete, [2]).questions[0].explanation, candidate().explanation);
  assert.equal(mergeAiQuestions([{ ...original, reviewStatus: "ready" }], complete, [2]).questions[0].explanation, original.explanation);
});

test("hybrid merge preserves reliable parser questions, replaces uncertain ones and adds missing questions once", () => {
  const incoming = validateAiExtraction({ questions: [candidate()] }, [2]).questions;
  const reliable = { ...incoming[0], reviewStatus: "ready", extractionSource: "parser", prompt: "Reliable source" };
  assert.equal(mergeAiQuestions([reliable], incoming, [2]).questions[0].prompt, "Reliable source");
  const uncertain = { ...reliable, reviewStatus: "needs_review" };
  assert.equal(mergeAiQuestions([uncertain], incoming, [2]).questions[0].prompt, "Original wording?");
  const added = mergeAiQuestions([], incoming, [2]);
  assert.equal(added.questions.length, 1);
  assert.equal(mergeAiQuestions(added.questions, incoming, [2]).questions.length, 1);
  assert.equal(mergeAiQuestions([], incoming, [3]).questions.length, 0);
});

test("fallback planning includes empty/scanned pages and adjacent context with at most three pages per batch", () => {
  const pages = Array.from({ length: 7 }, (_, index) => ({ pageNumber: index + 1, text: "text", questionCount: 0, issues: [2, 3, 7].includes(index + 1) ? ["scan"] : [] }));
  const batches = planAiBatches(pages);
  assert.deepEqual(batches.map(batch => batch.targets), [[2, 3], [7]]);
  assert.deepEqual(batches.map(batch => batch.pages.map(page => page.pageNumber)), [[1, 2, 3], [6, 7]]);
  assert.ok(batches.every(batch => batch.pages.length <= 3));
});

async function fixture(t, { missingKey = false, badOutput = false, unauthorized = false, failure = null } = {}) {
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec(await readFile(new URL("../scripts/local-schema.sql", import.meta.url), "utf8"));
  const now = new Date().toISOString();
  sqlite.prepare("INSERT INTO users(id,email,display_name,role,created_at,updated_at) VALUES('admin','a@test','Admin','admin',?,?)").run(now, now);
  sqlite.prepare("INSERT INTO courses(id,code,title,created_by,created_at,updated_at) VALUES(1,'C1','Course','admin',?,?)").run(now, now);
  sqlite.prepare("INSERT INTO documents(id,course_id,object_key,name,size,content_type,created_at) VALUES('pdf',1,'pdf','File.pdf',1,'application/pdf',?)").run(now);
  const db = { prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async first() { return sqlite.prepare(sql).get(...values) ?? null; }, async run() { return sqlite.prepare(sql).run(...values); } }; } };
  let calls = 0;
  const route = await loadModule(new URL("../app/api/admin/ai/extract-quiz/route.ts", import.meta.url), {
    requireAdmin: async () => { if (unauthorized) throw Response.json({ error: "Forbidden" }, { status: 403 }); return { db, user: { id: "admin" } }; },
  }, {
    "@/lib/quiz-extraction": extraction,
    "@/lib/ai-errors": aiErrors,
    "@/db/runtime": { getAiConfig: () => missingKey ? null : claude },
    "@/lib/ai": { AiError, askAi: async (config, request) => {
      calls++; assert.equal(config, claude); assert.match(request.system, /never.*SOLVE|not.*SOLVE/i);
      assert.match(request.system, /transcribe ONLY the explanation printed/);
      assert.equal(request.schema, extraction.extractionSchema); assert.equal(request.effort, "low");
      assert.deepEqual(request.parts.map((part) => Object.keys(part)[0]), ["text", "jpegBase64"]);
      if (failure) throw failure;
      return { data: { questions: [candidate(badOutput ? { sourcePage: 99 } : {})], warnings: [] }, model: "test-model", inputTokens: 100, outputTokens: 50 };
    } },
  });
  const payload = { courseId: 1, documentId: "pdf", pages: [{ pageNumber: 2, text: "Question 7", imageBase64: "/9j/" + "A".repeat(24) }] };
  const post = (body = payload) => route.POST(new Request("http://studyflow.test/api/admin/ai/extract-quiz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { post, payload, sqlite, calls: () => calls };
}

test("AI route validates ownership, rejects bad input and protects Admin authorization", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.post({ ...f.payload, courseId: 2 })).status, 404);
  assert.equal((await f.post(null)).status, 400);
  assert.equal((await f.post({ ...f.payload, pages: [...f.payload.pages, ...f.payload.pages] })).status, 400);
  assert.equal(f.calls(), 0);
  const denied = await fixture(t, { unauthorized: true });
  assert.equal((await denied.post()).status, 403);
});

test("completed AI batches are cached with token counts and reused without another provider call", async (t) => {
  const f = await fixture(t);
  const first = await f.post(); assert.equal(first.status, 200);
  const initial = await first.json(); assert.equal(initial.cached, false); assert.equal(initial.inputTokens, 100);
  assert.equal(initial.questions[0].reviewStatus, "needs_review");
  assert.equal(initial.questions[0].explanation, candidate().explanation);
  const second = await f.post(); assert.equal(second.status, 200); assert.equal((await second.json()).cached, true);
  assert.equal(f.calls(), 1);
  const stored = f.sqlite.prepare("SELECT status, input_tokens, output_tokens FROM quiz_import_ai_batches").get();
  assert.deepEqual({ ...stored }, { status: "completed", input_tokens: 100, output_tokens: 50 });
});

test("explanation extraction uses a new cache version instead of returning old empty-explanation batches", async (t) => {
  const f = await fixture(t);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ version: 2, documentId: "pdf", model: "test-model", pages: f.payload.pages })));
  const oldId = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const oldResult = { questions: [{ ...candidate(), explanation: "" }], warnings: [], model: "test-model", inputTokens: 1, outputTokens: 1 };
  f.sqlite.prepare("INSERT INTO quiz_import_ai_batches (id, document_id, course_id, requested_by, status, pages_json, model, result_json, created_at, updated_at) VALUES (?, 'pdf', 1, 'admin', 'completed', '[2]', 'test-model', ?, '', '')")
    .run(oldId, JSON.stringify(oldResult));
  const response = await f.post();
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.cached, false);
  assert.notEqual(payload.batchId, oldId);
  assert.equal(payload.questions[0].explanation, candidate().explanation);
  assert.equal(f.calls(), 1);
  assert.equal((await (await f.post()).json()).cached, true);
  assert.equal(f.calls(), 1);
});

test("missing credentials and invalid model output keep imports recoverable", async (t) => {
  const missing = await fixture(t, { missingKey: true });
  assert.equal((await missing.post()).status, 503); assert.equal(missing.calls(), 0);
  const invalid = await fixture(t, { badOutput: true });
  assert.equal((await invalid.post()).status, 502);
  assert.equal(invalid.sqlite.prepare("SELECT status FROM quiz_import_ai_batches").get().status, "failed");
  assert.equal((await invalid.post()).status, 502); assert.equal(invalid.calls(), 2);
});

test("an in-flight batch is not called twice and a stale claim can be retried", async (t) => {
  const f = await fixture(t);
  const initial = await (await f.post()).json();
  f.sqlite.prepare("UPDATE quiz_import_ai_batches SET status = 'processing', updated_at = ? WHERE id = ?").run(new Date().toISOString(), initial.batchId);
  assert.equal((await f.post()).status, 202); assert.equal(f.calls(), 1);
  f.sqlite.prepare("UPDATE quiz_import_ai_batches SET updated_at = ? WHERE id = ?").run(new Date(Date.now() - 200000).toISOString(), initial.batchId);
  assert.equal((await f.post()).status, 200); assert.equal(f.calls(), 2);
});

const httpError = (status, message = "Provider") => Object.assign(Error(message), { status });

test("AI extraction failures say what to do and can be retried", async (t) => {
  for (const [failure, expected, pattern] of [
    [httpError(429), 429, /hạn mức/], [httpError(403), 503, /API key/], [httpError(404), 502, /AI_MODEL/], [httpError(529), 502, /quá tải/],
    [httpError(400, "Your credit balance is too low to access the Anthropic API."), 503, /hết tiền/],
    [new AiError("timeout"), 502, /thời gian/], [new AiError("truncated"), 502, /phạm vi trang nhỏ hơn/], [new AiError("refused"), 422, /từ chối/],
  ]) {
    const f = await fixture(t, { failure });
    const response = await f.post();
    assert.equal(response.status, expected);
    assert.match((await response.json()).error, pattern);
    assert.equal(f.sqlite.prepare("SELECT status FROM quiz_import_ai_batches").get().status, "failed");
  }
});

test("new AI migration applies to the existing schema without re-adding old columns", async (t) => {
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec(await readFile(new URL("../scripts/local-schema.sql", import.meta.url), "utf8"));
  sqlite.exec("DROP TABLE quiz_import_ai_batches");
  sqlite.exec(await readFile(new URL("../drizzle/0011_violet_vapor.sql", import.meta.url), "utf8"));
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM quiz_import_ai_batches").get().n, 0);
  assert.ok(sqlite.prepare("PRAGMA table_info(course_quiz_responses)").all().some(column => column.name === "selected_options_json"));
});

async function solveFixture({ reply, missingKey = false, denied = false } = {}) {
  const calls = [];
  const route = await loadModule(new URL("../app/api/admin/ai/solve-question/route.ts", import.meta.url), {
    requireAdmin: async () => { if (denied) throw Response.json({ error: "Forbidden" }, { status: 403 }); },
  }, {
    "@/lib/ai-errors": aiErrors,
    "@/db/runtime": { getAiConfig: () => missingKey ? null : claude },
    "@/lib/ai": { AiError, askAi: async (config, request) => { calls.push(request); if (reply instanceof Error) throw reply; return { data: reply, model: "test-model", inputTokens: 1, outputTokens: 1 }; } },
  });
  return { calls, post: (body = { prompt: "1 + 1 = ?", options: ["2", "3"] }) => route.POST(new Request("http://test/solve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })) };
}
const solution = { canSolve: true, correctIndices: [0], explanation: "Một cộng một bằng hai." };

test("AI solve validates inputs and access before contacting the provider", async () => {
  const f = await solveFixture({ reply: solution });
  for (const body of [null, {}, { prompt: "", options: ["2", "3"] }, { prompt: "Q", options: ["One"] }, { prompt: "Q", options: ["A", ""] }]) assert.equal((await f.post(body)).status, 400);
  assert.equal(f.calls.length, 0);
  assert.equal((await (await solveFixture({ denied: true })).post()).status, 403);
  const missing = await (await solveFixture({ missingKey: true })).post();
  assert.equal(missing.status, 503); assert.match((await missing.json()).error, /ANTHROPIC_API_KEY.*GEMINI_API_KEY/);
});

test("AI solve lets the model think and returns a suggestion only", async () => {
  const f = await solveFixture({ reply: { ...solution, correctIndices: [0, 0] } });
  const response = await f.post(); assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { correctIndices: [0], explanation: solution.explanation, model: "test-model" });
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].effort, "high");
  assert.deepEqual(JSON.parse(f.calls[0].parts[0].text), { question: "1 + 1 = ?", options: [{ index: 0, content: "2" }, { index: 1, content: "3" }] });
});

test("AI solve rejects malformed or out-of-range answers and reports insufficient context", async () => {
  for (const reply of [{ ...solution, correctIndices: [0.5] }, { ...solution, correctIndices: ["0"] }, { ...solution, correctIndices: [2] }, { ...solution, correctIndices: [] }, { ...solution, explanation: 4 }, null]) {
    assert.equal((await (await solveFixture({ reply })).post()).status, 502);
  }
  // A guess alongside "cannot solve" is not offered as an answer.
  for (const correctIndices of [[], [1]]) {
    const response = await (await solveFixture({ reply: { canSolve: false, correctIndices, explanation: "Thiếu hình minh họa." } })).post();
    assert.equal(response.status, 422); assert.match((await response.json()).error, /Thiếu hình/);
  }
});

test("provider errors are told apart without exposing provider data", async () => {
  const secret = "private-key-and-source-content";
  for (const [error, code] of [
    [httpError(400, JSON.stringify({ error: { details: [{ reason: "API_KEY_INVALID" }], message: secret } })), "AI_AUTH_CONFIGURATION"],
    [httpError(401, secret), "AI_AUTH_CONFIGURATION"],
    [httpError(400, `User location is not supported for the API use. ${secret}`), "AI_PROVIDER_REGION"],
    [httpError(403, `User location is not supported for the API use. ${secret}`), "AI_PROVIDER_REGION"],
    [httpError(400, secret), "AI_MODEL_CONFIGURATION"],
    [new AiError("refused"), "AI_REFUSED"],
  ]) {
    for (const operation of ["solve", "extract"]) assert.doesNotMatch(JSON.stringify(aiErrors.aiProviderFailure(error, operation)), new RegExp(secret));
    const response = await (await solveFixture({ reply: error })).post(), body = await response.json();
    assert.equal(body.code, code); assert.ok(response.status >= 422);
  }
});

test("one key is the whole AI setup; Claude comes first and AI_MODEL is optional", async () => {
  const env = {};
  const { getAiConfig } = await loadModule(new URL("../db/runtime.ts", import.meta.url), {}, { "cloudflare:workers": { env } });
  assert.equal(getAiConfig(), null);
  env.GEMINI_API_KEY = " g-key \n"; env.GEMINI_BASE_URL = "https://legacy.example.invalid"; env.GEMINI_SOLVE_MODEL = "gemini-3.1-flash-lite";
  assert.deepEqual(getAiConfig(), { provider: "gemini", apiKey: "g-key", model: "gemini-4-hydrogen", backups: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] }, "old settings are ignored");
  env.AI_MODEL = "claude-sonnet-5-6";
  assert.equal(getAiConfig().model, "gemini-4-hydrogen", "a model without a key cannot be chosen");
  env.ANTHROPIC_API_KEY = "c-key";
  assert.deepEqual(getAiConfig(), { provider: "claude", apiKey: "c-key", model: "claude-sonnet-5-6", backups: [] });
  env.AI_MODEL = " "; assert.equal(getAiConfig().model, "claude-opus-5-6");
  env.AI_MODEL = "gemini-3.5-flash-lite"; assert.deepEqual(getAiConfig().backups, ["gemini-3.1-flash-lite"], "a model is not its own backup");
  env.AI_MODEL = "gemini-4-carbon"; assert.deepEqual(getAiConfig(), { provider: "gemini", apiKey: "g-key", model: "gemini-4-carbon", backups: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] });
});
