import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";

type DraftRow = {
  quizId: number;
  quizTitle: string;
  courseId: number;
  courseTitle: string;
  answersJson: string;
  updatedAt: string;
};

function answerCount(value: string) {
  try {
    return Object.keys(JSON.parse(value) as Record<string, number>).length;
  } catch {
    return 0;
  }
}

export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    if (user.role === "admin") {
      const [summary, learners, chapters] = await Promise.all([
        db.prepare(`
          SELECT COUNT(DISTINCT u.id) AS learnerCount, COUNT(DISTINCT a.id) AS attemptCount,
                 COALESCE(SUM(a.score), 0) AS correctAnswers, COALESCE(SUM(a.total), 0) AS totalAnswers
          FROM users u LEFT JOIN course_quiz_attempts a ON a.user_id = u.id
          WHERE u.role = 'learner'
        `).first<{ learnerCount: number; attemptCount: number; correctAnswers: number; totalAnswers: number }>(),
        db.prepare(`
          SELECT u.id, u.username, u.display_name AS displayName,
                 COUNT(a.id) AS attemptCount, COALESCE(SUM(a.score), 0) AS correctAnswers,
                 COALESCE(SUM(a.total), 0) AS totalAnswers, MAX(a.submitted_at) AS lastStudyAt
          FROM users u LEFT JOIN course_quiz_attempts a ON a.user_id = u.id
          WHERE u.role = 'learner'
          GROUP BY u.id, u.username, u.display_name
          ORDER BY lastStudyAt DESC, u.created_at DESC
        `).all<{ id: string; username: string; displayName: string; attemptCount: number; correctAnswers: number; totalAnswers: number; lastStudyAt: string | null }>(),
        db.prepare(`
          SELECT c.id AS courseId, c.title AS courseTitle, c.color,
                 COALESCE(ch.id, 0) AS chapterId, COALESCE(ch.title, 'Chưa phân chương') AS chapterTitle,
                 COUNT(r.id) AS answered, COALESCE(SUM(r.is_correct), 0) AS correct
          FROM course_quiz_responses r
          JOIN course_quiz_attempts a ON a.id = r.attempt_id
          JOIN course_questions cq ON cq.id = r.question_id
          JOIN course_quizzes q ON q.id = a.quiz_id
          JOIN courses c ON c.id = q.course_id
          LEFT JOIN chapters ch ON ch.id = cq.chapter_id
          GROUP BY c.id, c.title, c.color, ch.id, ch.title
          ORDER BY c.position, ch.position, ch.id
        `).all<{ courseId: number; courseTitle: string; color: string; chapterId: number; chapterTitle: string; answered: number; correct: number }>(),
      ]);
      const totalAnswers = Number(summary?.totalAnswers ?? 0);
      return Response.json({
        role: "admin",
        summary: {
          learnerCount: Number(summary?.learnerCount ?? 0),
          attemptCount: Number(summary?.attemptCount ?? 0),
          correctAnswers: Number(summary?.correctAnswers ?? 0),
          totalAnswers,
          accuracy: totalAnswers ? Math.round((Number(summary?.correctAnswers ?? 0) / totalAnswers) * 100) : 0,
        },
        learnerStats: learners.results.map((learner) => ({
          ...learner,
          attemptCount: Number(learner.attemptCount),
          correctAnswers: Number(learner.correctAnswers),
          totalAnswers: Number(learner.totalAnswers),
          accuracy: Number(learner.totalAnswers) ? Math.round((Number(learner.correctAnswers) / Number(learner.totalAnswers)) * 100) : 0,
        })),
        chapterStats: chapters.results.map((chapter) => ({
          ...chapter,
          answered: Number(chapter.answered),
          correct: Number(chapter.correct),
          accuracy: Number(chapter.answered) ? Math.round((Number(chapter.correct) / Number(chapter.answered)) * 100) : 0,
        })),
      });
    }

    const [summary, history, chapters, wrongQuestions, drafts] = await Promise.all([
      db.prepare(`
        SELECT COUNT(*) AS attemptCount, COALESCE(SUM(score), 0) AS correctAnswers,
               COALESCE(SUM(total), 0) AS totalAnswers, MAX(submitted_at) AS lastStudyAt
        FROM course_quiz_attempts WHERE user_id = ?
      `).bind(user.id).first<{ attemptCount: number; correctAnswers: number; totalAnswers: number; lastStudyAt: string | null }>(),
      db.prepare(`
        SELECT a.id, a.score, a.total, a.submitted_at AS submittedAt,
               q.id AS quizId, q.title, q.kind, c.id AS courseId, c.title AS courseTitle, c.color
        FROM course_quiz_attempts a
        JOIN course_quizzes q ON q.id = a.quiz_id
        JOIN courses c ON c.id = q.course_id
        WHERE a.user_id = ? ORDER BY a.submitted_at DESC LIMIT 100
      `).bind(user.id).all<{ id: string; score: number; total: number; submittedAt: string; quizId: number; title: string; kind: string; courseId: number; courseTitle: string; color: string }>(),
      db.prepare(`
        SELECT c.id AS courseId, c.title AS courseTitle, c.color,
               COALESCE(ch.id, 0) AS chapterId, COALESCE(ch.title, 'Chưa phân chương') AS chapterTitle,
               COUNT(r.id) AS answered, COALESCE(SUM(r.is_correct), 0) AS correct
        FROM course_quiz_responses r
        JOIN course_quiz_attempts a ON a.id = r.attempt_id
        JOIN course_questions cq ON cq.id = r.question_id
        JOIN course_quizzes q ON q.id = a.quiz_id
        JOIN courses c ON c.id = q.course_id
        LEFT JOIN chapters ch ON ch.id = cq.chapter_id
        WHERE a.user_id = ?
        GROUP BY c.id, c.title, c.color, ch.id, ch.title
        ORDER BY c.position, ch.position, ch.id
      `).bind(user.id).all<{ courseId: number; courseTitle: string; color: string; chapterId: number; chapterTitle: string; answered: number; correct: number }>(),
      db.prepare(`
        WITH ranked AS (
          SELECT cq.id AS questionId, cq.prompt, q.course_id AS courseId, c.title AS courseTitle,
                 c.color, COALESCE(ch.title, 'Chưa phân chương') AS chapterTitle,
                 r.is_correct AS isCorrect, a.submitted_at AS lastAnsweredAt,
                 SUM(CASE WHEN r.is_correct = 0 THEN 1 ELSE 0 END) OVER (
                   PARTITION BY q.course_id, COALESCE(cq.bank_question_id, -cq.id)
                 ) AS wrongCount,
                 ROW_NUMBER() OVER (
                   PARTITION BY q.course_id, COALESCE(cq.bank_question_id, -cq.id)
                   ORDER BY a.submitted_at DESC, r.id DESC
                 ) AS recencyRank
          FROM course_quiz_responses r
          JOIN course_quiz_attempts a ON a.id = r.attempt_id
          JOIN course_questions cq ON cq.id = r.question_id
          JOIN course_quizzes q ON q.id = a.quiz_id
          JOIN courses c ON c.id = q.course_id
          LEFT JOIN chapters ch ON ch.id = cq.chapter_id
          WHERE a.user_id = ?
        )
        SELECT questionId, prompt, courseId, courseTitle, color, chapterTitle, wrongCount, lastAnsweredAt,
               COUNT(*) OVER() AS totalWrongCount
        FROM ranked WHERE recencyRank = 1 AND isCorrect = 0
        ORDER BY lastAnsweredAt DESC LIMIT 100
      `).bind(user.id).all<{ questionId: number; prompt: string; courseId: number; courseTitle: string; color: string; chapterTitle: string; wrongCount: number; lastAnsweredAt: string; totalWrongCount: number }>(),
      db.prepare(`
        SELECT d.quiz_id AS quizId, q.title AS quizTitle, q.course_id AS courseId,
               c.title AS courseTitle, d.answers_json AS answersJson, d.updated_at AS updatedAt
        FROM course_quiz_drafts d
        JOIN course_quizzes q ON q.id = d.quiz_id
        JOIN courses c ON c.id = q.course_id
        JOIN enrollments e ON e.course_id = c.id AND e.user_id = d.user_id
        WHERE d.user_id = ? AND q.status = 'published' AND q.is_archived = 0 AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id)
          AND (q.kind != 'practice' OR q.created_by = d.user_id)
          AND (e.expires_at IS NULL OR e.expires_at > ?)
        ORDER BY d.updated_at DESC LIMIT 8
      `).bind(user.id, new Date().toISOString()).all<DraftRow>(),
    ]);
    const totalAnswers = Number(summary?.totalAnswers ?? 0);
    return Response.json({
      role: "learner",
      summary: {
        attemptCount: Number(summary?.attemptCount ?? 0),
        correctAnswers: Number(summary?.correctAnswers ?? 0),
        totalAnswers,
        accuracy: totalAnswers ? Math.round((Number(summary?.correctAnswers ?? 0) / totalAnswers) * 100) : 0,
        lastStudyAt: summary?.lastStudyAt ?? null,
        wrongQuestionCount: Number(wrongQuestions.results[0]?.totalWrongCount ?? 0),
      },
      history: history.results,
      chapterStats: chapters.results.map((chapter) => ({
        ...chapter,
        answered: Number(chapter.answered),
        correct: Number(chapter.correct),
        accuracy: Number(chapter.answered) ? Math.round((Number(chapter.correct) / Number(chapter.answered)) * 100) : 0,
      })),
      wrongQuestions: wrongQuestions.results.map((question) => ({ ...question, wrongCount: Number(question.wrongCount) })),
      drafts: drafts.results.map((draft) => ({
        quizId: draft.quizId,
        quizTitle: draft.quizTitle,
        courseId: draft.courseId,
        courseTitle: draft.courseTitle,
        answeredCount: answerCount(draft.answersJson),
        updatedAt: draft.updatedAt,
      })),
    });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tải dữ liệu tiến độ." }, { status: 500 });
  }
}
