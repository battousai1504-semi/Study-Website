import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const extraction = await loadModule(new URL("../lib/quiz-extraction.ts", import.meta.url));
const aiErrors = await loadModule(new URL("../lib/ai-errors.ts", import.meta.url));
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

async function fixture(t, { missingKey = false, badOutput = false, unauthorized = false, providerStatus = 0 } = {}) {
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec(await readFile(new URL("../scripts/local-schema.sql", import.meta.url), "utf8"));
  const now = new Date().toISOString();
  sqlite.prepare("INSERT INTO users(id,email,display_name,role,created_at,updated_at) VALUES('admin','a@test','Admin','admin',?,?)").run(now, now);
  sqlite.prepare("INSERT INTO courses(id,code,title,created_at,updated_at) VALUES(1,'C1','Course',?,?)").run(now, now);
  sqlite.prepare("INSERT INTO documents(id,course_id,object_key,name,size,content_type,created_at) VALUES('pdf',1,'pdf','File.pdf',1,'application/pdf',?)").run(now);
  const db = { prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async first() { return sqlite.prepare(sql).get(...values) ?? null; }, async run() { return sqlite.prepare(sql).run(...values); } }; } };
  let calls = 0;
  const route = await loadModule(new URL("../app/api/admin/ai/extract-quiz/route.ts", import.meta.url), {
    requireAdmin: async () => { if (unauthorized) throw Response.json({ error: "Forbidden" }, { status: 403 }); return { db, user: { id: "admin" } }; },
  }, {
    "@/lib/quiz-extraction": extraction,
    "@/lib/ai-errors": aiErrors,
    "@/db/runtime": { getGeminiApiKey() { if (missingKey) throw Error("Missing"); return "test-key"; }, getGeminiBaseUrl: () => undefined, getGeminiImportModel: () => "test-model" },
    "@google/genai": { GoogleGenAI: class { models = { generateContent: async (request) => {
      calls++; assert.equal(request.config.responseMimeType, "application/json"); assert.match(request.config.systemInstruction, /never.*SOLVE|not.*SOLVE/i);
      assert.match(request.config.systemInstruction, /transcribe ONLY the explanation printed/);
      if (providerStatus) throw Object.assign(new Error("Provider failure"), { status: providerStatus });
      return { text: JSON.stringify({ questions: [candidate(badOutput ? { sourcePage: 99 } : {})], warnings: [] }), usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } };
    } }; } },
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
  f.sqlite.prepare("UPDATE quiz_import_ai_batches SET updated_at = ? WHERE id = ?").run(new Date(Date.now() - 180000).toISOString(), initial.batchId);
  assert.equal((await f.post()).status, 200); assert.equal(f.calls(), 2);
});

test("provider quota, timeout, access and unavailable-model failures are actionable and retryable", async (t) => {
  for (const [status, expected, pattern] of [[429, 429, /hạn mức/], [504, 502, /thời gian/], [403, 503, /API key/], [404, 502, /GEMINI_IMPORT_MODEL/]]) {
    const f = await fixture(t, { providerStatus: status });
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

async function solveFixture({ responses = [], missingKey = false, denied = false } = {}) {
  const calls = [];
  const route = await loadModule(new URL("../app/api/admin/ai/solve-question/route.ts", import.meta.url), {
    requireAdmin: async () => { if (denied) throw Response.json({error:"Forbidden"},{status:403}); },
  }, {
    "@/lib/ai-errors": aiErrors,
    "@/db/runtime": { getGeminiApiKey() { if(missingKey) throw Error("Missing");return "test"; }, getGeminiBaseUrl:()=>undefined, getGeminiSolveModels:()=>["gemini-3.1-flash-lite","gemini-3.8-flash"] },
    "@google/genai": { ThinkingLevel: {LOW:"LOW"}, GoogleGenAI: class {
      constructor(config) { assert.equal(config.httpOptions.retryOptions.attempts,1); }
      models={generateContent:async(request)=>{calls.push(request);const response=responses[calls.length-1];if(response instanceof Error)throw response;return {text:typeof response==="string"?response:JSON.stringify(response)};}};
    } },
  });
  return {calls, post:(body={prompt:"1 + 1 = ?",options:["2","3"]})=>route.POST(new Request("http://test/solve",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}))};
}
const solution = {canSolve:true,correctIndices:[0],explanation:"Một cộng một bằng hai."};

test("AI solve validates inputs and Admin access before contacting the provider", async () => {
  const f=await solveFixture();
  for(const body of [null,{}, {prompt:"",options:["2","3"]},{prompt:"Q",options:["One"]},{prompt:"Q",options:["A",""]}]) assert.equal((await f.post(body)).status,400);
  assert.equal(f.calls.length,0);
  assert.equal((await (await solveFixture({denied:true})).post()).status,403);
  assert.equal((await (await solveFixture({missingKey:true})).post()).status,503);
});

test("AI solve uses structured output and one fallback after timeout, never auto-approving a question", async () => {
  const f=await solveFixture({responses:[Object.assign(Error("Deadline"),{status:504}),solution]});
  const response=await f.post();assert.equal(response.status,200);
  const body=await response.json();assert.deepEqual(body.correctIndices,[0]);assert.equal(body.fallbackUsed,true);
  assert.equal(body.model,"gemini-3.8-flash");assert.equal(f.calls.length,2);
  assert.equal(f.calls[0].config.responseMimeType,"application/json");
  assert.deepEqual(f.calls[0].config.responseJsonSchema.properties.correctIndices.items,{type:"integer",minimum:0,maximum:1});
  assert.equal(f.calls[0].config.thinkingConfig.thinkingLevel,"LOW");
});

test("AI solve rejects fractional, string, out-of-range and malformed responses and reports insufficient context", async () => {
  for(const bad of ["not json",{...solution,correctIndices:[0.5]},{...solution,correctIndices:["0"]},{...solution,correctIndices:[2]},{...solution,correctIndices:[]},{...solution,explanation:4},null]){
    const f=await solveFixture({responses:[bad,bad]});assert.equal((await f.post()).status,502);assert.equal(f.calls.length,2);
  }
  const f=await solveFixture({responses:[{canSolve:false,correctIndices:[],explanation:"Thiếu hình minh họa."}]});
  const response=await f.post();assert.equal(response.status,422);assert.match((await response.json()).error,/Thiếu hình/);assert.equal(f.calls.length,1);
});

test("AI solve does not retry authentication/quota errors and returns actionable messages", async () => {
  for(const [status,pattern] of [[429,/hạn mức/],[403,/API key/],[400,/GEMINI_SOLVE_MODEL/]]){
    const f=await solveFixture({responses:[Object.assign(Error("Provider"),{status}),solution]});
    const response=await f.post();assert.equal(response.status,status===429?429:status===403?503:502);assert.match((await response.json()).error,pattern);assert.equal(f.calls.length,1);
  }
});

test("direct Google mode ignores a historical gateway and trims credentials and model settings", async () => {
  const env={GEMINI_API_KEY:" test-key \n",GEMINI_BASE_URL:" https://legacy.example.invalid ",GEMINI_PROVIDER:" google ",GEMINI_IMPORT_MODEL:" pinned-model "};
  const runtime=await loadModule(new URL("../db/runtime.ts",import.meta.url),{}, {"cloudflare:workers":{env}});
  assert.equal(runtime.getGeminiBaseUrl(),undefined);
  assert.equal(runtime.getGeminiApiKey(),"test-key");
  assert.equal(runtime.getGeminiImportModel(),"pinned-model");
  delete env.GEMINI_PROVIDER;
  assert.equal(runtime.getGeminiBaseUrl(),"https://legacy.example.invalid");
  env.GEMINI_BASE_URL="   ";assert.equal(runtime.getGeminiBaseUrl(),undefined);
  env.GEMINI_API_KEY="   ";assert.throws(()=>runtime.getGeminiApiKey(),/GEMINI_API_KEY/);
});

test("invalid Google keys reported as HTTP 400 are authentication failures, without exposing provider data", async () => {
  const sensitive="private-key-and-source-content";
  const error=Object.assign(Error(JSON.stringify({error:{details:[{reason:"API_KEY_INVALID"}],message:sensitive}})),{status:400});
  for(const operation of ["solve","extract"]){
    const failure=aiErrors.aiProviderFailure(error,operation);
    assert.equal(failure.status,503);assert.equal(failure.code,"AI_AUTH_CONFIGURATION");
    assert.doesNotMatch(JSON.stringify(failure),new RegExp(sensitive));
  }
  const f=await solveFixture({responses:[error,solution]});
  const response=await f.post();assert.equal(response.status,503);
  assert.equal((await response.json()).code,"AI_AUTH_CONFIGURATION");assert.equal(f.calls.length,1);
});

test("Google region errors from an edge runtime are distinguished from model and credential failures", async () => {
  for (const status of [400,403]) {
    const error=Object.assign(Error(JSON.stringify({error:{message:"User location is not supported for the API use.",status:"FAILED_PRECONDITION"}})),{status});
    for(const operation of ["solve","extract"]){
      const failure=aiErrors.aiProviderFailure(error,operation);
      assert.equal(failure.status,503);assert.equal(failure.code,"AI_PROVIDER_REGION");
      assert.match(failure.error,/vùng máy chủ/);assert.doesNotMatch(failure.error,/MODEL|API key/);
    }
    const f=await solveFixture({responses:[error,solution]});
    const response=await f.post();assert.equal(response.status,503);
    assert.equal((await response.json()).code,"AI_PROVIDER_REGION");assert.equal(f.calls.length,1);
  }
});

test("solver models are configurable, deduplicated and fallback can be disabled", async () => {
  const env={};
  const runtime=await loadModule(new URL("../db/runtime.ts",import.meta.url),{}, {"cloudflare:workers":{env}});
  assert.deepEqual(runtime.getGeminiSolveModels(),["gemini-3.1-flash-lite","gemini-3.8-flash"]);
  env.GEMINI_SOLVE_MODEL=" custom-model ";env.GEMINI_SOLVE_FALLBACK_MODEL="custom-model";
  assert.deepEqual(runtime.getGeminiSolveModels(),["custom-model"]);
  env.GEMINI_SOLVE_FALLBACK_MODEL="none";assert.deepEqual(runtime.getGeminiSolveModels(),["custom-model"]);
});
