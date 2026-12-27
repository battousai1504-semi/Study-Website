import { requireReadyUser } from "@/db/authz";
import { COURSE_VISIBLE, courseVisibleArgs, QUIZ_VISIBLE, quizVisibleArgs } from "@/db/access";
import { failure, privateJson as json } from "@/lib/admin-workflows";
import { findWrongQuestions } from "@/lib/wrong-questions";

const percent = (correct: number, total: number) => total ? Math.round(correct / total * 100) : 0;
const parse = (value: string): Record<string, unknown> => { try { return JSON.parse(value) ?? {}; } catch { return {}; } };

/**
 * One person's own learning: unfinished work, mistakes to repeat, history and results per chapter.
 * `?summary=1` leaves out history and chapters, which read every answer again and only the progress page shows.
 */
export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request), full = !new URL(request.url).searchParams.has("summary");
    const [summary, history, chapters, wrong, drafts, studies] = await Promise.all([
      db.prepare(`SELECT COUNT(*) AS attemptCount, COALESCE(SUM(score), 0) AS correctAnswers, COALESCE(SUM(total), 0) AS totalAnswers, MAX(submitted_at) AS lastStudyAt
        FROM course_quiz_attempts WHERE user_id = ?`).bind(user.id).first<{ attemptCount: number; correctAnswers: number; totalAnswers: number; lastStudyAt: string | null }>(),
      !full ? null : db.prepare(`SELECT a.id, a.score, a.total, a.submitted_at AS submittedAt, q.id AS quizId, q.title, q.kind, c.id AS courseId, c.title AS courseTitle, c.color,
          CASE WHEN ${QUIZ_VISIBLE} THEN 1 ELSE 0 END AS canOpen,
          EXISTS (SELECT 1 FROM course_quiz_responses r JOIN course_questions cq ON cq.id = r.question_id WHERE r.attempt_id = a.id AND cq.corrected_at > a.submitted_at) AS isCorrected
        FROM course_quiz_attempts a JOIN course_quizzes q ON q.id = a.quiz_id JOIN courses c ON c.id = q.course_id
        WHERE a.user_id = ? ORDER BY a.submitted_at DESC, a.id DESC LIMIT 100`).bind(...quizVisibleArgs(user.id), user.id).all<Record<string, unknown>>(),
      !full ? null : db.prepare(`SELECT c.id AS courseId, c.title AS courseTitle, c.color, COALESCE(ch.id, 0) AS chapterId, COALESCE(ch.title, 'Chưa phân chương') AS chapterTitle,
          COUNT(r.id) AS answered, COALESCE(SUM(r.is_correct), 0) AS correct
        FROM course_quiz_attempts a JOIN course_quiz_responses r ON r.attempt_id = a.id JOIN course_questions cq ON cq.id = r.question_id
        JOIN course_quizzes q ON q.id = a.quiz_id JOIN courses c ON c.id = q.course_id LEFT JOIN chapters ch ON ch.id = cq.chapter_id
        WHERE a.user_id = ? AND ${COURSE_VISIBLE} GROUP BY c.id, ch.id ORDER BY c.position, c.id, ch.position, ch.id`)
        .bind(user.id, ...courseVisibleArgs(user.id)).all<{ courseId: number; answered: number; correct: number }>(),
      findWrongQuestions(db, user.id),
      db.prepare(`SELECT d.quiz_id AS quizId, q.title AS quizTitle, c.id AS courseId, c.title AS courseTitle, c.color, d.answers_json AS data, d.updated_at AS updatedAt,
          (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id) AS questionCount
        FROM course_quiz_drafts d JOIN course_quizzes q ON q.id = d.quiz_id JOIN courses c ON c.id = q.course_id
        WHERE d.user_id = ? AND ${QUIZ_VISIBLE} ORDER BY d.updated_at DESC LIMIT 8`).bind(user.id, ...quizVisibleArgs(user.id)).all<{ data: string; updatedAt: string }>(),
      db.prepare(`SELECT p.quiz_id AS quizId, q.title AS quizTitle, c.id AS courseId, c.title AS courseTitle, c.color, p.snapshot_json AS data, p.updated_at AS updatedAt,
          (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id) AS questionCount
        FROM course_study_progress p JOIN course_quizzes q ON q.id = p.quiz_id JOIN courses c ON c.id = q.course_id
        WHERE p.user_id = ? AND ${QUIZ_VISIBLE} ORDER BY p.updated_at DESC LIMIT 8`).bind(user.id, ...quizVisibleArgs(user.id)).all<{ data: string; updatedAt: string }>(),
    ]);
    const byCourse = new Map<number, number>();
    for (const item of wrong.ready) byCourse.set(item.courseId, (byCourse.get(item.courseId) ?? 0) + 1);
    const unfinished = [
      ...drafts.results.map(({ data, ...item }) => ({ ...item, mode: "exam", answeredCount: Object.keys(parse(data)).length })),
      ...studies.results.flatMap(({ data, ...item }) => { const answered = studyAnswered(parse(data)); return answered === null ? [] : [{ ...item, mode: "study", answeredCount: answered }]; }),
    ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8);
    return json({
      summary: {
        attemptCount: Number(summary?.attemptCount ?? 0), correctAnswers: Number(summary?.correctAnswers ?? 0), totalAnswers: Number(summary?.totalAnswers ?? 0),
        accuracy: percent(Number(summary?.correctAnswers ?? 0), Number(summary?.totalAnswers ?? 0)), lastStudyAt: summary?.lastStudyAt ?? null,
        wrongQuestionCount: wrong.ready.length, reportedWrongCount: wrong.reported.length,
      },
      history: history?.results.map((item) => ({ ...item, canOpen: Boolean(item.canOpen), isCorrected: Boolean(item.isCorrected) })),
      chapterStats: chapters?.results.map((chapter) => ({ ...chapter, accuracy: percent(chapter.correct, chapter.answered) })),
      wrongByCourse: [...byCourse].map(([courseId, count]) => ({ courseId, count })),
      wrongQuestions: wrong.ready.slice(0, 100),
      unfinished,
    });
  } catch (error) { return failure(error, "Không thể tải dữ liệu tiến độ."); }
}

/** Questions already done in a saved self-study run, or null when nothing is left to continue. */
function studyAnswered(snapshot: Record<string, unknown>): number | null {
  const answered = Array.isArray(snapshot.firstResponses) ? snapshot.firstResponses.length : 0;
  return snapshot.finished === true || !answered ? null : answered;
}
