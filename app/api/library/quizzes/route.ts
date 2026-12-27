import { requireReadyUser } from "@/db/authz";
import { denied, isId, playableQuestion, requireOwnedQuiz } from "@/db/access";
import type { D1DatabaseLike } from "@/db/runtime";
import { audit, failure, privateJson as json, readBody } from "@/lib/admin-workflows";
import { readQuestion, resolveChapter, UNUSABLE_REASON } from "@/lib/question-input";

type Database = D1DatabaseLike;
const refuse = (message: string, status = 400) => denied(message, status);

// Capture only reports that exist when this review begins. Revision checks keep
// a concurrent reopen/new report pending instead of silently acknowledging it.
async function reportResolution(db: Database, quizId: number, questionIds: number[], userId: string, now: string, thisQuizOnly = false) {
  const ids = JSON.stringify(questionIds);
  const reports = await db.prepare(`SELECT r.id, r.revision FROM course_question_reports r INDEXED BY idx_question_reports_question_user
    WHERE r.status = 'open' AND r.question_id IN
      (SELECT id FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?)))
    UNION SELECT r.id, r.revision FROM course_question_reports r INDEXED BY idx_question_reports_bank_status
    WHERE r.status = 'open' AND r.bank_question_id IN
      (SELECT bank_question_id FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))${thisQuizOnly ? " AND 0" : ""})
  `).bind(quizId, ids, quizId, ids).all<{ id: string; revision: number }>();
  return db.prepare(`UPDATE course_question_reports SET status = 'resolved', resolution_note = 'Chủ khóa đã xem lại câu hỏi.',
    resolved_by = ?, revision = revision + 1, updated_at = ?
    WHERE rowid IN (SELECT r.rowid FROM json_each(?) captured CROSS JOIN course_question_reports r
      WHERE r.id = json_extract(captured.value, '$.id')
      AND r.revision = json_extract(captured.value, '$.revision') AND r.status = 'open')
  `).bind(userId, now, JSON.stringify(reports.results));
}

const answerKey = (question: string) => `(SELECT json_group_array(content) FROM (SELECT TRIM(o.content) AS content FROM course_answer_options o
  WHERE o.question_id = ${question}.id AND o.is_correct = 1 ORDER BY 1))`;

/**
 * Every quiz keeps its own copy of a question. Copies whose correct answer differs from the
 * questions just checked wait for review, so nobody keeps learning the old answer.
 */
const flagOtherAnswers = (db: Database, quizId: number, questionIds: number[], onlyReported: boolean) => db.prepare(`UPDATE course_questions
    SET review_status = 'needs_review', warnings = '["Câu này có trong quiz khác với đáp án đúng khác. Hãy kiểm tra lại đáp án."]'
    WHERE review_status = 'ready' AND id IN (SELECT other.id FROM course_questions checked JOIN course_questions other ON other.bank_question_id = checked.bank_question_id AND other.id != checked.id
      WHERE checked.quiz_id = ? AND checked.id IN (SELECT value FROM json_each(?))
      ${onlyReported ? "AND EXISTS (SELECT 1 FROM course_question_reports r WHERE r.question_id = other.id AND r.status = 'open')" : ""}
      AND ${answerKey("checked")} != ${answerKey("other")})`).bind(quizId, JSON.stringify(questionIds));

const readIds = (value: unknown, action: string) => {
  if (!Array.isArray(value) || !value.length || value.length > 1500 || !value.every(isId)) return refuse(`Chọn từ 1 đến 1.500 câu hỏi hợp lệ để ${action}.`);
  return [...new Set(value)] as number[];
};

export async function POST(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request), now = new Date().toISOString();
    if (!["add", "duplicate-question", "duplicate-quiz", "add-from-bank"].includes(String(body.action))) return json({ error: "Thao tác không hợp lệ." }, 400);
    const quiz = await requireOwnedQuiz(db, user.id, body.quizId), quizId = quiz.id;

    if (body.action === "duplicate-quiz") {
      const copy = await db.prepare(`INSERT INTO course_quizzes (course_id, title, status, kind, created_by, duration_minutes, source_document_id, created_at, updated_at)
        SELECT course_id, title || ' (bản sao)', 'draft', 'manual', ?, duration_minutes, source_document_id, ?, ? FROM course_quizzes WHERE id = ? RETURNING id`)
        .bind(user.id, now, now, quizId).first<{ id: number }>();
      if (!copy) throw new Error("Unable to create quiz copy");
      try {
        // Copy all rows in one transaction, independent of the question count.
        // Normalize positions to make the source-to-copy option mapping unique.
        await db.batch([
          db.prepare(`
            INSERT INTO course_questions (quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
              source_document_id, source_page, source_number, confidence, review_status, warnings)
            SELECT ?, prompt, explanation, ROW_NUMBER() OVER (ORDER BY position, id) - 1,
                   bank_question_id, chapter_id, source_document_id, source_page, source_number,
                   confidence, review_status, warnings
            FROM course_questions WHERE quiz_id = ?
          `).bind(copy.id, quizId),
          db.prepare(`
            INSERT INTO course_answer_options (question_id, content, is_correct, position)
            SELECT target.id, ao.content, ao.is_correct, ao.position
            FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY position, id) - 1 AS copy_position
                  FROM course_questions WHERE quiz_id = ?) source
            JOIN course_questions target ON target.quiz_id = ? AND target.position = source.copy_position
            JOIN course_answer_options ao ON ao.question_id = source.id
          `).bind(quizId, copy.id),
        ]);
      } catch (error) {
        await db.prepare("DELETE FROM course_quizzes WHERE id = ?").bind(copy.id).run();
        throw error;
      }
      return json({ ok: true, quizId: copy.id });
    }

    if (body.action === "add-from-bank") {
      const bankQuestionIds = Array.isArray(body.bankQuestionIds) ? [...new Set(body.bankQuestionIds.map(Number))] : [];
      if (!bankQuestionIds.length) refuse("Chưa chọn câu hỏi từ ngân hàng.", 400);
      if (bankQuestionIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) refuse("ID câu hỏi không hợp lệ.");

      if (bankQuestionIds.length > 1500) refuse("Chỉ được thêm tối đa 1.500 câu mỗi lần.");
      const selection = JSON.stringify(bankQuestionIds);
      const selected = await db.prepare(`
        SELECT COUNT(*) AS total FROM question_bank_items
        WHERE course_id = ? AND id IN (SELECT value FROM json_each(?))
          AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = question_bank_items.id)
      `).bind(quiz.courseId, selection).first<{ total: number }>();
      if (Number(selected?.total) !== bankQuestionIds.length) refuse("Có câu hỏi không tồn tại hoặc không thuộc khóa học của quiz, hoặc đã bị xóa khỏi ngân hàng.");
      const existing = await db.prepare(`
        SELECT id FROM course_questions
        WHERE quiz_id = ? AND bank_question_id IN (SELECT value FROM json_each(?)) LIMIT 1
      `).bind(quizId, selection).first();
      if (existing) refuse("Có câu hỏi đã nằm trong quiz. Hãy tải lại danh sách.", 409);
      const results = await db.batch([
        db.prepare(`
          INSERT INTO course_questions (
            quiz_id, prompt, explanation, position, bank_question_id, chapter_id,
            source_document_id, source_page, source_number, confidence, review_status, warnings
          )
          SELECT ?, b.prompt, b.explanation, start.position + CAST(selected.key AS INTEGER), b.id, b.chapter_id,
                 b.source_document_id, b.source_page, b.source_number, b.confidence,
                 CASE WHEN EXISTS (SELECT 1 FROM course_question_reports r WHERE r.bank_question_id = b.id AND r.status = 'open') THEN 'needs_review' ELSE b.review_status END, b.warnings
          FROM json_each(?) selected
          JOIN question_bank_items b ON b.id = selected.value AND b.course_id = ?
          CROSS JOIN (SELECT COALESCE(MAX(position), -1) + 1 AS position FROM course_questions WHERE quiz_id = ?) start
          WHERE NOT EXISTS (SELECT 1 FROM course_questions cq WHERE cq.quiz_id = ? AND cq.bank_question_id IN (SELECT value FROM json_each(?)))
            AND EXISTS (SELECT 1 FROM course_quizzes WHERE id = ? AND is_archived = 0)
            AND (SELECT COUNT(*) FROM question_bank_items WHERE course_id = ? AND id IN (SELECT value FROM json_each(?))
          AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = question_bank_items.id)) = ?
          RETURNING id, bank_question_id AS bankQuestionId
        `).bind(quizId, selection, quiz.courseId, quizId, quizId, selection, quizId, quiz.courseId, selection, bankQuestionIds.length),
        // changes() connects each guarded step inside D1's atomic batch. A stale
        // selection must not produce a partial insertion.
        db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ? AND changes() = ?")
          .bind(now, quizId, bankQuestionIds.length),
        db.prepare(`
          INSERT INTO course_answer_options (question_id, content, is_correct, position)
          SELECT cq.id, o.content, o.is_correct, o.position
          FROM course_questions cq JOIN question_bank_options o ON o.bank_question_id = cq.bank_question_id
          WHERE cq.quiz_id = ? AND cq.bank_question_id IN (SELECT value FROM json_each(?))
            AND changes() = 1
            AND NOT EXISTS (SELECT 1 FROM course_answer_options ao WHERE ao.question_id = cq.id)
        `).bind(quizId, selection),
      ]);
      const addedCount = (results[0] as { results: { id: number }[] }).results.length;
      if (addedCount !== bankQuestionIds.length) refuse("Quiz hoặc ngân hàng vừa thay đổi. Hãy tải lại danh sách trước khi thêm.", 409);
      const inserted = (results[0] as { results: { id: number; bankQuestionId: number }[] }).results;
      return json({ ok: true, addedCount, questionId: inserted.find((q) => q.bankQuestionId === bankQuestionIds[0])?.id });
    }

    // Both remaining actions append one finished question, stored in the bank and in the quiz together.
    let content, chapterId: number | null;
    if (body.action === "add") {
      content = readQuestion(body);
      chapterId = await resolveChapter(db, quiz.courseId, body);
    } else {
      const source = isId(body.questionId) ? await db.prepare("SELECT prompt, explanation, chapter_id AS chapterId FROM course_questions WHERE id = ? AND quiz_id = ?")
        .bind(body.questionId, quizId).first<{ prompt: string; explanation: string; chapterId: number | null }>() : null;
      if (!source) return json({ error: "Không tìm thấy câu hỏi." }, 404);
      const options = await db.prepare("SELECT content, is_correct AS isCorrect FROM course_answer_options WHERE question_id = ? ORDER BY position, id")
        .bind(body.questionId).all<{ content: string; isCorrect: number }>();
      content = readQuestion({ ...source, options: options.results.map((option) => option.content), answers: options.results.flatMap((option, index) => option.isCorrect ? [index] : []) });
      chapterId = source.chapterId;
    }
    const bankItem = await db.prepare(`INSERT INTO question_bank_items (course_id, chapter_id, prompt, explanation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
      .bind(quiz.courseId, chapterId, content.prompt, content.explanation, now, now).first<{ id: number }>();
    try {
      const options = JSON.stringify(content.options);
      const results = await db.batch([
        db.prepare(`INSERT INTO question_bank_options (bank_question_id, content, is_correct, position)
          SELECT ?, json_extract(value, '$.content'), json_extract(value, '$.isCorrect'), CAST(key AS INTEGER) FROM json_each(?)`).bind(bankItem!.id, options),
        db.prepare(`INSERT INTO course_questions (quiz_id, prompt, explanation, chapter_id, bank_question_id, position)
          VALUES (?, ?, ?, ?, ?, COALESCE((SELECT MAX(position) + 1 FROM course_questions WHERE quiz_id = ?), 0)) RETURNING id`)
          .bind(quizId, content.prompt, content.explanation, chapterId, bankItem!.id, quizId),
        db.prepare(`INSERT INTO course_answer_options (question_id, content, is_correct, position)
          SELECT cq.id, o.content, o.is_correct, o.position FROM course_questions cq JOIN question_bank_options o ON o.bank_question_id = cq.bank_question_id
          WHERE cq.quiz_id = ? AND cq.bank_question_id = ?`).bind(quizId, bankItem!.id),
        db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ?").bind(now, quizId),
      ]) as { results: { id: number }[] }[];
      return json({ ok: true, questionId: results[1].results[0].id });
    } catch (error) {
      await db.prepare("DELETE FROM question_bank_items WHERE id = ?").bind(bankItem!.id).run().catch(() => undefined);
      throw error;
    }
  } catch (error) { return failure(error, "Không thể thêm nội dung quiz."); }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request), action = String(body.action), now = new Date().toISOString();
    if (!["question", "meta", "publish", "unpublish", "move", "approve", "approve-many"].includes(action)) return json({ error: "Thao tác không hợp lệ." }, 400);
    const quiz = await requireOwnedQuiz(db, user.id, body.quizId), quizId = quiz.id;

    if (action === "meta") {
      const title = String(body.title ?? "").trim();
      if (!title || title.length > 200) return json({ error: "Nhập tên quiz, tối đa 200 ký tự." }, 400);
      const duration = body.durationMinutes === undefined ? null : Math.max(0, Math.min(600, Math.floor(Number(body.durationMinutes) || 0)));
      await db.prepare("UPDATE course_quizzes SET title = ?, duration_minutes = COALESCE(?, duration_minutes), updated_at = ? WHERE id = ?").bind(title, duration, now, quizId).run();
      return json({ ok: true });
    }
    if (action === "publish") {
      // Unfinished questions are simply left out while studying, so they do not block the rest.
      const stats = await db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(${playableQuestion("cq")}), 0) AS ready FROM course_questions cq WHERE cq.quiz_id = ?`)
        .bind(quizId).first<{ total: number; ready: number }>();
      if (!stats?.ready) return json({ error: stats?.total ? "Quiz chưa có câu nào hoàn chỉnh. Hãy sửa ít nhất một câu trước khi cho bạn học thấy." : "Quiz chưa có câu hỏi." }, 409);
      await db.batch([db.prepare("UPDATE course_quizzes SET status = 'published', updated_at = ? WHERE id = ?").bind(now, quizId), audit(db, user.id, "quiz.publish", "quiz", quizId)]);
      return json({ ok: true, readyCount: Number(stats.ready), skippedCount: Number(stats.total) - Number(stats.ready) });
    }
    if (action === "unpublish") {
      await db.batch([db.prepare("UPDATE course_quizzes SET status = 'draft', updated_at = ? WHERE id = ?").bind(now, quizId), audit(db, user.id, "quiz.unpublish", "quiz", quizId)]);
      return json({ ok: true });
    }

    if (action === "approve" || action === "approve-many") {
      const ids = readIds(action === "approve" ? [body.questionId] : body.questionIds, "duyệt"), encoded = JSON.stringify(ids);
      const rows = await db.prepare(`SELECT cq.id, cq.source_number AS sourceNumber, ${UNUSABLE_REASON} AS reason
        FROM course_questions cq WHERE cq.quiz_id = ? AND cq.id IN (SELECT value FROM json_each(?))`)
        .bind(quizId, encoded).all<{ id: number; sourceNumber: number | null; reason: string | null }>();
      if (rows.results.length !== ids.length) return json({ error: "Có câu hỏi không tồn tại hoặc không thuộc quiz này. Chưa duyệt câu nào." }, 404);
      const rejected = rows.results.filter((row) => row.reason), bad = new Set(rejected.map((row) => row.id));
      if (action === "approve" && rejected.length) return json({ error: `Chưa duyệt được câu này. ${rejected[0].reason}` }, 400);
      const approvedIds = ids.filter((id) => !bad.has(id)), approved = JSON.stringify(approvedIds);
      if (approvedIds.length) await db.batch([
        flagOtherAnswers(db, quizId, approvedIds, true),
        db.prepare(`UPDATE course_questions SET review_status = 'ready', warnings = '[]', confidence = 100 WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))`).bind(quizId, approved),
        db.prepare(`UPDATE question_bank_items SET review_status = 'ready', warnings = '[]', confidence = 100, updated_at = ?
          WHERE course_id = ? AND id IN (SELECT bank_question_id FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?)))`).bind(now, quiz.courseId, quizId, approved),
        await reportResolution(db, quizId, approvedIds, user.id, now),
        db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ?").bind(now, quizId),
      ]);
      return json({ ok: true, approvedIds, rejected });
    }

    const current = isId(body.questionId) ? await db.prepare("SELECT id, position, bank_question_id AS bankQuestionId FROM course_questions WHERE id = ? AND quiz_id = ?")
      .bind(body.questionId, quizId).first<{ id: number; position: number; bankQuestionId: number | null }>() : null;
    if (!current) return json({ error: "Không tìm thấy câu hỏi." }, 404);
    if (action === "move") {
      const up = body.direction === -1;
      const target = await db.prepare(`SELECT id, position FROM course_questions WHERE quiz_id = ? AND (position, id) ${up ? "<" : ">"} (?, ?) ORDER BY position ${up ? "DESC" : "ASC"}, id ${up ? "DESC" : "ASC"} LIMIT 1`)
        .bind(quizId, current.position, current.id).first<{ id: number; position: number }>();
      if (target) await db.batch([
        db.prepare("UPDATE course_questions SET position = ? WHERE id = ?").bind(current.position, target.id),
        db.prepare("UPDATE course_questions SET position = ? WHERE id = ?").bind(target.position, current.id),
      ]);
      return json({ ok: true });
    }

    // Save one question. The quiz stays visible and earlier attempts keep their score.
    const content = readQuestion(body), chapterId = await resolveChapter(db, quiz.courseId, body);
    const [before, resolveReports, attempted] = await Promise.all([
      db.prepare("SELECT id, content, is_correct AS isCorrect FROM course_answer_options WHERE question_id = ? ORDER BY position, id").bind(current.id).all<{ id: number; content: string; isCorrect: number }>(),
      reportResolution(db, quizId, [current.id], user.id, now, body.onlyThisQuiz === true),
      db.prepare("SELECT 1 AS found FROM course_quiz_responses WHERE question_id = ? LIMIT 1").bind(current.id).first(),
    ]);
    const key = (options: { content: string; isCorrect: unknown }[]) => JSON.stringify(options.filter((option) => option.isCorrect).map((option) => option.content.trim()).sort());
    const correctedAt = attempted && key(before.results) !== key(content.options) ? now : null;
    // Reuse option rows (same text first, then any left over): stored answers point at them.
    const free = [...before.results];
    const take = (match: (option: { content: string }) => boolean) => { const index = free.findIndex(match); return index < 0 ? null : free.splice(index, 1)[0].id; };
    const rows = content.options.map((option) => ({ ...option, id: take((old) => old.content.trim() === option.content) }));
    for (const row of rows) row.id ??= take(() => true);
    const removed = JSON.stringify(free.map((option) => option.id)), kept = JSON.stringify(rows.map((row, position) => ({ ...row, position })));

    // "Chỉ sửa ở quiz này": the question gets its own bank item, so the shared one and the other quizzes stay as they are.
    const shared = body.onlyThisQuiz === true ? null : current.bankQuestionId;
    let bankQuestionId = shared;
    if (!bankQuestionId) {
      bankQuestionId = (await db.prepare(`INSERT INTO question_bank_items (course_id, chapter_id, prompt, explanation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
        .bind(quiz.courseId, chapterId, content.prompt, content.explanation, now, now).first<{ id: number }>())!.id;
    }
    try {
      await db.batch([
        db.prepare("UPDATE question_bank_items SET chapter_id = ?, prompt = ?, explanation = ?, confidence = 100, review_status = 'ready', warnings = '[]', updated_at = ? WHERE id = ?")
          .bind(chapterId, content.prompt, content.explanation, now, bankQuestionId),
        db.prepare("DELETE FROM question_bank_options WHERE bank_question_id = ?").bind(bankQuestionId),
        db.prepare(`INSERT INTO question_bank_options (bank_question_id, content, is_correct, position)
          SELECT ?, json_extract(value, '$.content'), json_extract(value, '$.isCorrect'), CAST(key AS INTEGER) FROM json_each(?)`).bind(bankQuestionId, JSON.stringify(content.options)),
        db.prepare(`UPDATE course_questions SET prompt = ?, explanation = ?, chapter_id = ?, bank_question_id = ?, confidence = 100, review_status = 'ready', warnings = '[]',
          corrected_at = COALESCE(?, corrected_at) WHERE id = ?`).bind(content.prompt, content.explanation, chapterId, bankQuestionId, correctedAt, current.id),
        db.prepare("UPDATE course_quiz_responses SET selected_option_id = NULL WHERE selected_option_id IN (SELECT value FROM json_each(?))").bind(removed),
        db.prepare("DELETE FROM course_answer_options WHERE question_id = ? AND id IN (SELECT value FROM json_each(?))").bind(current.id, removed),
        db.prepare(`UPDATE course_answer_options SET (content, is_correct, position) = (SELECT json_extract(j.value, '$.content'), json_extract(j.value, '$.isCorrect'), json_extract(j.value, '$.position')
            FROM json_each(?) j WHERE json_extract(j.value, '$.id') = course_answer_options.id)
          WHERE question_id = ? AND id IN (SELECT json_extract(value, '$.id') FROM json_each(?))`).bind(kept, current.id, kept),
        db.prepare(`INSERT INTO course_answer_options (question_id, content, is_correct, position)
          SELECT ?, json_extract(value, '$.content'), json_extract(value, '$.isCorrect'), json_extract(value, '$.position') FROM json_each(?) WHERE json_extract(value, '$.id') IS NULL`).bind(current.id, kept),
        flagOtherAnswers(db, quizId, [current.id], false),
        resolveReports,
        db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ?").bind(now, quizId),
      ]);
    } catch (error) {
      if (!shared) await db.prepare("DELETE FROM question_bank_items WHERE id = ?").bind(bankQuestionId).run().catch(() => undefined);
      throw error;
    }
    return json({ ok: true, questionId: current.id, corrected: Boolean(correctedAt) });
  } catch (error) { return failure(error, "Không thể cập nhật quiz."); }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await requireReadyUser(request);
    const body = await readBody(request);
    if (body.questionIds !== undefined && body.questionId !== undefined) return json({ error: "Yêu cầu xóa không hợp lệ." }, 400);
    const ids = readIds(body.questionIds ?? [body.questionId], "xóa"), encoded = JSON.stringify(ids);
    const { id: quizId } = await requireOwnedQuiz(db, user.id, body.quizId);
    const found = await db.prepare("SELECT COUNT(*) AS total FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))").bind(quizId, encoded).first<{ total: number }>();
    if (Number(found?.total) !== ids.length) return json({ error: "Có câu đã bị xóa hoặc không thuộc quiz này. Hãy tải lại danh sách; chưa xóa câu nào." }, 404);
    // Checked inside the atomic batch: someone may submit between the read above and this write.
    const [removed] = await db.batch([
      db.prepare(`DELETE FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))
        AND NOT EXISTS (SELECT 1 FROM course_quiz_attempts WHERE quiz_id = ? AND user_id != ?)
        AND (SELECT COUNT(*) FROM course_questions WHERE quiz_id = ? AND id IN (SELECT value FROM json_each(?))) = ? RETURNING id`)
        .bind(quizId, encoded, quizId, user.id, quizId, encoded, ids.length),
      db.prepare("UPDATE course_quizzes SET updated_at = ? WHERE id = ? AND changes() > 0").bind(new Date().toISOString(), quizId),
    ]) as { results: { id: number }[] }[];
    const deletedIds = removed.results.map((row) => Number(row.id));
    if (!deletedIds.length) return json({ error: "Đã có bạn học làm quiz này nên không xóa câu được, để giữ đúng kết quả của họ. Bạn vẫn sửa được nội dung câu." }, 409);
    return json({ ok: true, deletedIds });
  } catch (error) { return failure(error, "Không thể xóa câu hỏi."); }
}
