import { getDatabase, type D1DatabaseLike } from "./runtime";
import { prepareDatabase } from "./setup";

export type AppRole = "admin" | "learner";
export type AppUser = { id: string; email: string; displayName: string; role: AppRole };

function decodeName(request: Request) {
  const encoded = request.headers.get("oai-authenticated-user-full-name");
  if (!encoded || request.headers.get("oai-authenticated-user-full-name-encoding") !== "percent-encoded-utf-8") return null;
  try { return decodeURIComponent(encoded); } catch { return null; }
}

export async function currentUser(request: Request): Promise<{ db: D1DatabaseLike; user: AppUser } | null> {
  const db = getDatabase();
  await prepareDatabase(db);
  let email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase() ?? "";
  let displayName = decodeName(request) ?? email;
  let forcedRole: AppRole | null = null;
  if (!email && process.env.NODE_ENV !== "production") {
    forcedRole = request.headers.get("x-studyflow-demo-role") === "learner" ? "learner" : "admin";
    email = forcedRole === "admin" ? "admin.demo@studyflow.local" : "learner.demo@studyflow.local";
    displayName = forcedRole === "admin" ? "Admin StudyFlow" : "Minh Ngọc";
  }
  if (!email) return null;
  let user = await db.prepare("SELECT id, email, display_name AS displayName, role FROM users WHERE email = ?").bind(email).first<AppUser>();
  if (!user) {
    const count = await db.prepare("SELECT COUNT(*) AS count FROM users").first<{ count: number }>();
    const role: AppRole = forcedRole ?? ((count?.count ?? 0) === 0 ? "admin" : "learner");
    user = { id: crypto.randomUUID(), email, displayName, role };
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO users (id, email, display_name, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(user.id, email, displayName, role, now, now).run();
  }
  return { db, user };
}

export async function requireUser(request: Request) {
  const auth = await currentUser(request);
  if (!auth) throw new Response(JSON.stringify({ error: "Authentication required" }), { status: 401, headers: { "content-type": "application/json" } });
  return auth;
}

export async function requireAdmin(request: Request) {
  const auth = await requireUser(request);
  if (auth.user.role !== "admin") throw new Response(JSON.stringify({ error: "Admin permission required" }), { status: 403, headers: { "content-type": "application/json" } });
  return auth;
}
