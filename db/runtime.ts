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
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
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

export function getGeminiApiKey(): string {
  const key = (env.GEMINI_API_KEY as string | undefined)?.trim();
  if (!key) throw new Error("GEMINI_API_KEY chưa được cấu hình. Vui lòng thêm vào Cloudflare Dashboard hoặc file .dev.vars.");
  return key;
}

export function getGeminiBaseUrl(): string | undefined {
  // Explicit direct mode prevents a historical gateway secret from silently
  // redirecting production requests after a deployment or credential refresh.
  if ((env.GEMINI_PROVIDER as string | undefined)?.trim().toLowerCase() === "google") return undefined;
  return (env.GEMINI_BASE_URL as string | undefined)?.trim() || undefined;
}

export function getGeminiImportModel(): string {
  return (env.GEMINI_IMPORT_MODEL as string | undefined)?.trim() || "gemini-flash-latest";
}

export function getGeminiSolveModels(): string[] {
  const primary = (env.GEMINI_SOLVE_MODEL as string | undefined)?.trim() || "gemini-3.1-flash-lite";
  const fallback = (env.GEMINI_SOLVE_FALLBACK_MODEL as string | undefined)?.trim() || "gemini-3.8-flash";
  return [...new Set([primary, ...(fallback === "none" ? [] : [fallback])])];
}
