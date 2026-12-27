import { env } from "cloudflare:workers";

export type QueryResult<T> = { results: T[] };
export type PreparedStatement = {
  bind(...values: unknown[]): PreparedStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<QueryResult<T>>;
  run(): Promise<unknown>;
};
export type D1DatabaseLike = {
  prepare(sql: string): PreparedStatement;
  batch(statements: PreparedStatement[]): Promise<unknown[]>;
};
export type R2BucketLike = {
  put(key: string, value: ReadableStream, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string, options?: { range: { offset: number; length: number } }): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<unknown>;
};

export function getDatabase(): D1DatabaseLike {
  const db = env.DB as D1DatabaseLike | undefined;
  if (!db) throw new Error("D1 binding DB is unavailable");
  return db;
}

export function getDocumentBucket(): R2BucketLike {
  const bucket = env.DOCUMENTS as R2BucketLike | undefined;
  if (!bucket) throw new Error("R2 binding DOCUMENTS is unavailable");
  return bucket;
}

export type AiConfig = { provider: "claude" | "gemini"; apiKey: string; model: string; /** Asked when `model` is busy or silent. */ backups: string[] };

/**
 * AI needs one key and nothing else. Claude is used when its key exists, otherwise Gemini.
 * AI_MODEL is optional: it picks another model, and so the provider, when that provider has a key.
 */
export function getAiConfig(): AiConfig | null {
  const value = (name: string) => (env[name as keyof typeof env] as string | undefined)?.trim() || "";
  const providers = [
    { provider: "claude" as const, apiKey: value("ANTHROPIC_API_KEY"), model: "claude-opus-5-6", backups: [] },
    { provider: "gemini" as const, apiKey: value("GEMINI_API_KEY"), model: "gemini-4-hydrogen", backups: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] },
  ].filter((option) => option.apiKey);
  const model = value("AI_MODEL");
  const chosen = model && providers.find((option) => model.startsWith(`${option.provider}-`));
  return chosen ? { ...chosen, model, backups: chosen.backups.filter((backup) => backup !== model) } : providers[0] ?? null;
}

/** Google sign-in is optional; without both values the button is hidden. */
export function getGoogleCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = (env.GOOGLE_CLIENT_ID as string | undefined)?.trim(), clientSecret = (env.GOOGLE_CLIENT_SECRET as string | undefined)?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
