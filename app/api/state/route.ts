import { env } from "cloudflare:workers";

type D1Like = {
  prepare(sql: string): {
    bind(...values: unknown[]): { first<T>(): Promise<T | null>; run(): Promise<unknown> };
    run(): Promise<unknown>;
  };
};

async function ensureTable(db: D1Like) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS app_state (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
}

export async function GET(request: Request) {
  const db = (env as unknown as { DB: D1Like }).DB;
  if (!db) return Response.json({ error: "Database binding is unavailable" }, { status: 503 });
  await ensureTable(db);
  const key = new URL(request.url).searchParams.get("key") ?? "studyflow-demo";
  const row = await db.prepare("SELECT value, updated_at FROM app_state WHERE key = ?").bind(key).first<{ value: string; updated_at: string }>();
  if (!row) return Response.json({ data: null });
  return Response.json({ data: JSON.parse(row.value), updatedAt: row.updated_at });
}

export async function POST(request: Request) {
  const db = (env as unknown as { DB: D1Like }).DB;
  if (!db) return Response.json({ error: "Database binding is unavailable" }, { status: 503 });
  const body = await request.json() as { key?: string; data?: unknown };
  if (!body.data || typeof body.data !== "object") return Response.json({ error: "Invalid state payload" }, { status: 400 });
  await ensureTable(db);
  const key = body.key ?? "studyflow-demo";
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO app_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(key, JSON.stringify(body.data), now).run();
  return Response.json({ ok: true, updatedAt: now });
}
