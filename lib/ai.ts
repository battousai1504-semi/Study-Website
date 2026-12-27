import type { AiConfig } from "@/db/runtime";

export type AiPart = { text: string } | { jpegBase64: string };
export type AiRequest = {
  system: string;
  parts: AiPart[];
  /** Plain JSON Schema. Both providers follow it, but callers still validate the values. */
  schema: Record<string, unknown>;
  /** How long the model may think: "low" is enough to copy text, "high" is for solving. */
  effort: "low" | "high";
  /** Includes the tokens the model spends thinking. */
  maxTokens: number;
  timeoutMs: number;
  /** How long the main model may stay silent before a backup model is asked as well. */
  patienceMs: number;
  signal: AbortSignal;
};
export type AiReply = { data: unknown; model: string; inputTokens: number; outputTokens: number };

export class AiError extends Error {
  constructor(readonly reason: "refused" | "truncated" | "invalid" | "timeout") { super(`AI reply: ${reason}`); }
}

/** The only place that talks to an AI provider. Replies are JSON that follows `schema`. */
export async function askAi(config: AiConfig, request: AiRequest): Promise<AiReply> {
  const deadline = AbortSignal.timeout(request.timeoutMs), answered = new AbortController();
  const signal = AbortSignal.any([request.signal, deadline, answered.signal]);
  try {
    return await firstReply([config.model, ...config.backups], request.patienceMs, signal, async (model) => {
      const reply = await (config.provider === "claude" ? askClaude : askGemini)({ ...config, model }, request, signal);
      let data: unknown;
      try { data = JSON.parse(reply.text); } catch { throw new AiError("invalid"); }
      return { data, model: reply.model, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens };
    });
  } catch (error) {
    if (deadline.aborted && !request.signal.aborted) throw new AiError("timeout");
    throw error;
  } finally { answered.abort(); }
}

/**
 * Google's free models are sometimes busy (503) and sometimes never answer at all. The next model
 * starts when the one before it fails or stays silent for too long; the first good reply wins.
 */
function firstReply<T>(models: string[], patienceMs: number, signal: AbortSignal, ask: (model: string) => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    const waiting = [...models], errors: unknown[] = [];
    const next = () => {
      clearTimeout(timer);
      const model = waiting.shift();
      if (!model) return;
      if (waiting.length) timer = setTimeout(next, patienceMs);
      ask(model).then(resolve, (error) => {
        errors.push(error);
        // A bad key or request fails the same way on every model.
        if (signal.aborted || [400, 401, 403].includes(Number((error as { status?: unknown } | null)?.status))) reject(error);
        else if (waiting.length) next();
        else if (errors.length === models.length) reject(errors[0]);
      });
    };
    next();
  }).finally(() => clearTimeout(timer));
}

type RawReply = { text: string; model: string; inputTokens: number; outputTokens: number };

async function askClaude(config: AiConfig, request: AiRequest, signal: AbortSignal): Promise<RawReply> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: config.apiKey, maxRetries: 1, timeout: request.timeoutMs });
  // Not streamed: reading thousands of stream events would use up the free Worker's CPU time.
  const message = await client.beta.messages.create({
    model: config.model,
    max_tokens: request.maxTokens,
    system: request.system,
    messages: [{ role: "user", content: request.parts.map((part) => "text" in part
      ? { type: "text" as const, text: part.text }
      : { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: part.jpegBase64 } }) }],
    output_config: { effort: request.effort, format: { type: "json_schema", schema: request.schema } },
    // Medical questions can trip a safety check by mistake; another Claude model then answers.
    // Haiku has no such fallback.
    ...(config.model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
  }, { signal });
  if (message.stop_reason === "refusal") throw new AiError("refused");
  if (message.stop_reason === "max_tokens") throw new AiError("truncated");
  if (message.stop_reason !== "end_turn") throw new AiError("invalid");
  const text = message.content.reduce((last, block) => block.type === "text" ? block.text : last, "");
  return { text, model: message.model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens };
}

async function askGemini(config: AiConfig, request: AiRequest, signal: AbortSignal): Promise<RawReply> {
  const { GoogleGenAI, ThinkingLevel } = await import("@google/genai");
  // Google's free tier often answers 503 for a moment: try once more, then leave it to the backup models.
  // 429 is left out: an exhausted quota does not come back that fast.
  const client = new GoogleGenAI({ apiKey: config.apiKey, httpOptions: { timeout: request.timeoutMs, retryOptions: { attempts: 2, httpStatusCodes: [500, 502, 503, 504] } } });
  const response = await client.models.generateContent({
    model: config.model,
    contents: [{ role: "user", parts: request.parts.map((part) => "text" in part ? { text: part.text } : { inlineData: { mimeType: "image/jpeg", data: part.jpegBase64 } }) }],
    config: {
      systemInstruction: request.system,
      responseMimeType: "application/json",
      responseJsonSchema: request.schema,
      maxOutputTokens: request.maxTokens,
      thinkingConfig: { thinkingLevel: request.effort === "high" ? ThinkingLevel.HIGH : ThinkingLevel.LOW },
      abortSignal: signal,
    },
  });
  const finish = String(response.candidates?.[0]?.finishReason ?? "");
  if (response.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|SPII/.test(finish)) throw new AiError("refused");
  if (finish === "MAX_TOKENS") throw new AiError("truncated");
  const usage = response.usageMetadata;
  return { text: response.text ?? "", model: config.model, inputTokens: usage?.promptTokenCount ?? 0, outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0) };
}
