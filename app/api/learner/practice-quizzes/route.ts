import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireReadyUser } from "@/db/authz";

type BankQuestionRow = {
  id: number;
  chapterId: number | null;
  prompt: string;
  explanation: string;
  sourceDocumentId: string | null;
  sourcePage: number | null;
  sourceNumber: number | null;
};

const QUESTION_INSERT_BATCH_SIZE = 40;

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    if (user.role !== "learner") {
      return Response.json({ error: "Chỉ learner mới có thể tự tạo đề luyện tập." }, { status: 403 });
    }
    const body = await request.json() as {
      courseId?: number;
      questionCount?: number;
      durationMinutes?: number;
      chapterIds?: number[];
    };
    const courseId = Number(body.courseId);
    const questionCount = Math.max(1, Math.min(200, Math.floor(Number(body.questionCount) || 20)));
    const durationMinutes = Math.max(0, Math.min(180, Math.floor(Number(body.durationMinutes) || 0)));
    const chapterIds = [...new Set((Array.isArray(body.chapterIds) ? body.chapterIds : [])
      .map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(0, 50);
    const course = await db.prepare(`
      SELECT c.id, c.title FROM courses c JOIN enrollments e ON e.course_id = c.id
      WHERE c.id = ? AND c.status = 'published' AND NOT EXISTS (SELECT 1 FROM course_archives ca WHERE ca.course_id = c.id) AND e.user_id = ?
        AND (e.expires_at IS NULL OR e.expires_at > ?)
    `).bind(courseId, user.id, new Date().toISOString()).first<{ id: number; title: string }>();
    if (!course) return Response.json({ error: "Bạn chưa được cấp quyền hoặc quyền học khóa này đã hết hạn." }, { status: 403 });

    // Remove incomplete practice quizzes left behind by an interrupted request.
    await db.prepare(`
      DELETE FROM course_quizzes
      WHERE course_id = ? AND kind = 'practice' AND created_by = ?
        AND NOT EXISTS (
          SELECT 1 FROM course_questions cq WHERE cq.quiz_id = course_quizzes.id
        )
    `).bind(courseId, user.id).run();

    if (chapterIds.length) {
      const placeholders = chapterIds.map(() => "?").join(",");
      const valid = await db.prepare(`SELECT COUNT(*) AS total FROM chapters WHERE course_id = ? AND id IN (${placeholders})`)
        .bind(courseId, ...chapterIds).first<{ total: number }>();
      if (Number(valid?.total ?? 0) !== chapterIds.length) {
        return Response.json({ error: "Có chương không thuộc khóa học này." }, { status: 400 });
      }
    }

    const chapterFilter = chapterIds.length ? `AND b.chapter_id IN (${chapterIds.map(() => "?").join(",")})` : "";
    const bankQuestions = await db.prepare(`
      SELECT b.id, b.chapter_id AS chapterId, b.prompt, b.explanation,
             b.source_document_id AS sourceDocumentId, b.source_page AS sourcePage,
             b.source_number AS sourceNumber
      FROM question_bank_items b
      WHERE b.course_id = ? AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = b.id) AND b.review_status = 'ready' AND NOT EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = b.id AND r.status = 'open') ${chapterFilter}
        AND EXISTS (SELECT 1 FROM question_bank_options o WHERE o.bank_question_id = b.id AND o.is_correct = 1)
        AND EXISTS (
          SELECT 1 FROM course_questions cq
          JOIN course_quizzes q ON q.id = cq.quiz_id
          WHERE cq.bank_question_id = b.id AND q.status = 'published' AND q.kind != 'practice' AND q.is_archived = 0
        )
      ORDER BY RANDOM() LIMIT ?
    `).bind(courseId, ...chapterIds, questionCount).all<BankQuestionRow>();
    if (!bankQuestions.results.length) {
      return Response.json({ error: "Chưa có câu hỏi đã duyệt trong phạm vi chương bạn chọn." }, { status: 422 });
    }

    const now = new Date().toISOString();
    const title = `Luyện tập ${course.title} · ${bankQuestions.results.length} câu`;
    const quiz = await db.prepare(`
      INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, created_at, updated_at)
      VALUES (?, ?, 'published', 'practice', ?, ?, ?, ?) RETURNING id
    `).bind(courseId, title, user.id, durationMinutes, now, now).first<{ id: number }>();

    if (!quiz) throw new Error("Practice quiz could not be created.");

    try {
      for (let offset = 0; offset < bankQuestions.results.length; offset += QUESTION_INSERT_BATCH_SIZE) {
        const questionBatch = bankQuestions.results.slice(offset, offset + QUESTION_INSERT_BATCH_SIZE);
        await db.batch(questionBatch.map((question, batchPosition) => db.prepare(`
          INSERT INTO course_questions (
            quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
            source_document_id, source_page, source_number, confidence, review_status, warnings
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 100, 'ready', '[]')
        `).bind(
          quiz.id,
          question.prompt,
          question.explanation,
          offset + batchPosition,
          question.id,
          question.chapterId,
          question.sourceDocumentId,
          question.sourcePage,
          question.sourceNumber,
        )));
      }

      await db.prepare(`
        INSERT INTO course_answer_options (question_id, content, is_correct, position)
        SELECT cq.id, o.content, o.is_correct, ROW_NUMBER() OVER (PARTITION BY cq.id ORDER BY RANDOM()) - 1
        FROM course_questions cq
        JOIN question_bank_options o ON o.bank_question_id = cq.bank_question_id
        WHERE cq.quiz_id = ?
      `).bind(quiz.id).run();
    } catch (error) {
      try {
        await db.prepare("DELETE FROM course_quizzes WHERE id = ? AND kind = 'practice' AND created_by = ?")
          .bind(quiz.id, user.id).run();
      } catch (cleanupError) {
        console.error("Unable to clean up incomplete practice quiz", cleanupError);
      }
      throw error;
    }

    return Response.json({ quizId: quiz.id, questionCount: bankQuestions.results.length });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể tạo đề luyện tập." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    if (user.role !== "learner") {
      return Response.json({ error: "Chỉ learner mới có thể xóa quiz cá nhân." }, { status: 403 });
    }

    const body = await request.json() as { quizId?: number };
    const quizId = Number(body.quizId);
    if (!Number.isInteger(quizId) || quizId <= 0) {
      return Response.json({ error: "Quiz không hợp lệ." }, { status: 400 });
    }

    const ownedQuiz = await db.prepare(`
      SELECT id FROM course_quizzes
      WHERE id = ? AND kind = 'practice' AND created_by = ? AND is_archived = 0
    `).bind(quizId, user.id).first<{ id: number }>();
    if (!ownedQuiz) {
      return Response.json({ error: "Không tìm thấy quiz cá nhân của bạn." }, { status: 404 });
    }

    await db.prepare(`
      UPDATE course_quizzes SET is_archived = 1, updated_at = ?
      WHERE id = ? AND kind = 'practice' AND created_by = ?
    `).bind(new Date().toISOString(), quizId, user.id).run();

    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể xóa quiz cá nhân." }, { status: 500 });
  }
}
