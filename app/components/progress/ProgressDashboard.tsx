"use client";

import type { ProgressData, UnfinishedWork } from "@/app/types";
import Empty from "@/app/components/ui/Empty";
import PageHeading from "@/app/components/ui/PageHeading";
import { formatAgo, formatDateTime } from "@/app/lib/format";

export default function ProgressDashboard({ progress, error, onRetry, onOpenQuiz, onContinue, onRetryWrong }: {
  progress: ProgressData | null; error: string; onRetry: () => void;
  onOpenQuiz: (quizId: number) => void; onContinue: (work: UnfinishedWork) => void; onRetryWrong: (courseId: number) => void;
}) {
  if (!progress?.history || !progress.chapterStats) return <><PageHeading title="Tiến độ" />{error ? <p className="form-error" role="alert">{error} <button type="button" onClick={onRetry}>Thử lại</button></p> : <p role="status">Đang tải…</p>}</>;
  const { summary } = progress;
  if (!summary.attemptCount && !progress.unfinished.length) return <><PageHeading title="Tiến độ" /><Empty title="Chưa có kết quả nào" copy="Làm và nộp một quiz để thấy điểm, câu sai và chương cần ôn." /></>;
  const wrongIn = (courseId: number) => progress.wrongQuestions.filter((question) => question.courseId === courseId);
  const courseName = (courseId: number) => wrongIn(courseId)[0]?.courseTitle ?? "Khóa học";
  // Weakest chapters first: they are the ones to work on.
  const chapters = [...progress.chapterStats].sort((a, b) => a.accuracy - b.accuracy);

  return <>
    <PageHeading title="Tiến độ" />
    {error && <p className="form-error" role="alert">{error} <button type="button" onClick={onRetry}>Thử lại</button></p>}
    <dl className="stat-line">
      <div><dt>Quiz đã nộp</dt><dd>{summary.attemptCount}</dd></div>
      <div><dt>Tỷ lệ đúng</dt><dd>{summary.accuracy}%</dd></div>
      <div><dt>Câu sai cần ôn</dt><dd>{summary.wrongQuestionCount}</dd></div>
      <div><dt>Lần gần nhất</dt><dd className="words">{summary.lastStudyAt ? formatAgo(summary.lastStudyAt) : "Chưa có"}</dd></div>
    </dl>

    {progress.unfinished.length > 0 && <section className="home-block"><h2>Đang làm dở</h2><ul className="todo-list">{progress.unfinished.map((work) => <li key={`${work.mode}-${work.quizId}`}>
      <span>{work.quizTitle}<small>{work.courseTitle} · {work.mode === "study" ? "ôn tập" : "làm bài"} · xong {work.answeredCount}/{work.questionCount} câu</small></span><button className="secondary" onClick={() => onContinue(work)}>Tiếp tục</button></li>)}</ul></section>}

    {(progress.wrongByCourse.length > 0 || summary.reportedWrongCount > 0) && <section className="home-block"><h2>Câu sai cần ôn lại</h2>
      {progress.wrongByCourse.map((item) => <article key={item.courseId} className="panel wrong-group">
        <div className="home-block-head"><strong>{courseName(item.courseId)} · {item.count} câu</strong><button className="primary" onClick={() => onRetryWrong(item.courseId)}>Ôn lại {Math.min(item.count, 40)} câu</button></div>
        <details><summary>Xem các câu sai</summary><ul>{wrongIn(item.courseId).map((question) => <li key={`${question.bankQuestionId ?? "q"}-${question.questionId ?? ""}`}>{question.prompt}<small>{question.chapterTitle} · sai {question.wrongCount} lần</small></li>)}</ul></details>
      </article>)}
      <p className="muted">Làm đúng một câu thì câu đó tự rời danh sách.{summary.reportedWrongCount > 0 && ` ${summary.reportedWrongCount} câu sai khác đang bị báo lỗi, chờ chủ khóa kiểm tra.`}</p>
    </section>}

    {chapters.length > 0 && <section className="home-block"><h2>Theo chương, yếu nhất trước</h2><ul className="chapter-bars">{chapters.map((chapter) => <li key={`${chapter.courseId}-${chapter.chapterId}`}>
      <span>{chapter.chapterTitle}<small>{chapter.courseTitle}</small></span>
      <i role="img" aria-label={`Đúng ${chapter.accuracy}%`}><em style={{ width: `${chapter.accuracy}%` }} /></i>
      <b>{chapter.accuracy}%<small>{chapter.correct}/{chapter.answered} câu</small></b></li>)}</ul></section>}

    {progress.history.length > 0 && <section className="home-block"><h2>Các lần làm bài</h2><ul className="todo-list">{progress.history.map((item) => <li key={item.id}>
      <span>{item.title}<small>{item.courseTitle} · {formatDateTime(item.submittedAt)}{item.isCorrected && <> · <b>đáp án đã được sửa sau lần này</b></>}</small></span>
      <strong className="score">{item.score}/{item.total}</strong>
      {item.canOpen ? <button className="text-button" onClick={() => onOpenQuiz(item.quizId)}>Làm lại</button> : <span className="muted">Không còn mở được</span>}</li>)}</ul></section>}
  </>;
}
