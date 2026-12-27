import { BANK_ITEM_REPORTED, COURSE_VISIBLE, courseVisibleArgs, hasOpenReport, playableQuestion, PRACTICE_BANK_ITEM, QUIZ_VISIBLE, quizVisibleArgs } from "@/db/access";
import type { D1DatabaseLike } from "@/db/runtime";

export type WrongQuestion = {
  bankQuestionId: number | null;
  questionId: number | null;
  courseId: number;
  courseTitle: string;
  color: string;
  chapterTitle: string;
  prompt: string;
  wrongCount: number;
  lastAnsweredAt: string;
  isReported: number;
};

/**
 * The one definition of "câu sai cần ôn lại", shared by the counters and by the
 * quiz built from them, so the number shown always equals the number offered.
 *
 * A question counts when its latest answer was wrong and it can still be
 * practised today. Text and answers come from the bank, i.e. the newest version.
 * Questions without a bank item are matched by prompt, so answering a practice
 * copy correctly also clears the original.
 */
export async function findWrongQuestions(db: D1DatabaseLike, userId: string, courseId?: number) {
  // Grouped, not ranked with window functions: D1 also counts the rows of temporary tables, which tripled the cost.
  // SQLite takes isCorrect and answeredAt from the row that holds MAX(), i.e. the latest answer.
  const rows = await db.prepare(`
    WITH answered AS (
      SELECT q.course_id AS courseId, cq.bank_question_id AS bankId, CASE WHEN cq.bank_question_id IS NULL THEN TRIM(cq.prompt) END AS prompt,
        r.is_correct AS isCorrect, a.submitted_at AS answeredAt, SUM(r.is_correct = 0) AS wrongCount, MAX(a.submitted_at || printf(' %012d', r.id)) AS latest
      FROM course_quiz_attempts a JOIN course_quiz_responses r ON r.attempt_id = a.id
      JOIN course_questions cq ON cq.id = r.question_id JOIN course_quizzes q ON q.id = a.quiz_id
      WHERE a.user_id = ? ${courseId === undefined ? "" : "AND q.course_id = ?"}
      GROUP BY 1, 2, 3 HAVING isCorrect = 0
    ), own AS (
      SELECT q.course_id AS courseId, TRIM(s.prompt) AS prompt, MIN(s.id) AS questionId
      FROM course_questions s JOIN course_quizzes q ON q.id = s.quiz_id JOIN courses c ON c.id = q.course_id
      WHERE s.bank_question_id IS NULL AND q.kind != 'practice' AND ${QUIZ_VISIBLE} AND ${playableQuestion("s")}
      GROUP BY q.course_id, TRIM(s.prompt)
    )
    SELECT b.id AS bankQuestionId, s.id AS questionId, c.id AS courseId, c.title AS courseTitle, c.color,
      COALESCE(ch.title, 'Chưa phân chương') AS chapterTitle, COALESCE(b.prompt, s.prompt) AS prompt,
      l.wrongCount, l.answeredAt AS lastAnsweredAt,
      CASE WHEN b.id IS NOT NULL THEN ${BANK_ITEM_REPORTED} ELSE ${hasOpenReport("s")} END AS isReported
    FROM answered l JOIN courses c ON c.id = l.courseId
    LEFT JOIN question_bank_items b ON b.id = l.bankId
    LEFT JOIN own ON l.bankId IS NULL AND own.courseId = l.courseId AND own.prompt = l.prompt
    LEFT JOIN course_questions s ON s.id = own.questionId
    LEFT JOIN chapters ch ON ch.id = COALESCE(b.chapter_id, s.chapter_id)
    WHERE ${COURSE_VISIBLE}
      AND (s.id IS NOT NULL OR (b.id IS NOT NULL AND ${PRACTICE_BANK_ITEM}))
    ORDER BY l.answeredAt DESC, b.id, s.id
  `).bind(userId, ...(courseId === undefined ? [] : [courseId]), ...quizVisibleArgs(userId), ...courseVisibleArgs(userId), userId).all<WrongQuestion>();
  // The same text can sit in the bank twice (e.g. a PDF imported again): practise it once.
  const seen = new Set<string>();
  const unique = rows.results.filter((row) => {
    const text = `${row.courseId}:${normalizePrompt(row.prompt)}`;
    return !seen.has(text) && Boolean(seen.add(text));
  });
  return { ready: unique.filter((row) => !row.isReported), reported: unique.filter((row) => row.isReported) };
}

export const normalizePrompt = (prompt: string) => prompt.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("vi");
