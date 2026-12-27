"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Quiz, QuizDraft } from "@/app/types";
import { api, ApiError } from "@/app/lib/api-client";
import { createDraftSaveQueue } from "@/app/lib/draft-save";
import { countAnswered, formatClock, newAttemptId, secondsUntil, startExam } from "@/app/lib/exam-session";
import QuestionReportButton, { useQuestionReports } from "./QuestionReportButton";

type SubmitResult = {
  score: number;
  total: number;
  responses: { questionId: number; correctOptionIds: number[]; isCorrect: boolean; explanation: string }[];
};
type Snapshot = {
  quizId: number; attemptId: string; answers: Record<number, number[]>; flaggedQuestionIds: number[];
  currentIndex: number; secondsLeft: number | null;
};

/** Mount with key={quiz.id}: every quiz needs its own answers, clock and attempt id. */
export default function QuizPlayer({
  quiz,
  initialDraft,
  onBack,
  onEditQuestion,
}: {
  quiz: Quiz;
  initialDraft: QuizDraft | null;
  onBack: () => void;
  onEditQuestion?: (questionId: number) => void;
}) {
  const { reports, reported } = useQuestionReports(quiz.questions);
  const [start] = useState(() => startExam(quiz, initialDraft));
  const [answers, setAnswers] = useState<Record<number, number[]>>(start.answers);
  const answersRef = useRef<Record<number, number[]>>(start.answers);
  const attemptIdRef = useRef(start.attemptId);
  const submittedRef = useRef(false);
  const [currentIndex, setCurrentIndex] = useState(start.index);
  const currentIndexRef = useRef(start.index);
  const [flaggedQuestions, setFlaggedQuestions] = useState<Set<number>>(() => new Set(start.flags));
  const flaggedQuestionsRef = useRef(new Set(start.flags));
  const [result, setResult] = useState<SubmitResult | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (result) resultHeading.current?.focus({ preventScroll: true }); }, [result]);
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The clock runs only while the quiz is open; leaving saves the seconds that are left.
  const [run, setRun] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(start.secondsLeft);
  const secondsLeftRef = useRef(start.secondsLeft);
  const [saveError, setSaveError] = useState("");
  const quotaPausedRef = useRef(false);
  const hasDraftRef = useRef(Boolean(initialDraft));
  const draftQueue = useMemo(() => createDraftSaveQueue(async (snapshot: Snapshot) => api("/api/quiz-drafts", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(snapshot),
    keepalive: true,
    signal: AbortSignal.timeout(15_000),
  })), []);

  const persistDraft = useCallback(async () => {
    if (submittedRef.current) return true;
    // Looking at a quiz without answering must not list it as unfinished work.
    if (!hasDraftRef.current && !countAnswered(answersRef.current) && !flaggedQuestionsRef.current.size) return true;
    if (quotaPausedRef.current) return false;
    try {
      await draftQueue.save(() => ({
        quizId: quiz.id,
        attemptId: attemptIdRef.current,
        answers: answersRef.current,
        flaggedQuestionIds: [...flaggedQuestionsRef.current],
        currentIndex: currentIndexRef.current,
        secondsLeft: secondsLeftRef.current,
      }));
      hasDraftRef.current = true;
      setSaveError("");
      return true;
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "DATABASE_DAILY_LIMIT") quotaPausedRef.current = true;
      setSaveError(caught instanceof Error ? caught.message : "Hãy giữ trang này mở và thử lại.");
      return false;
    }
  }, [draftQueue, quiz.id]);

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setBusy(true);
    setError("");
    try {
      // No in-flight draft may land after submission removes the saved draft.
      await draftQueue.flush();
      const payload = await api<SubmitResult>("/api/quiz-attempts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          quizId: quiz.id,
          attemptId: attemptIdRef.current,
          questionIds: quiz.questions.map((question) => question.id),
          answers: quiz.questions.filter((question) => answersRef.current[question.id]?.length)
            .map((question) => ({ questionId: question.id, optionIds: answersRef.current[question.id] })),
        }),
      });
      setResult(payload);
      window.scrollTo(0, 0);
    } catch (caught) {
      submittedRef.current = false;
      setError(caught instanceof Error ? caught.message : "Không thể nộp bài.");
    } finally {
      setBusy(false);
    }
  }, [draftQueue, quiz.id, quiz.questions]);

  // Auto-save on state changes
  useEffect(() => {
    if (result || submittedRef.current) return;
    const saveTimer = window.setTimeout(() => { void persistDraft(); }, 650);
    return () => window.clearTimeout(saveTimer);
  }, [answers, currentIndex, flaggedQuestions, persistDraft, result]);

  // Untimed, unchanged drafts are deduplicated. Timed drafts checkpoint every 30 seconds.
  useEffect(() => {
    if (result) return;
    const heartbeat = window.setInterval(() => { void persistDraft(); }, 30000);
    return () => window.clearInterval(heartbeat);
  }, [persistDraft, result]);

  // An answer chosen right before closing the tab, switching apps or using the menu must be saved too.
  useEffect(() => {
    const save = () => { void persistDraft(); };
    const hidden = () => { if (document.visibilityState === "hidden") save(); };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", hidden);
      save();
    };
  }, [persistDraft]);

  // Countdown to a fixed moment, recalculated when the tab becomes visible again.
  useEffect(() => {
    const available = secondsLeftRef.current;
    // Without a limit, or when a saved attempt already ran out, nothing is submitted automatically.
    if (result || available === null || available <= 0) return;
    const deadline = Date.now() + available * 1000;
    const tick = () => {
      const left = secondsUntil(deadline);
      secondsLeftRef.current = left;
      setSecondsLeft(left);
      if (left > 0) return;
      stop();
      void submit();
    };
    const timer = window.setInterval(tick, 500);
    const visible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", visible);
    const stop = () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
    return stop;
  }, [result, run, submit]);

  function chooseAnswer(questionId: number, optionId: number) {
    const question = quiz.questions.find((q) => q.id === questionId);
    if (question?.isMultipleSelect) {
      const currentArr = answersRef.current[questionId] ?? [];
      const nextArr = currentArr.includes(optionId)
        ? currentArr.filter((id) => id !== optionId)
        : [...currentArr, optionId];
      const next = { ...answersRef.current, [questionId]: nextArr };
      answersRef.current = next;
      setAnswers(next);
    } else {
      const next = { ...answersRef.current, [questionId]: [optionId] };
      answersRef.current = next;
      setAnswers(next);
    }
  }

  function toggleFlag(questionId: number) {
    setFlaggedQuestions((current) => {
      const next = new Set(current);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      flaggedQuestionsRef.current = next;
      return next;
    });
  }

  function moveTo(index: number) {
    const next = Math.min(Math.max(index, 0), Math.max(quiz.questions.length - 1, 0));
    currentIndexRef.current = next;
    setCurrentIndex(next);
  }

  function requestSubmit() {
    const unanswered = quiz.questions.length - countAnswered(answersRef.current);
    if (unanswered > 0 && !window.confirm(`Bạn còn ${unanswered} câu chưa trả lời. Bạn vẫn muốn nộp bài?`)) return;
    void submit();
  }

  function restartQuiz() {
    answersRef.current = {};
    attemptIdRef.current = newAttemptId();
    submittedRef.current = false;
    hasDraftRef.current = false;
    setAnswers({});
    const emptyFlags = new Set<number>();
    flaggedQuestionsRef.current = emptyFlags;
    setFlaggedQuestions(emptyFlags);
    currentIndexRef.current = 0;
    setCurrentIndex(0);
    const limit = quiz.durationMinutes ? quiz.durationMinutes * 60 : null;
    secondsLeftRef.current = limit;
    setSecondsLeft(limit);
    setResult(null);
    setOnlyWrong(false);
    setError("");
    setRun((value) => value + 1);
    void api("/api/quiz-drafts", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quizId: quiz.id }),
    }).catch(() => undefined);
  }

  // ── Result view ───────────────────────────────────────────────────────────────
  if (result) {
    const responses = new Map(result.responses.map((response) => [response.questionId, response]));
    const wrongCount = result.total - result.score;
    const reviewed = quiz.questions.map((question, index) => ({ question, index, response: responses.get(question.id) }))
      .filter(({ response }) => response && (!onlyWrong || !response.isCorrect));
    return (
      <>
        <button className="back-button" onClick={onBack}>← Về khóa học</button>
        <section className="quiz-result">
          <div className="result-score">
            <strong>{result.score}/{result.total}</strong>
            <span>câu đúng</span>
          </div>
          <div>
            <h1 ref={resultHeading} tabIndex={-1}>{wrongCount ? "Hoàn thành rồi, xem lại phần còn nhầm nhé." : "Xuất sắc, bạn đúng hết!"}</h1>
            <p>{quiz.title} · Đúng {result.score}, sai {wrongCount}.{wrongCount > 0 && " Các câu sai đã được thêm vào mục Ôn lại câu sai."}</p>
            <div className="result-actions">
              <button className="secondary" onClick={restartQuiz}>Làm lại quiz</button>
              <button className="primary" onClick={onBack}>Về khóa học</button>
            </div>
          </div>
        </section>
        {wrongCount > 0 && wrongCount < result.total && <label className="review-filter"><input type="checkbox" checked={onlyWrong} onChange={(event) => setOnlyWrong(event.target.checked)} /> Chỉ xem {wrongCount} câu sai</label>}
        <div className="question-list quiz-review-list">
          {reviewed.map(({ question, index, response }) => {
            const letters = (ids: number[]) => question.options.flatMap((option, position) => ids.includes(question.optionIds[position]) ? [`${String.fromCharCode(65 + position)}. ${option}`] : []).join("; ")
              || "Câu này vừa được sửa. Mở lại quiz để xem.";
            const chosen = answers[question.id] ?? [];
            return (
              <article className={`question-card ${response!.isCorrect ? "correct" : "wrong"}`} key={question.id}>
                <span className="eyebrow">Câu {index + 1} · {response!.isCorrect ? "Đúng" : "Sai"}{question.chapterTitle ? ` · ${question.chapterTitle}` : ""}</span>
                <h2>{question.prompt}</h2>
                <p>Bạn chọn: <strong>{chosen.length ? letters(chosen) : "Chưa trả lời"}</strong></p>
                {!response!.isCorrect && <p>Đáp án đúng: <strong>{letters(response!.correctOptionIds)}</strong></p>}
                {response!.explanation && (
                  <div className="explanation">
                    <strong>Giải thích</strong><br />{response!.explanation}
                  </div>
                )}
                <QuestionReportButton quizId={quiz.id} question={question} report={reports[question.id] ?? null} onReported={reported} onEdit={onEditQuestion} />
              </article>
            );
          })}
        </div>
      </>
    );
  }

  // ── Quiz session ──────────────────────────────────────────────────────────────
  const currentQuestion = quiz.questions[currentIndex];
  const answeredCount = countAnswered(answers);
  const progress = quiz.questions.length ? Math.round((answeredCount / quiz.questions.length) * 100) : 0;
  const timeIsUp = secondsLeft === 0;

  if (!currentQuestion) return (
    <>
      <button className="back-button" onClick={onBack}>← Về khóa học</button>
      <div className="empty-state">
        <span>✦</span>
        <strong>Quiz chưa có câu hỏi</strong>
        <p>Chủ khóa cần thêm câu hỏi trước khi làm bài.</p>
      </div>
    </>
  );

  return (
    <div className="quiz-session">
      <header className="player-head">
        <button className="back-button" onClick={() => { void persistDraft().then((saved) => { if (saved) onBack(); }); }}>← Lưu & thoát</button>
        <h1>{quiz.title}</h1>
        <span className="tag">Tính điểm</span>
      </header>
      <div className="player-bar">
        <div className="player-progress"><p><span><strong>{answeredCount}/{quiz.questions.length}</strong> câu đã trả lời</span></p><div><i style={{ width: `${progress}%` }} /></div></div>
        {secondsLeft !== null && <div className={`player-time ${secondsLeft <= 300 ? "warning" : ""}`} role="timer"><strong>{formatClock(secondsLeft)}</strong><span>còn lại</span></div>}
      </div>
      {saveError && <div className="form-error" role="alert">Chưa lưu được bài làm: {saveError} <button type="button" onClick={() => { quotaPausedRef.current = false; void persistDraft(); }}>Thử lưu lại</button> <button type="button" onClick={onBack}>Thoát, bỏ phần chưa lưu</button></div>}
      {quiz.skippedCount > 0 && <p className="quiz-skipped" role="status">{quiz.skippedCount} câu chưa hoàn chỉnh được bỏ qua trong lần làm này.</p>}
      {timeIsUp && !busy && <p className="quiz-skipped warning" role="alert">Đã hết giờ. Bấm Nộp bài để chấm các câu đã trả lời.</p>}
      <div className="quiz-workspace">
        <section className="quiz-question-panel" aria-label="Câu hỏi">
          <div className="quiz-question-meta">
            <span>Câu {currentIndex + 1}/{quiz.questions.length}{currentQuestion.isMultipleSelect && " · Chọn nhiều đáp án"}</span>
            {currentQuestion.chapterTitle && <b>{currentQuestion.chapterTitle}</b>}
          </div>
          <h2>{currentQuestion.prompt}</h2>
          <div className="quiz-choice-list" role="group" aria-label={`Đáp án cho câu ${currentIndex + 1}`}>
            {currentQuestion.options.map((option, optionIndex) => {
              const selectedArr = answers[currentQuestion.id] ?? [];
              const optionId = currentQuestion.optionIds[optionIndex], selected = selectedArr.includes(optionId);
              return (
                <button
                  key={optionId}
                  type="button"
                  role={currentQuestion.isMultipleSelect ? "checkbox" : "radio"}
                  aria-checked={selected}
                  className={`quiz-choice ${selected ? "selected" : ""}`}
                  onClick={() => chooseAnswer(currentQuestion.id, optionId)}
                >
                  <span>{String.fromCharCode(65 + optionIndex)}</span>
                  <strong>{option}</strong>
                  <i aria-hidden="true">{selected ? "✓" : ""}</i>
                </button>
              );
            })}
          </div>
          <div className="quiz-question-controls">
            <button className="secondary" type="button" disabled={currentIndex === 0} onClick={() => moveTo(currentIndex - 1)}>← Câu trước</button>
            <button
              className={`quiz-flag-button ${flaggedQuestions.has(currentQuestion.id) ? "active" : ""}`}
              type="button"
              aria-pressed={flaggedQuestions.has(currentQuestion.id)}
              onClick={() => toggleFlag(currentQuestion.id)}
            >
              ⚑ {flaggedQuestions.has(currentQuestion.id) ? "Đã đánh dấu" : "Đánh dấu xem lại"}
            </button>
            {currentIndex < quiz.questions.length - 1
              ? <button className="primary" type="button" onClick={() => moveTo(currentIndex + 1)}>Câu sau →</button>
              : <button className="primary" type="button" disabled={busy} onClick={requestSubmit}>Nộp bài</button>}
          </div>
          <QuestionReportButton key={currentQuestion.id} quizId={quiz.id} question={currentQuestion} report={reports[currentQuestion.id] ?? null} onReported={reported} onEdit={onEditQuestion} />
        </section>
        <aside className="quiz-side-panel" aria-label="Tiến độ làm bài">
          <h2>Danh sách câu hỏi</h2>
          <div className="quiz-question-grid">
            {quiz.questions.map((question, index) => {
              const answered = answers[question.id]?.length > 0;
              const flagged = flaggedQuestions.has(question.id);
              return (
                <button
                  key={question.id}
                  type="button"
                  aria-label={`Câu ${index + 1}${answered ? ", đã trả lời" : ", chưa trả lời"}${flagged ? ", đã đánh dấu" : ""}`}
                  aria-current={index === currentIndex ? "step" : undefined}
                  className={`${index === currentIndex ? "current" : ""} ${answered ? "answered" : ""} ${flagged ? "flagged" : ""}`}
                  onClick={() => moveTo(index)}
                >
                  <span>{index + 1}</span>
                  {flagged && <i aria-hidden="true">⚑</i>}
                </button>
              );
            })}
          </div>
          <div className="quiz-legend">
            <span><i className="current" />Đang xem</span>
            <span><i className="answered" />Đã trả lời</span>
            <span><i className="flagged">⚑</i>Đánh dấu</span>
          </div>
          {error && <div className="form-error">{error}</div>}
          <button className="primary wide" type="button" disabled={busy} onClick={requestSubmit}>{busy ? "Đang chấm bài…" : "Nộp bài"}</button>
          <p className="note">Bạn vẫn nộp được khi còn câu chưa trả lời.{secondsLeft !== null && " Hết giờ bài tự nộp. Thoát ra thì đồng hồ dừng."}</p>
        </aside>
      </div>
    </div>
  );
}
