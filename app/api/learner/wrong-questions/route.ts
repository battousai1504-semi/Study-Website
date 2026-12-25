import { requireReadyUser } from "@/db/authz";
import { requireVisibleCourse } from "@/db/access";
import { failure, privateJson as json, readBody } from "@/lib/admin-workflows";
import { createPracticeQuiz } from "@/lib/practice-quiz";
import { findWrongQuestions } from "@/lib/wrong-questions";

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request);
    const course = await requireVisibleCourse(db, user.id, body.courseId);
    const limit = Math.max(1, Math.min(80, Math.floor(Number(body.questionCount) || 40)));
    const { ready, reported } = await findWrongQuestions(db, user.id, course.id);
    if (!ready.length) {
      return json({ error: reported.length
        ? `${reported.length} câu sai đang được báo lỗi. Bạn ôn lại được sau khi chủ khóa kiểm tra xong.`
        : "Bạn không còn câu sai nào cần ôn lại trong khóa học này." }, 422);
    }
    // Oldest mistakes first, so a long list is worked through instead of resampled.
    const items = ready.slice(-limit).reverse();
    const quizId = await createPracticeQuiz(db, { userId: user.id, courseId: course.id, title: `Ôn câu sai ${course.title} · ${items.length} câu`, items });
    return json({ quizId, questionCount: items.length });
  } catch (error) { return failure(error, "Không thể tạo quiz ôn câu sai."); }
}
