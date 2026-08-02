import { requireAdmin } from "@/db/authz";

type Entity = "course" | "chapter" | "lesson" | "flashcard" | "quiz";
const tables: Record<Entity, string> = { course: "courses", chapter: "chapters", lesson: "lessons", flashcard: "flashcards", quiz: "quizzes" };

export async function POST(request: Request) {
  try {
    const { db, user } = await requireAdmin(request);
    const body = await request.json() as Record<string, unknown> & { entity?: Entity };
    const now = new Date().toISOString();
    let result: unknown;
    if (body.entity === "course") result = await db.prepare("INSERT INTO courses (code, title, description, color, status, created_by, position, created_at, updated_at) VALUES (?, ?, ?, ?, 'draft', ?, COALESCE((SELECT MAX(position) + 1 FROM courses), 0), ?, ?)").bind(body.code, body.title, body.description ?? "", body.color ?? "#4476d9", user.id, now, now).run();
    else if (body.entity === "chapter") result = await db.prepare("INSERT INTO chapters (course_id, title, position) VALUES (?, ?, COALESCE((SELECT MAX(position) + 1 FROM chapters WHERE course_id = ?), 0))").bind(body.courseId, body.title, body.courseId).run();
    else if (body.entity === "lesson") result = await db.prepare("INSERT INTO lessons (chapter_id, title, summary, content, duration_minutes, status, position) VALUES (?, ?, ?, ?, ?, 'draft', COALESCE((SELECT MAX(position) + 1 FROM lessons WHERE chapter_id = ?), 0))").bind(body.chapterId, body.title, body.summary ?? "", body.content ?? "", body.durationMinutes ?? 15, body.chapterId).run();
    else if (body.entity === "flashcard") result = await db.prepare("INSERT INTO flashcards (lesson_id, front, back, status, position) VALUES (?, ?, ?, 'published', COALESCE((SELECT MAX(position) + 1 FROM flashcards WHERE lesson_id = ?), 0))").bind(body.lessonId, body.front, body.back, body.lessonId).run();
    else if (body.entity === "quiz") {
      const quiz = await db.prepare("SELECT id FROM quizzes WHERE lesson_id = ? ORDER BY id LIMIT 1").bind(body.lessonId).first<{ id: number }>();
      let quizId = quiz?.id;
      if (!quizId) { await db.prepare("INSERT INTO quizzes (lesson_id, title, status) VALUES (?, ?, 'published')").bind(body.lessonId, "Quiz bài học").run(); quizId = (await db.prepare("SELECT id FROM quizzes WHERE lesson_id = ? ORDER BY id DESC LIMIT 1").bind(body.lessonId).first<{ id: number }>())?.id; }
      await db.prepare("INSERT INTO questions (quiz_id, prompt, explanation, position) VALUES (?, ?, ?, COALESCE((SELECT MAX(position) + 1 FROM questions WHERE quiz_id = ?), 0))").bind(quizId, body.prompt, body.explanation ?? "", quizId).run();
      const question = await db.prepare("SELECT id FROM questions WHERE quiz_id = ? ORDER BY id DESC LIMIT 1").bind(quizId).first<{ id: number }>();
      const options = Array.isArray(body.options) ? body.options.map(String) : [];
      for (let index = 0; index < options.length; index++) await db.prepare("INSERT INTO answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)").bind(question?.id, options[index], index === Number(body.answer) ? 1 : 0, index).run();
      result = question;
    } else return Response.json({ error: "Unsupported entity" }, { status: 400 });
    return Response.json({ ok: true, result });
  } catch (error) { if (error instanceof Response) return error; console.error(error); return Response.json({ error: "Unable to create content" }, { status: 500 }); }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { entity?: Entity; id?: number; title?: string; status?: "draft" | "published"; direction?: "up" | "down" };
    if (!body.entity || !body.id || !tables[body.entity]) return Response.json({ error: "Invalid content target" }, { status: 400 });
    if (body.direction) {
      const table = tables[body.entity];
      const parentColumn = body.entity === "chapter" ? "course_id" : body.entity === "lesson" ? "chapter_id" : body.entity === "flashcard" ? "lesson_id" : null;
      const current = await db.prepare(`SELECT id, position${parentColumn ? `, ${parentColumn} AS parentId` : ""} FROM ${table} WHERE id = ?`).bind(body.id).first<{ id: number; position: number; parentId?: number }>();
      if (current) {
        const comparator = body.direction === "up" ? "<" : ">";
        const order = body.direction === "up" ? "DESC" : "ASC";
        const neighbor = parentColumn
          ? await db.prepare(`SELECT id, position FROM ${table} WHERE ${parentColumn} = ? AND position ${comparator} ? ORDER BY position ${order} LIMIT 1`).bind(current.parentId, current.position).first<{ id: number; position: number }>()
          : await db.prepare(`SELECT id, position FROM ${table} WHERE position ${comparator} ? ORDER BY position ${order} LIMIT 1`).bind(current.position).first<{ id: number; position: number }>();
        if (neighbor) await db.batch([db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).bind(neighbor.position, current.id), db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).bind(current.position, neighbor.id)]);
      }
    }
    if (body.title?.trim()) await db.prepare(`UPDATE ${tables[body.entity]} SET title = ? WHERE id = ?`).bind(body.title.trim(), body.id).run();
    if (body.status && ["course", "lesson", "flashcard", "quiz"].includes(body.entity)) await db.prepare(`UPDATE ${tables[body.entity]} SET status = ? WHERE id = ?`).bind(body.status, body.id).run();
    return Response.json({ ok: true });
  } catch (error) { if (error instanceof Response) return error; console.error(error); return Response.json({ error: "Unable to update content" }, { status: 500 }); }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await requireAdmin(request);
    const body = await request.json() as { entity?: Entity; id?: number };
    if (!body.entity || !body.id || !tables[body.entity]) return Response.json({ error: "Invalid content target" }, { status: 400 });
    await db.prepare(`DELETE FROM ${tables[body.entity]} WHERE id = ?`).bind(body.id).run();
    return Response.json({ ok: true });
  } catch (error) { if (error instanceof Response) return error; console.error(error); return Response.json({ error: "Unable to delete content" }, { status: 500 }); }
}
