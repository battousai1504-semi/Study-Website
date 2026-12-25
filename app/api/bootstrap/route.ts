import { requireUser } from "@/db/authz";
import { BANK_ITEM_REPORTED, COURSE_VISIBLE, courseVisibleArgs, hasOpenReport, playableQuestion, PRACTICE_BANK_ITEM, QUIZ_VISIBLE, quizVisibleArgs, type Sharing } from "@/db/access";
import { failure, privateJson as json } from "@/lib/admin-workflows";

type CourseRow = {
  id: number; code: string; title: string; description: string; color: string; sharing: Sharing; isArchived: number; isOwner: number;
  ownerName: string | null; sharedCount: number; practiceQuestionCount: number; bankQuestionCount: number; updatedAt: string; lastStudiedAt: string | null;
};
type DocumentRow = { id: string; courseId: number; name: string; size: number; createdAt: string; isVisibleToLearners: number };
type ChapterRow = { id: number; courseId: number; title: string; position: number; questionCount: number };
type QuizRow = {
  id: number; courseId: number; title: string; status: "draft" | "published"; sourceDocumentId: string | null; kind: "full" | "manual" | "practice"; durationMinutes: number;
  attemptCount: number; userAttemptCount: number; lastScore: number | null; lastTotal: number | null; questionCount: number; readyCount: number; importWarningCount: number;
  hasDraft: number; hasStudyProgress: number; updatedAt: string;
};

/** Everything the signed-in person can open: their own courses plus the ones shared with them. */
export async function GET(request: Request) {
  try {
    const { db, user } = await requireUser(request);
    if (user.mustChangePassword) return json({ user, courses: [], questionReportCount: 0, pendingMemberCount: 0 });
    const mine = user.id, visible = `(c.created_by = ? OR ${COURSE_VISIBLE})`, visibleArgs = [mine, ...courseVisibleArgs(mine)];
    const [courses, documents, chapters, quizzes, reports, pending, account] = await Promise.all([
      db.prepare(`SELECT c.id, c.code, c.title, c.description, c.color, c.sharing, c.updated_at AS updatedAt, c.created_by = ? AS isOwner, owner.display_name AS ownerName,
          EXISTS (SELECT 1 FROM course_archives a WHERE a.course_id = c.id) AS isArchived,
          (SELECT COUNT(*) FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.course_id = c.id AND u.is_active = 1) AS sharedCount,
          (SELECT COUNT(*) FROM question_bank_items b WHERE b.course_id = c.id AND ${PRACTICE_BANK_ITEM} AND NOT ${BANK_ITEM_REPORTED}) AS practiceQuestionCount,
          CASE WHEN c.created_by = ? THEN (SELECT COUNT(*) FROM question_bank_items b WHERE b.course_id = c.id AND NOT EXISTS (SELECT 1 FROM question_bank_archives a WHERE a.bank_question_id = b.id)) ELSE 0 END AS bankQuestionCount,
          (SELECT MAX(a.submitted_at) FROM course_quiz_attempts a JOIN course_quizzes q ON q.id = a.quiz_id WHERE a.user_id = ? AND q.course_id = c.id) AS lastStudiedAt
        FROM courses c LEFT JOIN users owner ON owner.id = c.created_by WHERE ${visible} ORDER BY c.position, c.id`)
        .bind(mine, mine, mine, mine, ...visibleArgs).all<CourseRow>(),
      db.prepare(`SELECT d.id, d.course_id AS courseId, d.name, d.size, d.created_at AS createdAt, d.is_visible_to_learners AS isVisibleToLearners
        FROM documents d JOIN courses c ON c.id = d.course_id WHERE ${visible} AND (c.created_by = ? OR d.is_visible_to_learners = 1) ORDER BY d.created_at DESC`)
        .bind(...visibleArgs, mine).all<DocumentRow>(),
      db.prepare(`SELECT ch.id, ch.course_id AS courseId, ch.title, ch.position,
          (SELECT COUNT(*) FROM question_bank_items b WHERE b.chapter_id = ch.id AND ${PRACTICE_BANK_ITEM} AND NOT ${BANK_ITEM_REPORTED}) AS questionCount
        FROM chapters ch JOIN courses c ON c.id = ch.course_id WHERE ${visible} ORDER BY ch.course_id, ch.position, ch.id`)
        .bind(mine, ...visibleArgs).all<ChapterRow>(),
      db.prepare(`SELECT q.id, q.course_id AS courseId, q.title, q.status, q.kind, q.duration_minutes AS durationMinutes, q.updated_at AS updatedAt, q.source_document_id AS sourceDocumentId,
          CASE WHEN c.created_by = ? THEN (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id != ?) ELSE 0 END AS attemptCount,
          (SELECT COUNT(*) FROM course_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS userAttemptCount,
          last.score AS lastScore, last.total AS lastTotal,
          (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id) AS questionCount,
          (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id AND ${playableQuestion("cq")}) AS readyCount,
          CASE WHEN c.created_by = ? AND q.kind != 'practice' THEN (SELECT COUNT(*) FROM course_questions cq WHERE cq.quiz_id = q.id AND (cq.review_status = 'needs_review' OR ${hasOpenReport("cq")})) ELSE 0 END AS importWarningCount,
          EXISTS (SELECT 1 FROM course_quiz_drafts d WHERE d.quiz_id = q.id AND d.user_id = ?) AS hasDraft,
          EXISTS (SELECT 1 FROM course_study_progress p WHERE p.quiz_id = q.id AND p.user_id = ?) AS hasStudyProgress
        FROM course_quizzes q JOIN courses c ON c.id = q.course_id
        LEFT JOIN course_quiz_attempts last ON last.id = (SELECT a.id FROM course_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ? ORDER BY a.submitted_at DESC LIMIT 1)
        WHERE ${QUIZ_VISIBLE} ORDER BY q.id DESC`)
        .bind(mine, mine, mine, mine, mine, mine, mine, ...quizVisibleArgs(mine)).all<QuizRow>(),
      db.prepare(`SELECT COUNT(*) AS total FROM course_question_reports r JOIN course_questions cq ON cq.id = r.question_id JOIN course_quizzes q ON q.id = cq.quiz_id
        JOIN courses c ON c.id = q.course_id WHERE r.status = 'open' AND c.created_by = ?`).bind(mine).first<{ total: number }>(),
      user.role === "admin" ? db.prepare("SELECT COUNT(*) AS total FROM users WHERE approval = 'pending'").first<{ total: number }>() : null,
      db.prepare("SELECT password_hash IS NOT NULL AS hasPassword FROM users WHERE id = ?").bind(mine).first<{ hasPassword: number }>(),
    ]);
    const group = <T extends { courseId: number }>(rows: T[]) => {
      const map = new Map<number, T[]>();
      for (const row of rows) map.set(row.courseId, [...(map.get(row.courseId) ?? []), row]);
      return map;
    };
    const documentsBy = group(documents.results), chaptersBy = group(chapters.results), quizzesBy = group(quizzes.results);
    return json({
      user: { ...user, hasPassword: Boolean(account?.hasPassword) },
      courses: courses.results.map((course) => ({
        ...course, isArchived: Boolean(course.isArchived), isOwner: Boolean(course.isOwner), sharedCount: course.isOwner ? course.sharedCount : 0,
        documents: (documentsBy.get(course.id) ?? []).map((item) => ({ ...item, isVisibleToLearners: Boolean(item.isVisibleToLearners) })),
        chapters: chaptersBy.get(course.id) ?? [],
        quizzes: (quizzesBy.get(course.id) ?? []).map((quiz) => ({ ...quiz, hasDraft: Boolean(quiz.hasDraft), hasStudyProgress: Boolean(quiz.hasStudyProgress), questions: [] })),
      })),
      questionReportCount: Number(reports?.total ?? 0), pendingMemberCount: Number(pending?.total ?? 0),
    });
  } catch (error) { return failure(error, "Không thể tải dữ liệu StudyFlow."); }
}
