import { createSession } from "@/db/authz";
import { getDatabase, type D1DatabaseLike } from "@/db/runtime";
import { signupBlocked } from "@/lib/accounts";
import { backToApp, GOOGLE_COOKIE, readGoogleProfile, type GoogleProfile } from "@/lib/google-auth";

type Account = { id: string; approval: string; isActive: number };
const find = (db: D1DatabaseLike, sub: string) => db.prepare("SELECT id, approval, is_active AS isActive FROM users WHERE google_sub = ?").bind(sub).first<Account>();

/** First sign-in with Google: a pending account whose sign-in name comes from the e-mail address. */
async function register(db: D1DatabaseLike, profile: GoogleProfile) {
  const base = (profile.email.split("@")[0].replace(/[^a-z0-9._-]/g, "") || "banhoc").slice(0, 24).padEnd(4, "0"), now = new Date().toISOString();
  for (const suffix of ["", crypto.randomUUID().slice(0, 4), crypto.randomUUID().slice(0, 6)]) {
    const created = await db.prepare(`INSERT INTO users (id, email, username, display_name, role, must_change_password, is_active, approval, google_sub, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'learner', 0, 1, 'pending', ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`)
      .bind(crypto.randomUUID(), profile.email, `${base}${suffix && `-${suffix}`}`, profile.name.padEnd(2, "."), profile.sub, now, now).first();
    if (created) return true;
  }
  return Boolean(await find(db, profile.sub));
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const saved = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${GOOGLE_COOKIE}=`))?.slice(GOOGLE_COOKIE.length + 1).split(".");
  if (params.get("error")) return backToApp(request, "google_cancelled");
  const code = params.get("code");
  // The state ties this answer to the browser that asked for it.
  if (!code || saved?.length !== 3 || !saved[0] || params.get("state") !== saved[0]) return backToApp(request, "google_failed");
  try {
    const profile = await readGoogleProfile(request, code, saved[2], saved[1]);
    const db = getDatabase(), account = await find(db, profile.sub);
    if (!account) {
      if (await signupBlocked(db, request)) return backToApp(request, "busy");
      return backToApp(request, await register(db, profile) ? "pending" : "google_failed");
    }
    if (account.approval !== "approved") return backToApp(request, account.approval);
    if (!account.isActive) return backToApp(request, "locked");
    return backToApp(request, null, [await createSession(request, db, account.id)]);
  } catch (error) {
    // Never log the code, tokens or profile.
    console.error("Google sign-in failed", error instanceof Error ? error.message : "unknown error");
    return backToApp(request, "google_failed");
  }
}
