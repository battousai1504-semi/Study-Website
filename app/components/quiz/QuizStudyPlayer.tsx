"use client";

import { useEffect, useRef } from "react";
import type { StudyQuiz } from "@/app/types";
import { studyRoundStats } from "@/app/lib/quiz-study";
import { useStudyProgress } from "@/app/lib/use-study-progress";
import type { SavedStudyProgress } from "@/app/lib/study-progress";
import QuestionReportButton, { useQuestionReports } from "./QuestionReportButton";

export default function QuizStudyPlayer({ quiz, learnerId, initialProgress, onBack, onEditQuestion }: { quiz: StudyQuiz; learnerId: string; initialProgress: SavedStudyProgress | null; onBack: () => void; onEditQuestion?: (questionId: number) => void }) {
  const { state, dispatch, save, status, error, localError, contentChanged, recoveryAvailable, chooseRecovery, retry } = useStudyProgress(quiz, learnerId, initialProgress);
  const { reports, reported } = useQuestionReports(quiz.questions);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const questionId = state.questionIds[state.currentIndex];
  const question = quiz.questions.find((item) => item.id === questionId);
  const response = state.responses[questionId];
  const stats = studyRoundStats(state);
  const total = state.questionIds.length;
  const firstCorrect = Object.values(state.firstResponses).filter((item) => item.correct).length;

  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, [questionId, state.round, state.finished]);

  async function leave() {
    if (await save()) onBack();
  }

  const saveNotice = <div className="study-save-status" role="status">
    <span>{status === "saving" ? "Đang đồng bộ tiến độ…" : status === "pending" ? "Đang chờ đồng bộ…" : status === "error" ? "Tiến độ chưa đồng bộ" : "Tiến độ được tự động lưu"}</span>
    {contentChanged && <p>Nội dung quiz đã thay đổi. Tiến độ các câu không đổi được giữ; câu đã sửa cần ôn lại.</p>}
    {recoveryAvailable && <div className="study-recovery" role="alert"><p>Thiết bị còn một bản chưa đồng bộ, còn hệ thống có bản lưu mới hơn. Chọn bản muốn tiếp tục để tránh ghi đè tiến độ.</p><button className="secondary" type="button" onClick={() => chooseRecovery(false)}>Dùng bản trên hệ thống</button><button className="secondary" type="button" onClick={() => chooseRecovery(true)}>Khôi phục bản trên thiết bị</button></div>}
    {localError && <p>{localError}</p>}
    {error && <div className="form-error">{error} <button type="button" onClick={retry}>Thử đồng bộ lại</button> <button type="button" onClick={() => window.location.reload()}>Tải bản trên hệ thống</button>{!localError && <button type="button" onClick={onBack}>Thoát, giữ bản trên thiết bị</button>}</div>}
  </div>;

  if (state.finished) return (
    <div className="quiz-study">
      <button className="back-button" onClick={() => { void leave(); }}>← Lưu & thoát</button>
      {saveNotice}
      <section className="quiz-result">
        <div className="result-score"><strong>{stats.correct}/{total}</strong><span>câu đúng trong lượt {state.round}</span></div>
        <div>
          <span className="eyebrow">KẾT QUẢ ÔN TẬP · LƯỢT {state.round}</span>
          <h1 ref={headingRef} tabIndex={-1}>{stats.wrongIds.length ? "Ôn lại những câu còn nhầm nhé." : "Bạn đã hoàn thành lượt ôn tập!"}</h1>
          <p>{quiz.title} · Đúng {stats.correct}, sai {stats.wrongIds.length}.</p>
          <p>Lượt đầu: {firstCorrect}/{quiz.questions.length} câu đúng. Kết quả này không đổi khi ôn lại câu sai.</p>
          <div className="result-actions">
            {!!stats.wrongIds.length && <button className="primary" onClick={() => dispatch({ type: "retry" })}>Ôn lại {stats.wrongIds.length} câu sai</button>}
            <button className="secondary" onClick={() => dispatch({ type: "restart" })}>Ôn lại toàn bộ</button>
            <button className="secondary" onClick={() => { void leave(); }}>Về khóa học</button>
          </div>
          <p className="study-note">Phiên ôn tập không ghi vào lịch sử điểm quiz.</p>
        </div>
      </section>
    </div>
  );

  if (!question) return <div className="empty-state"><strong>Quiz chưa có câu hỏi để ôn tập.</strong><button className="secondary" onClick={onBack}>Về khóa học</button></div>;

  function next() {
    if (state.currentIndex < total - 1) dispatch({ type: "move", index: state.currentIndex + 1 });
    else if (stats.checked === total) dispatch({ type: "finish" });
    else dispatch({ type: "move", index: state.questionIds.findIndex((id) => !state.responses[id]?.checked) });
  }

  return (
    <div className="quiz-session quiz-study">
      <div className="quiz-session-topbar">
        <button className="back-button" onClick={() => { void leave(); }}>← Lưu & thoát</button>
        <span className="quiz-session-type">Ôn tập · không tính điểm</span>
      </div>
      {saveNotice}
      {quiz.skippedCount > 0 && <p className="quiz-skipped" role="status">{quiz.skippedCount} câu chưa hoàn chỉnh được bỏ qua.</p>}
      <header className="quiz-session-header">
        <div>
          <span className="eyebrow">ÔN TẬP · LƯỢT {state.round}</span>
          <h1>{quiz.title}</h1>
          <p>Chọn đáp án để xem đúng, sai và giải thích. Câu nhiều đáp án cần bấm kiểm tra.</p>
        </div>
        <div className="quiz-progress-summary">
          <span><strong>{stats.checked}/{total}</strong> đã kiểm tra</span>
          <div><i style={{ width: `${total ? stats.checked / total * 100 : 0}%` }} /></div>
          <small>✓ {stats.correct} đúng · ✕ {stats.wrongIds.length} sai</small>
        </div>
      </header>
      <div className="quiz-workspace">
        <main className="quiz-question-panel">
          <div className="quiz-question-meta"><span>Câu {state.currentIndex + 1} / {total}{question.answers.length > 1 ? " · Chọn nhiều đáp án" : " · Chọn một đáp án"}</span>{question.chapterTitle && <b>{question.chapterTitle}</b>}</div>
          <h2 ref={headingRef} tabIndex={-1}>{question.prompt}</h2>
          <QuestionReportButton key={question.id} quizId={quiz.id} question={question} report={reports[question.id] ?? null} onReported={reported} onEdit={onEditQuestion} />
          <div className="quiz-choice-list" role="group" aria-label={`Đáp án cho câu ${state.currentIndex + 1}`}>
            {question.options.map((option, index) => {
              const selected = response?.selected.includes(index) ?? false;
              const correct = !!response?.checked && question.answers.includes(index);
              const wrong = !!response?.checked && selected && !correct;
              return (
                <button key={`${question.id}-${index}`} type="button"
                  aria-pressed={selected} aria-disabled={!!response?.checked}
                  aria-label={`${String.fromCharCode(65 + index)}. ${option}${response?.checked ? correct ? ". Đáp án đúng" : wrong ? ". Bạn chọn sai" : "" : ""}`}
                  className={`quiz-choice ${selected ? "selected" : ""} ${correct ? "study-correct" : wrong ? "study-wrong" : ""}`}
                  onClick={() => dispatch({ type: "choose", questionId: question.id, optionIndex: index })}>
                  <span>{String.fromCharCode(65 + index)}</span><strong>{option}</strong><i aria-hidden="true">{correct ? "✓" : wrong ? "✕" : selected ? "✓" : ""}</i>
                </button>
              );
            })}
          </div>
          {question.answers.length > 1 && !response?.checked && <button className="primary study-check" disabled={!response?.selected.length} onClick={() => dispatch({ type: "check", questionId: question.id })}>Kiểm tra đáp án</button>}
          <div aria-live="polite" aria-atomic="true">
            {response?.checked && <section className={`study-feedback ${response.correct ? "correct" : "wrong"}`}>
              <strong>{response.correct ? "✓ Chính xác!" : "✕ Chưa chính xác."}</strong>
              <p>Đáp án đúng: {question.answers.map((index) => `${String.fromCharCode(65 + index)}. ${question.options[index]}`).join("; ")}</p>
              <div className="explanation"><strong>Giải thích</strong><p>{question.explanation?.trim() || "Câu này chưa có giải thích. Bạn có thể đối chiếu tài liệu khóa học."}</p></div>
            </section>}
          </div>
          <div className="quiz-question-controls study-controls">
            <button className="secondary" disabled={state.currentIndex === 0} onClick={() => dispatch({ type: "move", index: state.currentIndex - 1 })}>← Câu trước</button>
            <button className="primary" disabled={!response?.checked} onClick={next}>{state.currentIndex < total - 1 ? "Câu tiếp theo →" : stats.checked === total ? "Xem kết quả" : "Tới câu chưa làm →"}</button>
          </div>
        </main>
        <aside className="quiz-side-panel" aria-label="Tiến độ ôn tập">
          <div className="study-guide"><strong>Học theo nhịp của bạn</strong><p>Đáp án được giữ khi quay lại câu trước. Chỉ lần kiểm tra đầu tiên của mỗi câu được tính trong lượt.</p>{state.round > 1 && <p>Lượt đầu: {firstCorrect}/{quiz.questions.length} câu đúng.</p>}</div>
          <div className="quiz-navigator-head"><div><strong>Danh sách câu hỏi</strong><small>✓ Đúng · ✕ Sai · Số: chưa kiểm tra</small></div></div>
          <div className="quiz-question-grid">
            {state.questionIds.map((id, index) => {
              const item = state.responses[id];
              return <button key={id} className={`${item?.checked ? item.correct ? "study-correct" : "study-wrong" : ""} ${index === state.currentIndex ? "current" : ""}`}
                aria-current={index === state.currentIndex ? "step" : undefined}
                aria-label={`Câu ${index + 1}: ${item?.checked ? item.correct ? "đúng" : "sai" : "chưa kiểm tra"}`}
                onClick={() => dispatch({ type: "move", index })}>{index + 1}{item?.checked && <i aria-hidden="true">{item.correct ? "✓" : "✕"}</i>}</button>;
            })}
          </div>
          <button className="primary study-summary" disabled={stats.checked !== total} onClick={() => dispatch({ type: "finish" })}>Xem kết quả lượt này</button>
          <p className="study-note">Tiến độ ôn tập được lưu riêng cho tài khoản, có bản dự phòng trên thiết bị khi mất mạng. Không ảnh hưởng bản nháp hay điểm quiz.</p>
        </aside>
      </div>
    </div>
  );
}
