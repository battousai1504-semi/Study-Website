// Runs the real provider SDKs against a local stand-in server: no key, no network, no cost.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import * as anthropic from "@anthropic-ai/sdk";
import * as genai from "@google/genai";
import { loadModule } from "./helpers/load-module.mjs";

const { askAi, AiError } = await loadModule(new URL("../lib/ai.ts", import.meta.url), {}, { "@anthropic-ai/sdk": { ...anthropic, __esModule: true }, "@google/genai": genai });
const schema = { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false };
const request = (overrides = {}) => ({ system: "Hệ thống", parts: [{ text: "Trang 1" }, { jpegBase64: "/9j/AAAA" }], schema, effort: "low", maxTokens: 20_000, timeoutMs: 5_000, patienceMs: 2_000, signal: new AbortController().signal, ...overrides });

/** `answer(count, url)` returns the reply, or null to stay silent. */
async function provider(t, answer) {
  const calls = [];
  const server = createServer((incoming, outgoing) => {
    let raw = ""; incoming.on("data", (chunk) => { raw += chunk; });
    incoming.on("end", () => {
      calls.push({ url: incoming.url, headers: incoming.headers, body: JSON.parse(raw) });
      const reply = answer(calls.length, incoming.url); if (!reply) return;
      outgoing.writeHead(reply.status ?? 200, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const names = ["ANTHROPIC_BASE_URL", "GOOGLE_GEMINI_BASE_URL"], before = names.map((name) => process.env[name]);
  names.forEach((name) => { process.env[name] = url; });
  t.after(() => { names.forEach((name, index) => { if (before[index] === undefined) delete process.env[name]; else process.env[name] = before[index]; }); server.closeAllConnections(); server.close(); });
  return calls;
}
const claude = { provider: "claude", apiKey: "test-key", model: "claude-opus-5-6", backups: [] }, gemini = { provider: "gemini", apiKey: "test-key", model: "gemini-4-hydrogen", backups: [] };
const message = (overrides = {}) => ({ body: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: "{\"ok\":true}" }], stop_reason: "end_turn", usage: { input_tokens: 12, output_tokens: 34 }, ...overrides } });
const generated = (candidate = {}) => ({ body: { candidates: [{ content: { role: "model", parts: [{ text: "{\"ok\":true}" }] }, finishReason: "STOP", ...candidate }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 30, thoughtsTokenCount: 4 } } });

const failed = (status, name) => ({ status, body: { error: { code: status, message: name, status: name } } });

test("Claude receives the pages, the schema and the thinking level, with no settings it rejects", async (t) => {
  const calls = await provider(t, () => message());
  assert.deepEqual(await askAi(claude, request()), { data: { ok: true }, model: "claude-opus-5-6", inputTokens: 12, outputTokens: 34 });
  const { headers, body, url } = calls[0];
  assert.match(url, /^\/v1\/messages/); assert.equal(headers.authorization, "Bearer test-key"); assert.match(headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.deepEqual(body, {
    model: "claude-opus-5-6", max_tokens: 20_000, system: "Hệ thống", fallbacks: "default",
    messages: [{ role: "user", content: [{ type: "text", text: "Trang 1" }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "/9j/AAAA" } }] }],
    output_config: { effort: "low", format: { type: "json_schema", schema } },
  });
  await askAi({ ...claude, model: "claude-haiku-5-5" }, request());
  assert.equal(calls[1].body.fallbacks, undefined, "Haiku has no server-side fallback");
});

test("Gemini receives the same request in its own format", async (t) => {
  const calls = await provider(t, () => generated());
  assert.deepEqual(await askAi(gemini, request({ effort: "high" })), { data: { ok: true }, model: "gemini-4-hydrogen", inputTokens: 12, outputTokens: 34 });
  const { url, headers, body } = calls[0];
  assert.match(url, /models\/gemini-4-hydrogen:generateContent/); assert.equal(headers["x-goog-api-key"], "test-key");
  assert.deepEqual(body.contents[0].parts, [{ text: "Trang 1" }, { inlineData: { mimeType: "image/jpeg", data: "/9j/AAAA" } }]);
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, "HIGH");
  assert.deepEqual(body.generationConfig.responseJsonSchema, schema);
});

test("refused, cut-off and malformed replies are never treated as answers", async (t) => {
  let reply; await provider(t, () => reply);
  const reason = (expected) => (error) => error instanceof AiError && error.reason === expected;
  for (const [body, expected] of [[{ stop_reason: "refusal" }, "refused"], [{ stop_reason: "max_tokens" }, "truncated"], [{ stop_reason: "schema_enforcement_failed" }, "invalid"], [{ content: [{ type: "text", text: "not json" }] }, "invalid"], [{ content: [] }, "invalid"]]) {
    reply = message(body); await assert.rejects(askAi(claude, request()), reason(expected));
  }
  for (const [candidate, expected] of [[{ finishReason: "SAFETY", content: undefined }, "refused"], [{ finishReason: "MAX_TOKENS" }, "truncated"], [{ content: { parts: [{ text: "not json" }] } }, "invalid"]]) {
    reply = generated(candidate); await assert.rejects(askAi(gemini, request()), reason(expected));
  }
});

test("a brief overload is retried once; key errors keep their status and are not retried", async (t) => {
  let failFirst = true;
  const calls = await provider(t, (count) => failFirst && count === 1 ? { status: 529, body: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } } : failFirst ? message() : { status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } });
  assert.deepEqual((await askAi(claude, request())).data, { ok: true }); assert.equal(calls.length, 2);
  failFirst = false;
  await assert.rejects(askAi(claude, request()), (error) => error.status === 401); assert.equal(calls.length, 3);
});

test("a busy Gemini is tried again, an exhausted quota is not", async (t) => {
  let quota = false;
  const calls = await provider(t, (count) => quota ? failed(429, "RESOURCE_EXHAUSTED") : count < 2 ? failed(503, "UNAVAILABLE") : generated());
  assert.deepEqual((await askAi(gemini, request({ timeoutMs: 20_000 }))).data, { ok: true }); assert.equal(calls.length, 2);
  quota = true;
  await assert.rejects(askAi(gemini, request()), (error) => error.status === 429); assert.equal(calls.length, 3);
});

test("a silent provider ends as a timeout, and stopping ends as a cancellation", async (t) => {
  await provider(t, () => null);
  for (const config of [claude, gemini]) {
    await assert.rejects(askAi(config, request({ timeoutMs: 300 })), (error) => error instanceof AiError && error.reason === "timeout");
    const stop = new AbortController(); setTimeout(() => stop.abort(), 100);
    await assert.rejects(askAi(config, request({ signal: stop.signal })), (error) => !(error instanceof AiError));
  }
});

const backedUp = { ...gemini, backups: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] };
const modelsAsked = (calls) => calls.map((call) => call.url.match(/models\/([^:]+)/)[1]);

test("a silent model is not waited for: the backup answers", async (t) => {
  const calls = await provider(t, (_, url) => url.includes("hydrogen") ? null : generated());
  const started = Date.now(), reply = await askAi(backedUp, request({ patienceMs: 200 }));
  assert.equal(reply.model, "gemini-3.5-flash-lite"); assert.ok(Date.now() - started < 2_000);
  assert.deepEqual(modelsAsked(calls), ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
});

test("a slow main model can still win after the backup has started", async (t) => {
  await provider(t, () => null);
  const server = createServer((incoming, outgoing) => { setTimeout(() => outgoing.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(generated().body)), incoming.url.includes("hydrogen") ? 400 : 3_000); });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)); t.after(() => { server.closeAllConnections(); server.close(); });
  process.env.GOOGLE_GEMINI_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await askAi(backedUp, request({ patienceMs: 100 }))).model, "gemini-4-hydrogen");
});

test("busy, out of quota or unusable replies move on to the backup at once", async (t) => {
  let main; const calls = await provider(t, (_, url) => url.includes("hydrogen") ? main : generated());
  for (main of [failed(503, "UNAVAILABLE"), failed(429, "RESOURCE_EXHAUSTED"), failed(404, "NOT_FOUND"), generated({ finishReason: "MAX_TOKENS" })]) {
    assert.equal((await askAi(backedUp, request({ patienceMs: 60_000 }))).model, "gemini-3.5-flash-lite");
  }
  assert.ok(!modelsAsked(calls).includes("gemini-3.1-flash-lite"));
});

test("a wrong key stops at once, and when every model fails the first reason is reported", async (t) => {
  let status = 403; const calls = await provider(t, (_, url) => url.includes("hydrogen") ? failed(status, "X") : failed(500, "INTERNAL"));
  await assert.rejects(askAi(backedUp, request()), (error) => error.status === 403); assert.equal(calls.length, 1);
  status = 429;
  await assert.rejects(askAi(backedUp, request({ timeoutMs: 20_000 })), (error) => error.status === 429);
  assert.deepEqual([...new Set(modelsAsked(calls))], ["gemini-4-hydrogen", ...backedUp.backups]);
});

test("stopping while a backup is running cancels everything", async (t) => {
  await provider(t, () => null);
  const stop = new AbortController(); setTimeout(() => stop.abort(), 300);
  await assert.rejects(askAi(backedUp, request({ patienceMs: 50, signal: stop.signal })), (error) => !(error instanceof AiError));
  await assert.rejects(askAi(backedUp, request({ patienceMs: 50, timeoutMs: 300 })), (error) => error instanceof AiError && error.reason === "timeout");
});
