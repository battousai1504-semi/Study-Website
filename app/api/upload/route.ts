import { env } from "cloudflare:workers";

type D1Like = { prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> }; run(): Promise<unknown> } };
type R2Like = { put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown> };

async function ensureDocumentsTable(db: D1Like) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY NOT NULL,
    object_key TEXT NOT NULL,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    content_type TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
}

export async function POST(request: Request) {
  const bindings = env as unknown as { DB: D1Like; DOCUMENTS: R2Like };
  if (!bindings.DB || !bindings.DOCUMENTS) return Response.json({ error: "Storage binding is unavailable" }, { status: 503 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.type !== "application/pdf") return Response.json({ error: "Only PDF files are accepted" }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return Response.json({ error: "File exceeds 20 MB" }, { status: 413 });
  const id = crypto.randomUUID();
  const objectKey = `documents/${id}.pdf`;
  const createdAtIso = new Date().toISOString();
  await bindings.DOCUMENTS.put(objectKey, await file.arrayBuffer(), { httpMetadata: { contentType: "application/pdf" } });
  await ensureDocumentsTable(bindings.DB);
  await bindings.DB.prepare("INSERT INTO documents (id, object_key, name, size, content_type, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, objectKey, file.name, file.size, file.type, createdAtIso).run();
  return Response.json({ id, name: file.name, size: file.size, createdAt: new Date(createdAtIso).toLocaleDateString("vi-VN") });
}
