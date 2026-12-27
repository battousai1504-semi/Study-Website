"use client";

import type { Course, CourseCounts, CourseTab, DocumentItem, QuizSummary } from "@/app/types";
import QuestionBankPicker from "@/app/components/modals/QuestionBankPicker";
import Empty from "@/app/components/ui/Empty";
import MoreMenu from "@/app/components/ui/MoreMenu";
import { formatBytes } from "@/app/lib/api-client";
import { courseColor, formatDate, quizMeta, sharingLabel } from "@/app/lib/format";

export type CourseActions = {
  onBack: () => void;
  onTab: (tab: CourseTab) => void;
  onPlay: (quizId: number) => void;
  onStudy: (quizId: number) => void;
  onEdit: (quizId: number, questionId?: number) => void;
  onPractice: () => void;
  onRetryWrong: () => void;
  onShare: () => void;
  onEditCourse: () => void;
  onChapters: () => void;
  onArchive: () => void;
  onNewQuiz: () => void;
  onImport: (document: Pick<DocumentItem, "id" | "name"> | null) => void;
  onUpload: () => void;
  onToggleQuiz: (quiz: QuizSummary) => void;
  onDeleteQuiz: (quiz: QuizSummary) => void;
  onToggleDocument: (document: DocumentItem) => void;
  onDeleteDocument: (document: DocumentItem) => void;
  onBankChanged: () => Promise<void>;
};

function QuizRow({ quiz, course, counts, actions }: { quiz: QuizSummary; course: Course; counts?: CourseCounts["quizzes"][number]; actions: CourseActions }) {
  const editable = course.isOwner && quiz.kind !== "practice", shared = course.isOwner && course.sharing !== "private";
  const usable = counts?.readyCount !== 0;
  return <li className="quiz-row">
    <div className="quiz-row-main">
      <strong>{quiz.title}</strong>
      <span>{quizMeta(quiz, counts)}{editable && quiz.attemptCount > 0 ? ` · bạn học làm ${quiz.attemptCount} lượt` : ""}</span>
      <span className="tags">
        {quiz.hasDraft && <span className="tag">Đang làm dở</span>}
        {quiz.hasStudyProgress && !quiz.hasDraft && <span className="tag">Đang ôn dở</span>}
        {editable && quiz.importWarningCount > 0 && <button type="button" className="tag warning" onClick={() => actions.onEdit(quiz.id)}>{quiz.importWarningCount} câu cần xem lại</button>}
        {editable && shared && quiz.status === "draft" && <span className="tag">Đang ẩn với bạn học</span>}
      </span>
    </div>
    {quiz.lastTotal ? <div className="quiz-row-score"><strong className="score">{quiz.lastScore}/{quiz.lastTotal}</strong><small>lần gần nhất</small></div> : null}
    <div className="quiz-row-actions">
      {usable ? <>
        <button className="primary" title="Xem đáp án ngay sau mỗi câu, không tính điểm" onClick={() => actions.onStudy(quiz.id)}>Ôn tập</button>
        <button className="secondary" title="Nộp bài để chấm điểm, kết quả lưu vào Tiến độ" onClick={() => actions.onPlay(quiz.id)}>{quiz.hasDraft ? "Làm tiếp" : "Làm bài"}</button>
      </> : !editable && <span className="muted">Chưa có câu dùng được</span>}
      {editable && <button className={usable ? "secondary" : "primary"} onClick={() => actions.onEdit(quiz.id)}>{usable ? "Sửa" : "Soạn câu hỏi"}</button>}
      {(editable || quiz.kind === "practice") && <MoreMenu label={`Thao tác khác với ${quiz.title}`}>
        {editable && shared && <button type="button" onClick={() => actions.onToggleQuiz(quiz)}>{quiz.status === "published" ? "Ẩn với bạn học" : "Cho bạn học xem"}</button>}
        <button type="button" className="danger" onClick={() => actions.onDeleteQuiz(quiz)}>Xóa quiz</button>
      </MoreMenu>}
    </div>
  </li>;
}

export default function CourseDetail({ course, counts, tab, wrongCount, actions }: { course: Course; counts: CourseCounts | null; tab: CourseTab; wrongCount: number; actions: CourseActions }) {
  const owner = course.isOwner, quizzes = course.quizzes.filter((quiz) => quiz.kind !== "practice"), practice = course.quizzes.filter((quiz) => quiz.kind === "practice");
  const tabs: { id: CourseTab; label: string; count?: number }[] = [
    { id: "quizzes", label: "Quiz", count: quizzes.length },
    { id: "documents", label: "Tài liệu", count: course.documents.length },
    ...(owner ? [{ id: "bank" as const, label: "Ngân hàng câu hỏi", count: counts?.bankQuestionCount }] : []),
  ];
  const canPractice = Boolean(counts && (counts.bankQuestionCount || Object.values(counts.quizzes).some((quiz) => quiz.readyCount)));
  const active = tabs.some((item) => item.id === tab) ? tab : "quizzes";
  return <>
    <button className="back-button" onClick={actions.onBack}>← Khóa học</button>
    <header className="course-head" style={{ "--course-color": courseColor(course.color) } as React.CSSProperties}>
      <div>
        <h1>{course.title}</h1>
        {course.description && <p>{course.description}</p>}
        <div className="course-head-meta">
          {owner ? <button type="button" className={`share-status ${course.sharing}`} onClick={actions.onShare}><span>{sharingLabel(course)}</span><b>{course.sharing === "private" ? "Chia sẻ" : "Đổi"}</b></button> : <span className="tag shared">{sharingLabel(course)}</span>}
          {owner && <MoreMenu label="Thao tác khác với khóa học"><button type="button" onClick={actions.onEditCourse}>Sửa tên, mô tả, màu</button><button type="button" onClick={actions.onChapters}>Quản lý chương</button><button type="button" onClick={actions.onArchive}>Lưu trữ khóa học</button></MoreMenu>}
        </div>
      </div>
      <div className="course-head-actions">
        {wrongCount > 0 && <button className="secondary" onClick={actions.onRetryWrong}>Ôn lại {Math.min(wrongCount, 40)} câu sai</button>}
        {canPractice && <button className="secondary" onClick={actions.onPractice}>Tạo đề luyện tập</button>}
      </div>
    </header>
    <nav className="course-tabs" aria-label="Nội dung khóa học">
      {tabs.map((item) => <button key={item.id} type="button" aria-current={active === item.id ? "page" : undefined} onClick={() => actions.onTab(item.id)}>{item.label} <span>{item.count}</span></button>)}
    </nav>

    {active === "quizzes" && <section aria-label="Quiz">
      {owner && <div className="tab-actions"><button className="primary" onClick={() => actions.onImport(null)}>Tạo quiz từ PDF</button><button className="secondary" onClick={actions.onNewQuiz}>Tự soạn quiz</button></div>}
      {quizzes.length ? <ul className="quiz-rows">{quizzes.map((quiz) => <QuizRow key={quiz.id} quiz={quiz} course={course} counts={counts?.quizzes[quiz.id]} actions={actions} />)}</ul>
        : <Empty title="Chưa có quiz" copy={owner ? "Tạo quiz từ một tệp PDF có sẵn câu hỏi, hoặc tự soạn." : "Chủ khóa chưa cho xem quiz nào."} />}
      {practice.length > 0 && <><h2 className="section-title">Đề luyện tập của tôi</h2><ul className="quiz-rows">{practice.map((quiz) => <QuizRow key={quiz.id} quiz={quiz} course={course} counts={counts?.quizzes[quiz.id]} actions={actions} />)}</ul></>}
    </section>}

    {active === "documents" && <section aria-label="Tài liệu">
      {owner && <div className="tab-actions"><button className="primary" onClick={actions.onUpload}>Tải PDF lên</button></div>}
      {course.documents.length ? <ul className="quiz-rows">{course.documents.map((document) => <li className="quiz-row" key={document.id}>
        <div className="quiz-row-main"><strong>{document.name}</strong><span>{formatBytes(document.size)} · {formatDate(document.createdAt)}</span>
          {owner && course.sharing !== "private" && !document.isVisibleToLearners && <span className="tags"><span className="tag">Đang ẩn với bạn học</span></span>}</div>
        <div className="quiz-row-actions">
          <a className="secondary" href={`/api/documents?id=${encodeURIComponent(document.id)}`} target="_blank" rel="noreferrer">Mở</a>
          {owner && <button className="secondary" onClick={() => actions.onImport(document)}>Tạo quiz</button>}
          {owner && <MoreMenu label={`Thao tác khác với ${document.name}`}>
            {course.sharing !== "private" && <button type="button" onClick={() => actions.onToggleDocument(document)}>{document.isVisibleToLearners ? "Ẩn với bạn học" : "Cho bạn học xem"}</button>}
            <button type="button" className="danger" onClick={() => actions.onDeleteDocument(document)}>Xóa tài liệu</button>
          </MoreMenu>}
        </div>
      </li>)}</ul> : <Empty title="Chưa có tài liệu" copy={owner ? "Tải tệp PDF đầu tiên lên, tối đa 20 MB mỗi tệp." : "Chủ khóa chưa chia sẻ tài liệu nào."} />}
    </section>}

    {active === "bank" && owner && <><div className="tab-actions"><button className="secondary" onClick={actions.onChapters}>Quản lý chương</button></div><QuestionBankPicker key={`${course.id}:${course.chapters.map((chapter) => chapter.title).join("|")}`} mode="manage" courseId={course.id} chapters={course.chapters} onChanged={actions.onBankChanged} onEdit={actions.onEdit} /></>}
  </>;
}
