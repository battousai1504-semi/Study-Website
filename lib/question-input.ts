import { denied, isId } from "@/db/access";
import type { D1DatabaseLike } from "@/db/runtime";

const PLACEHOLDER = "[Cần bổ sung";
const missing = (text: string) => !text || text.startsWith(PLACEHOLDER);

export type QuestionInput = { prompt: string; explanation: string; options: { content: string; isCorrect: boolean }[] };

/** Validate one question from the editor. Says exactly what is missing, because the editor shows it next to the form. */
export function readQuestion(body: Record<string, unknown>): QuestionInput {
  const prompt = String(body.prompt ?? "").trim(), explanation = String(body.explanation ?? "").trim();
  const options = Array.isArray(body.options) ? body.options.map((option) => String(option ?? "").trim()) : [];
  const answers = new Set((Array.isArray(body.answers) ? body.answers : []).map(Number));
  if (missing(prompt)) denied("Câu hỏi chưa có nội dung.", 400);
  if (options.length < 2 || options.length > 8) denied("Mỗi câu cần từ 2 đến 8 lựa chọn.", 400);
  const empty = options.findIndex(missing);
  if (empty >= 0) denied(`Lựa chọn ${String.fromCharCode(65 + empty)} chưa có nội dung.`, 400);
  if (!answers.size || [...answers].some((index) => !Number.isInteger(index) || index < 0 || index >= options.length)) denied("Hãy đánh dấu ít nhất một đáp án đúng.", 400);
  if (prompt.length > 8000 || explanation.length > 8000 || options.some((option) => option.length > 2000)) denied("Nội dung quá dài: tối đa 8.000 ký tự cho câu hỏi và lời giải, 2.000 cho mỗi lựa chọn.", 400);
  return { prompt, explanation, options: options.map((content, index) => ({ content, isCorrect: answers.has(index) })) };
}

/** Chapters are typed as text in the editor: reuse one with the same name in this course or create it. */
export async function resolveChapter(db: D1DatabaseLike, courseId: number, body: Record<string, unknown>) {
  if (body.chapterId !== undefined && body.chapterId !== null) {
    const chapter = isId(body.chapterId) ? await db.prepare("SELECT id FROM chapters WHERE id = ? AND course_id = ?").bind(body.chapterId, courseId).first<{ id: number }>() : null;
    return chapter?.id ?? denied("Chương không thuộc khóa học này.", 400);
  }
  const title = String(body.chapterTitle ?? "").replace(/\s+/g, " ").trim().slice(0, 180);
  if (!title) return null;
  const chapters = await db.prepare("SELECT id, title FROM chapters WHERE course_id = ?").bind(courseId).all<{ id: number; title: string }>();
  const same = chapters.results.find((chapter) => chapter.title.toLocaleLowerCase("vi") === title.toLocaleLowerCase("vi"));
  if (same) return same.id;
  const created = await db.prepare("INSERT INTO chapters (course_id, title, position) VALUES (?, ?, COALESCE((SELECT MAX(position) + 1 FROM chapters WHERE course_id = ?), 0)) RETURNING id")
    .bind(courseId, title, courseId).first<{ id: number }>();
  return created!.id;
}

/** SQL twin of readQuestion() for rows already stored; `cq` is the question. */
export const UNUSABLE_REASON = `CASE
  WHEN TRIM(cq.prompt) = '' OR cq.prompt LIKE '${PLACEHOLDER}%' THEN 'Thiếu nội dung câu hỏi.'
  WHEN (SELECT COUNT(*) FROM course_answer_options o WHERE o.question_id = cq.id) NOT BETWEEN 2 AND 8
    OR EXISTS (SELECT 1 FROM course_answer_options o WHERE o.question_id = cq.id AND (TRIM(o.content) = '' OR o.content LIKE '${PLACEHOLDER}%')) THEN 'Cần 2–8 lựa chọn có đầy đủ nội dung.'
  WHEN NOT EXISTS (SELECT 1 FROM course_answer_options o WHERE o.question_id = cq.id AND o.is_correct = 1) THEN 'Chưa chọn đáp án đúng.'
END`;
