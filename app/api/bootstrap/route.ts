import { requireUser } from "@/db/authz";
import { seedLearningContent } from "@/db/setup";

type CourseRow = { id: number; code: string; title: string; description: string; color: string; status: "draft" | "published"; position: number };
type ChapterRow = { id: number; courseId: number; title: string; position: number };
type LessonRow = { id: number; chapterId: number; title: string; summary: string; durationMinutes: number; status: "draft" | "published"; position: number };
type FlashcardRow = { id: number; front: string; back: string; result: "again" | "remembered" | null };
type QuestionRow = { id: number; prompt: string; explanation: string; quizId: number; optionId: number; option: string; isCorrect: number; optionPosition: number };

export async function GET(request: Request) {
  try {
    const { db, user } = await requireUser(request);
    await seedLearningContent(db, user.id);
    if (user.role === "learner") {
      const now = new Date().toISOString();
      const published = await db.prepare("SELECT id FROM courses WHERE status = 'published'").all<{ id: number }>();
      for (const course of published.results) await db.prepare("INSERT OR IGNORE INTO enrollments (user_id, course_id, enrolled_at) VALUES (?, ?, ?)").bind(user.id, course.id, now).run();
    }
    const [coursesResult, chaptersResult, lessonsResult, progressResult, cardsResult, questionsResult, documentsResult, attemptsResult, usersResult] = await Promise.all([
      db.prepare(user.role === "admin" ? "SELECT id, code, title, description, color, status, position FROM courses ORDER BY position, id" : "SELECT c.id, c.code, c.title, c.description, c.color, c.status, c.position FROM courses c JOIN enrollments e ON e.course_id = c.id WHERE e.user_id = ? AND c.status = 'published' ORDER BY c.position, c.id").bind(...(user.role === "admin" ? [] : [user.id])).all<CourseRow>(),
      db.prepare("SELECT id, course_id AS courseId, title, position FROM chapters ORDER BY position, id").all<ChapterRow>(),
      db.prepare(user.role === "admin" ? "SELECT id, chapter_id AS chapterId, title, summary, duration_minutes AS durationMinutes, status, position FROM lessons ORDER BY position, id" : "SELECT id, chapter_id AS chapterId, title, summary, duration_minutes AS durationMinutes, status, position FROM lessons WHERE status = 'published' ORDER BY position, id").all<LessonRow>(),
      db.prepare("SELECT lesson_id AS lessonId FROM lesson_progress WHERE user_id = ?").bind(user.id).all<{ lessonId: number }>(),
      db.prepare("SELECT f.id, f.front, f.back, r.result FROM flashcards f LEFT JOIN flashcard_reviews r ON r.flashcard_id = f.id AND r.user_id = ? WHERE f.status = 'published' OR ? = 'admin' ORDER BY f.position, f.id").bind(user.id, user.role).all<FlashcardRow>(),
      db.prepare("SELECT q.id, q.prompt, q.explanation, q.quiz_id AS quizId, ao.id AS optionId, ao.content AS option, ao.is_correct AS isCorrect, ao.position AS optionPosition FROM questions q JOIN quizzes z ON z.id = q.quiz_id JOIN answer_options ao ON ao.question_id = q.id WHERE z.status = 'published' OR ? = 'admin' ORDER BY q.position, q.id, ao.position").bind(user.role).all<QuestionRow>(),
      db.prepare("SELECT id, name, size, created_at AS createdAt FROM documents ORDER BY created_at DESC").all<{ id: string; name: string; size: number; createdAt: string }>(),
      db.prepare("SELECT qa.id, qa.score, qa.total, qa.submitted_at AS submittedAt, q.title FROM quiz_attempts qa JOIN quizzes q ON q.id = qa.quiz_id WHERE qa.user_id = ? ORDER BY qa.submitted_at DESC LIMIT 8").bind(user.id).all<{ id: string; score: number; total: number; submittedAt: string; title: string }>(),
      user.role === "admin" ? db.prepare("SELECT id, email, display_name AS displayName, role, created_at AS createdAt FROM users ORDER BY created_at DESC").all<{ id: string; email: string; displayName: string; role: "admin" | "learner"; createdAt: string }>() : Promise.resolve({ results: [] }),
    ]);
    const completed = new Set(progressResult.results.map((row) => row.lessonId));
    const chapters = chaptersResult.results;
    const lessons = lessonsResult.results;
    const coursePayload = coursesResult.results.map((course) => {
      const courseChapters = chapters.filter((chapter) => chapter.courseId === course.id).map((chapter) => ({
        id: chapter.id,
        title: chapter.title,
        position: chapter.position,
        lessons: lessons.filter((lesson) => lesson.chapterId === chapter.id).map((lesson) => ({ id: lesson.id, title: lesson.title, duration: `${lesson.durationMinutes} phút`, durationMinutes: lesson.durationMinutes, completed: completed.has(lesson.id), summary: lesson.summary, status: lesson.status, position: lesson.position })),
      }));
      const allLessons = courseChapters.flatMap((chapter) => chapter.lessons);
      const progress = allLessons.length ? Math.round((allLessons.filter((lesson) => lesson.completed).length / allLessons.length) * 100) : 0;
      return { ...course, progress, students: 0, chapters: courseChapters };
    });
    const groupedQuestions = new Map<number, { id: number; prompt: string; explanation: string; quizId: number; options: { id: number; content: string; isCorrect: boolean; position: number }[] }>();
    for (const row of questionsResult.results) {
      const question = groupedQuestions.get(row.id) ?? { id: row.id, prompt: row.prompt, explanation: row.explanation, quizId: row.quizId, options: [] };
      question.options.push({ id: row.optionId, content: row.option, isCorrect: Boolean(row.isCorrect), position: row.optionPosition });
      groupedQuestions.set(row.id, question);
    }
    return Response.json({
      user,
      courses: coursePayload,
      flashcards: cardsResult.results.map((card) => ({ id: card.id, front: card.front, back: card.back, mastered: card.result === "remembered" })),
      questions: [...groupedQuestions.values()].map((question) => ({ id: question.id, quizId: question.quizId, prompt: question.prompt, options: question.options.map((option) => option.content), optionIds: question.options.map((option) => option.id), answer: question.options.findIndex((option) => option.isCorrect), explanation: question.explanation })),
      documents: documentsResult.results.map((document) => ({ ...document, createdAt: new Date(document.createdAt).toLocaleDateString("vi-VN") })),
      quizHistory: attemptsResult.results,
      users: usersResult.results,
    });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(error);
    return Response.json({ error: "Unable to load StudyFlow data" }, { status: 500 });
  }
}
