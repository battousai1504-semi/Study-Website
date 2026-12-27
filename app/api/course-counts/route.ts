import { requireReadyUser } from "@/db/authz";
import { playableQuestion, QUIZ_VISIBLE, quizVisibleArgs, requireVisibleCourse } from "@/db/access";
import { failure, privateJson as json } from "@/lib/admin-workflows";

/** How many questions one course has. Reads every question of the course, so it is asked only when the course is opened. */
export async function GET(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const course = await requireVisibleCourse(db, user.id, Number(new URL(request.url).searchParams.get("courseId")));
    const [quizzes, bank] = await Promise.all([
      db.prepare(`SELECT q.id, COUNT(cq.id) AS questionCount, COALESCE(SUM(${playableQuestion("cq")}), 0) AS readyCount
        FROM course_quizzes q JOIN courses c ON c.id = q.course_id LEFT JOIN course_questions cq ON cq.quiz_id = q.id
        WHERE q.course_id = ? AND ${QUIZ_VISIBLE} GROUP BY q.id`)
        .bind(course.id, ...quizVisibleArgs(user.id)).all<{ id: number; questionCount: number; readyCount: number }>(),
      course.isOwner ? db.prepare(`SELECT COALESCE(b.chapter_id, 0) AS chapterId, COUNT(*) AS total FROM question_bank_items b
        WHERE b.course_id = ? AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = b.id) GROUP BY b.chapter_id`).bind(course.id).all<{ chapterId: number; total: number }>() : null,
    ]);
    const chapters = bank?.results ?? [];
    return json({ courseId: course.id, bankQuestionCount: chapters.reduce((sum, chapter) => sum + chapter.total, 0), chapters: Object.fromEntries(chapters.map((chapter) => [chapter.chapterId, chapter.total])), quizzes: Object.fromEntries(quizzes.results.map(({ id, ...counts }) => [id, counts])) });
  } catch (error) { return failure(error, "Không thể đếm số câu hỏi."); }
}
