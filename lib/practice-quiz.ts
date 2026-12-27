import { denied } from "@/db/access";
import type { D1DatabaseLike } from "@/db/runtime";

/** Each question written costs about 15 of the site's 100,000 free row writes a day, so one person cannot use them all. */
const QUESTIONS_PER_DAY = 2000;

type Item = { bankQuestionId: number | null; questionId?: number | null };

// Options that talk about other options ("Cả A và B", "Tất cả đều đúng") only make sense in their original order.
const REFERS_TO_OTHERS = ["%đều đúng%", "%đều sai%", "%tất cả%", "cả %", "%all of%", "%none of%", "%both %"].map((pattern) => `LOWER(x.content) LIKE '${pattern}'`).join(" OR ");
const optionPosition = (table: string, column: string) => `CASE WHEN EXISTS (SELECT 1 FROM ${table} x WHERE x.${column} = o.${column} AND (${REFERS_TO_OTHERS}
  OR LOWER(x.content) GLOB '*[a-h] và [a-h]*' OR LOWER(x.content) GLOB '*[a-h] and [a-h]*'))
  THEN ROW_NUMBER() OVER (PARTITION BY cq.id ORDER BY o.position, o.id) ELSE ROW_NUMBER() OVER (PARTITION BY cq.id ORDER BY RANDOM()) END - 1`;

/** Build a private practice quiz from current bank content (or from bank-less quiz questions). */
export async function createPracticeQuiz(db: D1DatabaseLike, input: { userId: string; courseId: number; title: string; durationMinutes?: number; items: Item[] }) {
  const now = new Date().toISOString(), payload = JSON.stringify(input.items.map((item) => ({ b: item.bankQuestionId, q: item.bankQuestionId ? null : item.questionId })));
  const made = await db.prepare(`SELECT COUNT(*) AS total FROM course_quizzes q JOIN course_questions cq ON cq.quiz_id = q.id
    WHERE q.created_by = ? AND q.kind = 'practice' AND q.created_at > ?`).bind(input.userId, new Date(Date.now() - 86_400_000).toISOString()).first<{ total: number }>();
  if (Number(made?.total) + input.items.length > QUESTIONS_PER_DAY) denied("Bạn đã tạo rất nhiều đề luyện tập trong 24 giờ qua. Hãy làm các đề đã có, mai tạo tiếp nhé.", 429);
  const quiz = await db.prepare(`INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, created_at, updated_at)
    VALUES (?, ?, 'published', 'practice', ?, ?, ?, ?) RETURNING id`)
    .bind(input.courseId, input.title, input.userId, input.durationMinutes ?? 0, now, now).first<{ id: number }>();
  if (!quiz) throw new Error("Practice quiz could not be created.");
  try {
    const columns = "prompt, explanation, chapter_id, source_document_id, source_page, source_number";
    await db.batch([
      db.prepare(`INSERT INTO course_questions (quiz_id, position, bank_question_id, ${columns})
        SELECT ?, CAST(j.key AS INTEGER), b.id, ${columns.split(", ").map((name) => `b.${name}`).join(", ")}
        FROM json_each(?) j JOIN question_bank_items b ON b.id = json_extract(j.value, '$.b')`).bind(quiz.id, payload),
      db.prepare(`INSERT INTO course_questions (quiz_id, position, ${columns})
        SELECT ?, CAST(j.key AS INTEGER), ${columns.split(", ").map((name) => `s.${name}`).join(", ")}
        FROM json_each(?) j JOIN course_questions s ON s.id = json_extract(j.value, '$.q')`).bind(quiz.id, payload),
      db.prepare(`INSERT INTO course_answer_options (question_id, content, is_correct, position)
        SELECT cq.id, o.content, o.is_correct, ${optionPosition("question_bank_options", "bank_question_id")}
        FROM course_questions cq JOIN question_bank_options o ON o.bank_question_id = cq.bank_question_id WHERE cq.quiz_id = ?`).bind(quiz.id),
      db.prepare(`INSERT INTO course_answer_options (question_id, content, is_correct, position)
        SELECT cq.id, o.content, o.is_correct, ${optionPosition("course_answer_options", "question_id")}
        FROM json_each(?) j JOIN course_questions cq ON cq.quiz_id = ? AND cq.position = CAST(j.key AS INTEGER) AND cq.bank_question_id IS NULL
        JOIN course_answer_options o ON o.question_id = json_extract(j.value, '$.q')`).bind(payload, quiz.id),
    ]);
  } catch (error) {
    await db.prepare("DELETE FROM course_quizzes WHERE id = ? AND kind = 'practice' AND created_by = ?").bind(quiz.id, input.userId).run()
      .catch(() => console.error("Unable to clean up incomplete practice quiz"));
    throw error;
  }
  return quiz.id;
}
