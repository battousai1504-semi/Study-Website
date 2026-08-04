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
