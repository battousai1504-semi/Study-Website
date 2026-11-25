"use client";

import { useState } from "react";
import QuestionBankPicker from "@/app/components/modals/QuestionBankPicker";
import type { Course, DocumentItem, Quiz } from "@/app/types";
import { formatBytes } from "@/app/lib/api-client";
import Empty from "@/app/components/ui/Empty";

export default function CourseDetail({
  course,
  admin,
  onBack,
  onQuiz,
  onStudyQuiz,
  onEditQuiz,
  onGenerate,
  onCreatePractice,
  onUpload,
  onCreateQuiz,
  onBankChanged,
  onToggleDocument,
  onDeleteDocument,
  onDeleteQuiz,
  onDeletePracticeQuiz,
  onOpenFlashcardManager,
  onOpenFlashcardPlayer,
}: {
  course: Course;
  admin: boolean;
  onBack: () => void;
  onQuiz: (quiz: Quiz) => void;
  onStudyQuiz: (quiz: Quiz) => void;
  onEditQuiz: (quizId: number) => void;
  onGenerate: (document: DocumentItem) => void;
  onCreatePractice: () => void;
  onUpload: () => void;
  onCreateQuiz: () => void;
  onBankChanged: () => Promise<void>;
  onToggleDocument: (document: DocumentItem) => void;
  onDeleteDocument: (id: string) => void;
  onDeleteQuiz: (quiz: Quiz) => void;
  onDeletePracticeQuiz: (quiz: Quiz) => void;
  onOpenFlashcardManager: () => void;
  onOpenFlashcardPlayer: () => void;
}) {
  const [manageBank, setManageBank] = useState(false);
  return (
    <>
      <button className="back-button" onClick={onBack}>← Quay lại danh sách khóa học</button>
      <section className="course-banner" style={{ "--course-color": course.color } as React.CSSProperties}>
        <div>
          <span className="course-code">{course.code}</span>
          <span className="eyebrow">{admin ? "CHẾ ĐỘ QUẢN TRỊ" : "KHÓA HỌC CỦA BẠN"}</span>
          <h1>{course.title}</h1>
          <p>{course.description || "Tài liệu và quiz của khóa học được tập hợp tại đây."}</p>
          {admin && <button className="secondary" onClick={() => setManageBank(true)}>Quản lý ngân hàng câu hỏi</button>}
          {!admin && <button className="primary course-practice" disabled={!course.bankQuestionCount} onClick={onCreatePractice}>Tạo đề luyện tập →</button>}
        </div>
        <div className="banner-counts">
          <span><strong>{course.documents.length}</strong>Tài liệu</span>
          <span><strong>{course.bankQuestionCount}</strong>Câu hỏi</span>
          <span><strong>{course.chapters.length}</strong>Chương</span>
        </div>
      </section>

      <nav className="course-sections" aria-label="Nội dung khóa học">
        <a href="#course-documents">Tài liệu <span>{course.documents.length}</span></a>
        <a href="#course-quizzes">Quiz <span>{course.quizzes.length}</span></a>
        <a href="#course-question-bank">Ngân hàng câu hỏi</a>
        <a href="#course-flashcards">Flashcard</a>
      </nav>
      <div className="course-content-grid">
        {/* PDF Library */}
        <section id="course-documents" className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">THƯ VIỆN PDF</span>
              <h2>Tài liệu khóa học</h2>
            </div>
            {admin && <button className="secondary" onClick={onUpload}>⇧ Tải tài liệu</button>}
          </div>
          {course.documents.length ? (
            <div className="document-list">
              {course.documents.map((document: DocumentItem) => (
                <div className="document-item" key={document.id}>
                  <span>PDF</span>
                  <div>
                    <strong>{document.name}</strong>
                    <small>
                      {formatBytes(document.size)} · {document.createdAt}
                      {admin ? ` · ${document.isVisibleToLearners ? "Learner được xem" : "Chỉ Admin"}` : ""}
                    </small>
                  </div>
                  <div className="item-actions">
                    <a href={`/api/documents?id=${encodeURIComponent(document.id)}`} target="_blank" rel="noreferrer">Xem</a>
                    {admin && (
                      <button className="generate-button" onClick={() => onGenerate(document)}>✦ Tạo câu hỏi</button>
                    )}
                    {admin && (
                      <button
                        type="button"
                        className={`document-visibility-switch ${document.isVisibleToLearners ? "visible" : "hidden"}`}
                        role="switch"
                        aria-checked={document.isVisibleToLearners}
                        aria-label={`${document.isVisibleToLearners ? "Ẩn" : "Hiện"} tài liệu ${document.name} với learner`}
                        onClick={() => onToggleDocument(document)}
                      >
                        <span aria-hidden="true"><i /></span>
                        <b>{document.isVisibleToLearners ? "Hiện" : "Ẩn"}</b>
                      </button>
                    )}
                  </div>
                  {admin && (
                    <button className="icon-danger" onClick={() => onDeleteDocument(document.id)}>×</button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <Empty
              title="Chưa có tài liệu"
              copy={admin ? "Tải PDF đầu tiên lên khóa học này." : "Admin chưa tải tài liệu lên."}
            />
          )}
        </section>

        {/* Quiz section */}
        <section id="course-quizzes" className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">KIỂM TRA KIẾN THỨC</span>
              <h2>Quiz</h2>
            </div>
            {admin && <button className="secondary" onClick={onCreateQuiz}>＋ Tạo thủ công</button>}
          </div>
          {course.quizzes.length ? (
            <div className="quiz-list">
              {course.quizzes.map((quiz: Quiz) => (
                <div className="quiz-item" key={quiz.id}>
                  <span>{quiz.status === "published" ? "✓" : "··"}</span>
                  <div>
                    <strong>
                      {quiz.title}
                      {!admin && quiz.status === "published" && quiz.userAttemptCount === 0 && quiz.kind !== "practice" && (
                        <span className="new-badge">
                          MỚI
                        </span>
                      )}
                    </strong>
                    <small>
                      {quiz.questionCount} câu hỏi ·{" "}
                      {quiz.kind === "practice"
                        ? `Đề cá nhân${quiz.durationMinutes ? ` · ${quiz.durationMinutes} phút` : " · không giới hạn"}`
                        : quiz.kind === "full" ? "Quiz đầy đủ" : "Quiz thủ công"}
                      {!admin ? ` · ${quiz.kind === "practice" ? `Quiz tạo bởi @${quiz.creatorUsername ?? "learner"}` : "Quiz tạo bởi Admin"}` : ""}
                      {" · "}
                      {quiz.importStatus === "failed" ? "Import lỗi" : quiz.status === "published" ? "Đang mở" : "Bản nháp"}
                      {quiz.importWarningCount ? ` · ${quiz.importWarningCount} cần duyệt` : ""}
                    </small>
                  </div>
                  {admin
                    ? <button onClick={() => onEditQuiz(quiz.id)}>Chỉnh sửa →</button>
                    : <div className="quiz-mode-actions">
                        <button className="secondary" title="Có tính giờ và điểm, kết quả được lưu vào lịch sử" onClick={() => onQuiz(quiz)}>Làm bài có điểm</button>
                        <button className="primary" title="Không tính giờ, không tính điểm; xem đáp án ngay sau mỗi câu" onClick={() => onStudyQuiz(quiz)}>Ôn tập (không tính điểm) →</button>
                      </div>}
                  {admin && (
                    <button className="icon-danger" onClick={() => onDeleteQuiz(quiz)}>×</button>
                  )}
                  {!admin && quiz.kind === "practice" && (
                    <button
                      className="quiz-delete-button"
                      type="button"
                      onClick={() => onDeletePracticeQuiz(quiz)}
                      aria-label={`Xóa quiz cá nhân ${quiz.title}`}
                    >
                      Xóa
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <Empty
              title="Chưa có quiz"
              copy={admin ? "Tạo quiz thủ công hoặc trích xuất trực tiếp từ PDF." : "Admin chưa tạo quiz cho khóa học này."}
            />
          )}
        </section>

        {/* Flashcards section */}
        <section id="course-flashcards" className="panel flashcard-course-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">SPACED REPETITION</span>
              <h2>Thẻ ghi nhớ</h2>
            </div>
          </div>
          <div className="flashcard-course-body">
            <p >
              {admin ? "Quản lý và tạo bộ flashcard cho khóa học này bằng AI hoặc tải lên từ file." : "Ôn tập kiến thức mỗi ngày với thẻ ghi nhớ thông minh."}
            </p>
            {admin ? (
              <button className="secondary" onClick={onOpenFlashcardManager}>Quản lý Flashcard</button>
            ) : (
              <button className="primary" onClick={onOpenFlashcardPlayer}>Ôn tập ngay</button>
            )}
          </div>
        </section>
      </div>
      <details id="course-question-bank" className="question-bank-details">
        <summary>Ngân hàng câu hỏi theo chương <span>{course.bankQuestionCount} câu · {course.chapters.length} chương</span></summary>
      <section className="question-bank-panel">
        <div>
          <span className="eyebrow">NGÂN HÀNG CÂU HỎI</span>
          <h2>{course.bankQuestionCount} câu trong ngân hàng</h2>
          <p>
            {admin
              ? "Nhập từ PDF hoặc soạn và lưu câu trong Quiz Editor để đưa vào ngân hàng. Để dùng lại: mở quiz → Thêm câu từ ngân hàng → chọn câu → Thêm vào quiz."
              : "Tự chọn chương, số câu và thời gian để tạo một đề luyện tập riêng."}
          </p>
        </div>
        <div className="chapter-summary">
          {course.chapters.slice(0, 6).map((chapter) => (
            <span key={chapter.id}>
              <strong>{chapter.title}</strong>
              <small>{chapter.questionCount} câu</small>
            </span>
          ))}
        </div>
        {admin && <div className="bank-picker-course-actions"><button className="secondary" onClick={() => setManageBank(true)}>Quản lý / xóa câu ngân hàng</button><button className="primary" onClick={onCreateQuiz}>Tạo quiz từ ngân hàng</button><a href="#course-quizzes">Chọn quiz có sẵn</a></div>}
        {!admin && (
          <button className="primary" disabled={!course.bankQuestionCount} onClick={onCreatePractice}>
            ✦ Tạo đề luyện tập
          </button>
        )}
      </section>

      </details>
      {manageBank && admin && <QuestionBankPicker mode="manage" courseId={course.id} chapters={course.chapters}
        onClose={() => setManageBank(false)} onChanged={onBankChanged} />}
    </>
  );
}
