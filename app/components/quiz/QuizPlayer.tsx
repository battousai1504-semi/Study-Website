"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Quiz, QuizDraft } from "@/app/types";
import { api, ApiError } from "@/app/lib/api-client";
import { createDraftSaveQueue } from "@/app/lib/draft-save";
import QuestionReportButton, { useQuestionReports } from "./QuestionReportButton";

type SubmitResult = {
  score: number;
  total: number;
  responses: { questionId: number; correctIndices: number[]; isCorrect: boolean }[];
};

export default function QuizPlayer({
  quiz,
  initialDraft,
  onBack,
  onComplete,
}: {
  quiz: Quiz;
  initialDraft: QuizDraft | null;
  onBack: () => void;
  onComplete: () => Promise<void>;
}) {
  const { reports, reported } = useQuestionReports(quiz.questions);
  const initialAnswers = initialDraft?.answers ?? {};
  const [answers, setAnswers] = useState<Record<number, number[]>>(initialAnswers);
  const answersRef = useRef<Record<number, number[]>>(initialAnswers);
  const submittedRef = useRef(false);
  const initialIndex = Math.min(Math.max(initialDraft?.currentIndex ?? 0, 0), Math.max(quiz.questions.length - 1, 0));
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const currentIndexRef = useRef(initialIndex);
  const initialFlags = new Set(initialDraft?.flaggedQuestionIds ?? []);
  const [flaggedQuestions, setFlaggedQuestions] = useState<Set<number>>(initialFlags);
  const flaggedQuestionsRef = useRef(initialFlags);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initialSeconds = quiz.durationMinutes ? Math.max(0, initialDraft?.secondsLeft ?? quiz.durationMinutes * 60) : 0;
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const secondsLeftRef = useRef(initialSeconds);
  const [saveError, setSaveError] = useState("");
  const quotaPausedRef = useRef(false);
  const draftQueue = useMemo(() => createDraftSaveQueue(async (snapshot: {
    quizId: number; answers: Record<number, number[]>; flaggedQuestionIds: number[];
    currentIndex: number; secondsLeft: number | null;
  }) => api("/api/quiz-drafts", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...snapshot, clientUpdatedAt: new Date().toISOString() }),
    keepalive: true,
    signal: AbortSignal.timeout(15_000),
  })), []);

  const persistDraft = useCallback(async () => {
    if (submittedRef.current) return;
    if (quotaPausedRef.current) return false;
    try {
      await draftQueue.save(() => ({
          quizId: quiz.id,
          answers: answersRef.current,
          flaggedQuestionIds: [...flaggedQuestionsRef.current],
          currentIndex: currentIndexRef.current,
          secondsLeft: quiz.durationMinutes ? secondsLeftRef.current : null,
      }));
      setSaveError("");
      return true;
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "DATABASE_DAILY_LIMIT") quotaPausedRef.current = true;
      setSaveError(caught instanceof Error ? caught.message : "Chưa lưu được bản nháp. Vui lòng giữ trang này mở và thử lại.");
      return false;
    }
  }, [draftQueue, quiz.durationMinutes, quiz.id]);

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
          answers: quiz.questions.map((question) => ({
            questionId: question.id,
            optionIndices: answersRef.current[question.id] ?? [],
          })),
        }),
      });
      setResult(payload);
      await onComplete();
    } catch (caught) {
      submittedRef.current = false;
      setError(caught instanceof Error ? caught.message : "Không thể nộp bài.");
    } finally {
      setBusy(false);
    }
  }, [draftQueue, onComplete, quiz.id, quiz.questions]);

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

  // Countdown timer
  useEffect(() => {
    if (!quiz.durationMinutes || result) return;
    const timer = window.setInterval(() => setSecondsLeft((current) => {
      if (current <= 1) {
        window.clearInterval(timer);
        secondsLeftRef.current = 0;
        queueMicrotask(() => void submit());
        return 0;
      }
      const next = current - 1;
      secondsLeftRef.current = next;
      return next;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [quiz.durationMinutes, result, submit]);

  function chooseAnswer(questionId: number, optionIndex: number) {
    const question = quiz.questions.find((q) => q.id === questionId);
    if (question?.isMultipleSelect) {
      const currentArr = answersRef.current[questionId] ?? [];
      const nextArr = currentArr.includes(optionIndex)
        ? currentArr.filter(i => i !== optionIndex)
        : [...currentArr, optionIndex];
      const next = { ...answersRef.current, [questionId]: nextArr };
      answersRef.current = next;
      setAnswers(next);
    } else {
      const next = { ...answersRef.current, [questionId]: [optionIndex] };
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
    const unanswered = quiz.questions.length - Object.keys(answersRef.current).length;
    if (unanswered > 0 && !window.confirm(`Bạn còn ${unanswered} câu chưa trả lời. Bạn vẫn muốn nộp bài?`)) return;
    void submit();
  }

  function restartQuiz() {
    answersRef.current = {};
    submittedRef.current = false;
    setAnswers({});
    const emptyFlags = new Set<number>();
    flaggedQuestionsRef.current = emptyFlags;
    setFlaggedQuestions(emptyFlags);
    currentIndexRef.current = 0;
    setCurrentIndex(0);
    const resetSeconds = Math.max(0, quiz.durationMinutes * 60);
    secondsLeftRef.current = resetSeconds;
    setSecondsLeft(resetSeconds);
    setResult(null);
    setError("");
    void api("/api/quiz-drafts", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quizId: quiz.id }),
    }).catch(() => undefined);
  }

  // ── Result view ───────────────────────────────────────────────────────────────
  if (result) return (
    <>
      <button className="back-button" onClick={onBack}>← Trở về khóa học</button>
      <section className="quiz-result">
        <div className="result-score">
          <strong>{result.score}/{result.total}</strong>
          <span>câu chính xác</span>
        </div>
        <div>
          <span className="eyebrow">KẾT QUẢ QUIZ</span>
          <h1>{result.score === result.total ? "Xuất sắc — bạn đã nắm rất chắc!" : "Hoàn thành rồi, xem lại phần còn nhầm nhé."}</h1>
          <p>Bạn đã trả lời đúng {result.score} trên tổng số {result.total} câu hỏi.</p>
          <div className="result-actions">
            <button className="secondary" onClick={restartQuiz}>Làm lại quiz</button>
            <button className="primary" onClick={onBack}>Về khóa học</button>
          </div>
        </div>
      </section>
      <div className="question-list quiz-review-list">
        {quiz.questions.map((question, index) => {
          const response = result.responses.find((item) => item.questionId === question.id);
          const userAnswerText = answers[question.id]?.length > 0 
            ? answers[question.id].map(idx => question.options[idx]).join(", ") 
            : "Chưa trả lời";
          return (
            <article className={`question-card ${response?.isCorrect ? "correct" : "wrong"}`} key={question.id}>
              <span className="eyebrow">CÂU {index + 1}{question.chapterTitle ? ` · ${question.chapterTitle}` : ""}</span>
              <h2>{question.prompt}</h2>
              <p>Bạn chọn: <strong>{userAnswerText}</strong></p>
              {response && !response.isCorrect && (
                <p>Đáp án đúng: <strong>{response.correctIndices.map(idx => question.options[idx]).join(", ")}</strong></p>
              )}
              {question.explanation && (
                <div className="explanation">
                  <strong>Giải thích</strong><br />{question.explanation}
                </div>
              )}
              <QuestionReportButton quizId={quiz.id} question={question} report={reports[question.id] ?? null} onReported={reported} />
            </article>
          );
        })}
      </div>
    </>
  );

  // ── Quiz session ──────────────────────────────────────────────────────────────
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const currentQuestion = quiz.questions[currentIndex];
  const answeredCount = Object.keys(answers).filter(k => answers[Number(k)]?.length > 0).length;
  const progress = quiz.questions.length ? Math.round((answeredCount / quiz.questions.length) * 100) : 0;

  if (!currentQuestion) return (
    <>
      <button className="back-button" onClick={onBack}>← Trở về khóa học</button>
      <div className="empty-state">
        <span>✦</span>
        <strong>Quiz chưa có câu hỏi</strong>
        <p>Admin cần bổ sung câu hỏi trước khi learner có thể làm bài.</p>
      </div>
    </>
  );

  return (
    <div className="quiz-session">
      <div className="quiz-session-topbar">
        <button className="back-button" onClick={() => { void persistDraft().then((saved) => { if (saved) onBack(); }); }}>← Lưu & trở về khóa học</button>
        <span className="quiz-session-type">
          {quiz.kind === "practice" ? `Quiz tạo bởi @${quiz.creatorUsername ?? "learner"}` : "Quiz tạo bởi Admin"}
        </span>
      </div>
      {saveError && <div className="form-error" role="alert">Chưa lưu được bài làm: {saveError} <button type="button" onClick={() => { quotaPausedRef.current = false; void persistDraft(); }}>Thử lưu lại</button></div>}
      <header className="quiz-session-header">
        <div>
          <span className="eyebrow">KHÔNG GIAN LÀM BÀI</span>
          <h1>{quiz.title}</h1>
          <p>{quiz.questions.length} câu hỏi · {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn thời gian"}</p>
        </div>
        <div className="quiz-progress-summary">
          <span><strong>{answeredCount}/{quiz.questions.length}</strong> đã trả lời</span>
          <div><i style={{ width: `${progress}%` }} /></div>
          <small>{progress}% hoàn thành</small>
        </div>
      </header>
      <div className="quiz-workspace">
        <main className="quiz-question-panel">
          <div className="quiz-question-meta">
            <span>Câu {currentIndex + 1} / {quiz.questions.length} {currentQuestion.isMultipleSelect && "(Chọn nhiều đáp án)"}</span>
            {currentQuestion.chapterTitle && <b>{currentQuestion.chapterTitle}</b>}
          </div>
          <h2>{currentQuestion.prompt}</h2>
          <QuestionReportButton key={currentQuestion.id} quizId={quiz.id} question={currentQuestion} report={reports[currentQuestion.id] ?? null} onReported={reported} />
          <div className="quiz-choice-list" role="group" aria-label={`Đáp án cho câu ${currentIndex + 1}`}>
            {currentQuestion.options.map((option, optionIndex) => {
              const selectedArr = answers[currentQuestion.id] ?? [];
              const selected = selectedArr.includes(optionIndex);
              return (
                <button
                  key={`${currentQuestion.id}-${optionIndex}`}
                  type="button"
                  role={currentQuestion.isMultipleSelect ? "checkbox" : "radio"}
                  aria-checked={selected}
                  className={`quiz-choice ${selected ? "selected" : ""}`}
                  onClick={() => chooseAnswer(currentQuestion.id, optionIndex)}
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
              : <button className="primary" type="button" onClick={requestSubmit}>Xem lại & nộp</button>}
          </div>
        </main>
        <aside className="quiz-side-panel" aria-label="Tiến độ làm bài">
          <div className={`quiz-time-card ${quiz.durationMinutes && secondsLeft <= 300 ? "warning" : ""}`}>
            <span>THỜI GIAN CÒN LẠI</span>
            <strong>{quiz.durationMinutes ? `${minutes}:${String(seconds).padStart(2, "0")}` : "Không giới hạn"}</strong>
            <small>{quiz.durationMinutes ? "Bài sẽ tự nộp khi hết giờ" : "Bạn có thể học theo nhịp độ riêng"}</small>
          </div>
          <div className="quiz-navigator-head">
            <div><strong>Danh sách câu hỏi</strong><small>Chọn số để chuyển nhanh</small></div>
            <b>{answeredCount}/{quiz.questions.length}</b>
          </div>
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
                  {flagged && <i>•</i>}
                </button>
              );
            })}
          </div>
          <div className="quiz-legend">
            <span><i className="current" />Đang xem</span>
            <span><i className="answered" />Đã trả lời</span>
            <span><i className="flagged" />Đánh dấu</span>
          </div>
          {error && <div className="form-error">{error}</div>}
          <button className="quiz-final-submit" type="button" disabled={busy} onClick={requestSubmit}>
            {busy ? "Đang chấm bài..." : "Nộp bài quiz"}
          </button>
          <small className="quiz-submit-note">Bạn vẫn có thể nộp khi còn câu chưa trả lời.</small>
        </aside>
      </div>
    </div>
  );
}
