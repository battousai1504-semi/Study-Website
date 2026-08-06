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
      WHERE c.id = ? AND c.status = 'published' AND e.user_id = ?
        AND (e.expires_at IS NULL OR e.expires_at > ?)
    `).bind(courseId, user.id, new Date().toISOString()).first<{ id: number; title: string }>();
    if (!course) return Response.json({ error: "Bạn chưa được cấp quyền hoặc quyền học khóa này đã hết hạn." }, { status: 403 });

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
      WHERE b.course_id = ? AND b.review_status = 'ready' ${chapterFilter}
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

    for (const [position, bankQuestion] of bankQuestions.results.entries()) {
      const question = await db.prepare(`
        INSERT INTO course_questions (
          quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
          source_document_id, source_page, source_number, confidence, review_status, warnings
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 100, 'ready', '[]') RETURNING id
      `).bind(
        quiz!.id,
        bankQuestion.prompt,
        bankQuestion.explanation,
        position,
        bankQuestion.id,
        bankQuestion.chapterId,
        bankQuestion.sourceDocumentId,
        bankQuestion.sourcePage,
        bankQuestion.sourceNumber,
      ).first<{ id: number }>();
      const options = await db.prepare(`
        SELECT content, is_correct AS isCorrect, position
        FROM question_bank_options WHERE bank_question_id = ? ORDER BY position
      `).bind(bankQuestion.id).all<{ content: string; isCorrect: number; position: number }>();
      await db.batch(options.results.map((option) => db.prepare(`
        INSERT INTO course_answer_options (question_id, content, is_correct, position)
        VALUES (?, ?, ?, ?)
      `).bind(question!.id, option.content, option.isCorrect, option.position)));
    }

    return Response.json({ quizId: quiz!.id, questionCount: bankQuestions.results.length });
  } catch (error) {
    if (error instanceof Response) return error;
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
    console.error(error);
    return Response.json({ error: "Không thể xóa quiz cá nhân." }, { status: 500 });
  }
}
