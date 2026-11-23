"use client";

import { useEffect, useState } from "react";
import type { Course, ProgressData, Role } from "@/app/types";
import { api } from "@/app/lib/api-client";
import PageHeading from "@/app/components/ui/PageHeading";
import Empty from "@/app/components/ui/Empty";

function ProgressStat({ value, label, note, tone = "default" }: {
  value: string | number;
  label: string;
  note: string;
  tone?: "default" | "warning";
}) {
  return (
    <article className={`progress-stat ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function ChapterProgressList({ chapters, title }: {
  chapters: { courseId: number; courseTitle: string; color: string; chapterId: number; chapterTitle: string; answered: number; correct: number; accuracy: number }[];
  title: string;
}) {
  return (
    <section className="panel progress-section chapter-progress-section">
      <div className="progress-section-head">
        <div>
          <span className="eyebrow">THEO CHƯƠNG</span>
          <h2>{title}</h2>
        </div>
        <b>{chapters.length} chương</b>
      </div>
      {chapters.length ? (
        <div className="chapter-progress-list">
          {chapters.map((chapter) => (
            <article key={`${chapter.courseId}-${chapter.chapterId}`}>
              <span style={{ background: chapter.color }} />
              <div>
                <small>{chapter.courseTitle}</small>
                <strong>{chapter.chapterTitle}</strong>
                <i><em style={{ width: `${chapter.accuracy}%` }} /></i>
              </div>
              <b>{chapter.accuracy}%<small>{chapter.correct}/{chapter.answered} câu</small></b>
            </article>
          ))}
        </div>
      ) : (
        <Empty title="Chưa có dữ liệu theo chương" copy="Hãy hoàn thành một quiz để bắt đầu theo dõi." />
      )}
    </section>
  );
}

export default function ProgressDashboard({
  role,
  courses,
  onOpenQuiz,
  onRetryWrong,
}: {
  role: Role;
  courses: Course[];
  onOpenQuiz: (quizId: number, courseId: number) => void;
  onRetryWrong: (courseId: number) => Promise<void>;
}) {
  const [retry, setRetry] = useState(0);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryingCourseId, setRetryingCourseId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<ProgressData>("/api/progress")
      .then((payload) => { if (!cancelled) setProgress(payload); })
      .catch((caught) => { if (!cancelled) setError(caught instanceof Error ? caught.message : "Không thể tải tiến độ."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [role, retry]);

  if (loading) return (
    <section className="panel progress-loading">
      <span className="eyebrow">ĐANG TỔNG HỢP</span>
      <h2>Đang tải tiến độ học tập...</h2>
    </section>
  );
  if (error || !progress) return (
    <>
      <PageHeading eyebrow="TIẾN ĐỘ HỌC TẬP" title="Chưa thể tải báo cáo" copy={error || "Vui lòng thử lại sau."} />
      <div role="alert" className="form-error">{error}</div><button className="secondary" onClick={() => { setLoading(true); setError(""); setRetry((n) => n + 1); }}>Thử tải lại báo cáo</button>
    </>
  );

  // ── Admin view ────────────────────────────────────────────────────────────────
  if (progress.role === "admin") {
    return (
      <>
        <PageHeading
          eyebrow="BÁO CÁO HỌC TẬP"
          title="Toàn cảnh tiến độ learner"
          copy="Theo dõi mức độ tham gia, độ chính xác và những chương đang gây khó khăn cho học viên."
        />
        <div className="progress-stat-grid">
          <ProgressStat value={progress.summary.learnerCount} label="Learner" note="Tài khoản trong hệ thống" />
          <ProgressStat value={progress.summary.attemptCount} label="Lượt làm quiz" note="Tất cả kết quả đã nộp" />
          <ProgressStat value={`${progress.summary.accuracy}%`} label="Độ chính xác" note={`${progress.summary.correctAnswers}/${progress.summary.totalAnswers} câu`} />
        </div>
        <div className="progress-layout">
          <section className="panel progress-section progress-wide">
            <div className="progress-section-head">
              <div>
                <span className="eyebrow">THEO DÕI LEARNER</span>
                <h2>Kết quả từng học viên</h2>
              </div>
              <b>{progress.learnerStats.length} learner</b>
            </div>
            {progress.learnerStats.length ? (
              <div className="progress-table">
                <div className="progress-table-head">
                  <span>Học viên</span>
                  <span>Lượt làm</span>
                  <span>Độ chính xác</span>
                  <span>Hoạt động gần nhất</span>
                </div>
                {progress.learnerStats.map((learner) => (
                  <div className="progress-table-row" key={learner.id}>
                    <span>
                      <strong>{learner.displayName}</strong>
                      <small>@{learner.username}</small>
                    </span>
                    <b>{learner.attemptCount}</b>
                    <span className="accuracy-cell">
                      <i><em style={{ width: `${learner.accuracy}%` }} /></i>
                      <strong>{learner.accuracy}%</strong>
                    </span>
                    <span>{learner.lastStudyAt ? new Date(learner.lastStudyAt).toLocaleString("vi-VN") : "Chưa làm quiz"}</span>
                  </div>
                ))}
              </div>
            ) : (
              <Empty title="Chưa có dữ liệu" copy="Báo cáo sẽ xuất hiện sau khi learner nộp quiz đầu tiên." />
            )}
          </section>
          <ChapterProgressList chapters={progress.chapterStats} title="Hiệu quả theo chương" />
        </div>
      </>
    );
  }

  // ── Learner view ──────────────────────────────────────────────────────────────
  const wrongCourses = courses.map((course) => ({
    ...course,
    wrongCount: progress.wrongQuestions.filter((question) => question.courseId === course.id).length,
  })).filter((course) => course.wrongCount > 0);

  return (
    <>
      <PageHeading
        eyebrow="TIẾN ĐỘ CỦA BẠN"
        title="Học có định hướng, ôn đúng chỗ sai"
        copy="Xem toàn bộ lịch sử, nhận diện chương còn yếu và tiếp tục chính xác bài quiz đang làm dở."
      />
      <div className="progress-stat-grid learner-progress-stats">
        <ProgressStat
          value={progress.summary.attemptCount}
          label="Quiz đã làm"
          note={progress.summary.lastStudyAt ? `Gần nhất ${new Date(progress.summary.lastStudyAt).toLocaleDateString("vi-VN")}` : "Chưa có kết quả"}
        />
        <ProgressStat
          value={`${progress.summary.accuracy}%`}
          label="Độ chính xác"
          note={`${progress.summary.correctAnswers}/${progress.summary.totalAnswers} câu trả lời`}
        />
        <ProgressStat
          value={progress.summary.wrongQuestionCount}
          label="Câu cần ôn"
          note="Câu sai gần nhất chưa sửa được"
          tone="warning"
        />
      </div>

      {/* Draft quizzes in progress */}
      {progress.drafts.length > 0 && (
        <section className="panel progress-section draft-section">
          <div className="progress-section-head">
            <div>
              <span className="eyebrow">BÀI ĐANG LÀM DỞ</span>
              <h2>Tiếp tục từ đúng vị trí đã dừng</h2>
            </div>
            <b>Tự động lưu</b>
          </div>
          <div className="draft-grid">
            {progress.drafts.map((draft) => (
              <button key={draft.quizId} type="button" onClick={() => onOpenQuiz(draft.quizId, draft.courseId)}>
                <span>↗</span>
                <div>
                  <small>{draft.courseTitle}</small>
                  <strong>{draft.quizTitle}</strong>
                  <em>{draft.answeredCount} câu đã trả lời · lưu {new Date(draft.updatedAt).toLocaleString("vi-VN")}</em>
                </div>
                <b>Tiếp tục →</b>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="progress-layout">
        <ChapterProgressList chapters={progress.chapterStats} title="Kết quả theo từng chương" />
        <section className="panel progress-section wrong-section">
          <div className="progress-section-head">
            <div>
              <span className="eyebrow">SỔ CÂU SAI</span>
              <h2>Ôn lại phần còn nhầm</h2>
            </div>
            <b>{progress.wrongQuestions.length} câu</b>
          </div>
          {wrongCourses.length ? (
            <div className="wrong-course-actions">
              {wrongCourses.map((course) => (
                <article key={course.id}>
                  <i style={{ background: course.color }}>{course.code.slice(0, 2)}</i>
                  <span>
                    <strong>{course.title}</strong>
                    <small>{course.wrongCount} câu cần ôn lại</small>
                  </span>
                  <button
                    type="button"
                    disabled={retryingCourseId !== null}
                    onClick={async () => {
                      setRetryingCourseId(course.id);
                      await onRetryWrong(course.id);
                      setRetryingCourseId(null);
                    }}
                  >
                    {retryingCourseId === course.id ? "Đang tạo..." : "Luyện câu sai →"}
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <Empty title="Không còn câu sai" copy="Tuyệt vời! Những câu bạn từng làm sai gần nhất đều đã được trả lời đúng." />
          )}
          {progress.wrongQuestions.length > 0 && (
            <div className="wrong-question-preview">
              {progress.wrongQuestions.slice(0, 6).map((question) => (
                <div key={`${question.courseId}-${question.questionId}`}>
                  <span style={{ background: question.color }} />
                  <p>
                    <small>{question.courseTitle} · {question.chapterTitle}</small>
                    <strong>{question.prompt}</strong>
                    <em>Đã sai {question.wrongCount} lần</em>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="panel progress-section history-section">
        <div className="progress-section-head">
          <div>
            <span className="eyebrow">LỊCH SỬ QUIZ</span>
            <h2>Các lần làm bài gần đây</h2>
          </div>
          <b>{progress.history.length} kết quả</b>
        </div>
        {progress.history.length ? (
          <div className="history-timeline">
            {progress.history.map((attempt) => {
              const accuracy = attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0;
              return (
                <article key={attempt.id}>
                  <i style={{ background: attempt.color }} />
                  <div>
                    <small>{attempt.courseTitle}</small>
                    <strong>{attempt.title}</strong>
                    <em>{new Date(attempt.submittedAt).toLocaleString("vi-VN")}</em>
                  </div>
                  <span>
                    <strong>{attempt.score}/{attempt.total}</strong>
                    <small>{accuracy}% chính xác</small>
                  </span>
                </article>
              );
            })}
          </div>
        ) : (
          <Empty title="Chưa có lịch sử" copy="Kết quả quiz đầu tiên của bạn sẽ xuất hiện tại đây." />
        )}
      </section>
    </>
  );
}
