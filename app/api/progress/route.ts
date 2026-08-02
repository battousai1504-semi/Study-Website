import { requireUser } from "@/db/authz";

export async function POST(request: Request) {
  try {
    const { db, user } = await requireUser(request);
    const body = await request.json() as { type?: "lesson" | "flashcard"; id?: number; completed?: boolean; result?: "again" | "remembered" };
    if (!body.id) return Response.json({ error: "Missing progress target" }, { status: 400 });
    const now = new Date().toISOString();
    if (body.type === "lesson") {
      if (body.completed === false) await db.prepare("DELETE FROM lesson_progress WHERE user_id = ? AND lesson_id = ?").bind(user.id, body.id).run();
      else await db.prepare("INSERT INTO lesson_progress (user_id, lesson_id, completed_at) VALUES (?, ?, ?) ON CONFLICT(user_id, lesson_id) DO UPDATE SET completed_at = excluded.completed_at").bind(user.id, body.id, now).run();
    } else if (body.type === "flashcard" && body.result) await db.prepare("INSERT INTO flashcard_reviews (user_id, flashcard_id, result, reviewed_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, flashcard_id) DO UPDATE SET result = excluded.result, reviewed_at = excluded.reviewed_at").bind(user.id, body.id, body.result, now).run();
    else return Response.json({ error: "Invalid progress payload" }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) { if (error instanceof Response) return error; return Response.json({ error: "Unable to save progress" }, { status: 500 }); }
}
