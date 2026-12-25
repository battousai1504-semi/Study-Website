"use client";
import type { AppData, Course, ProgressData, UnfinishedWork, User } from "@/app/types";
import { CourseTile } from "@/app/components/course/Courses";
import Empty from "@/app/components/ui/Empty";
import PageHeading from "@/app/components/ui/PageHeading";
import Skeleton from "@/app/components/ui/Skeleton";
import { formatAgo } from "@/app/lib/format";

export default function Home({ user, data, progress, progressError, onRetryProgress, onCourse, onCourses, onCreate, onContinue, onRetryWrong, onEdit, onReports, onMembers }: {
  user: User; data: AppData; progress: ProgressData | null; progressError: string; onRetryProgress: () => void;
  onCourse: (course: Course) => void; onCourses: () => void; onCreate: () => void; onContinue: (work: UnfinishedWork) => void;
  onRetryWrong: (courseId: number) => void; onEdit: (quizId: number) => void; onReports: () => void; onMembers: () => void;
}) {
  const active = data.courses.filter((course) => !course.isArchived);
  const used = (course: Course) => course.lastStudiedAt && course.lastStudiedAt > course.updatedAt ? course.lastStudiedAt : course.updatedAt;
  const recent = [...active].sort((a, b) => used(b).localeCompare(used(a))).slice(0, 4);
  const reviews = active.filter((course) => course.isOwner).flatMap((course) => course.quizzes.filter((quiz) => quiz.importWarningCount > 0).map((quiz) => ({ quiz, course })));
  const todo = data.pendingMemberCount + data.questionReportCount + reviews.length;
  const title = (courseId: number) => active.find((course) => course.id === courseId)?.title ?? "Khóa học";

  if (!active.length) return <>
    <PageHeading title={`Chào ${user.displayName}`} />
    {data.pendingMemberCount > 0 && <section className="home-block"><h2>Việc cần làm</h2><ul className="todo-list"><li><b className="count warning">{data.pendingMemberCount}</b> <span>người xin tạo tài khoản</span><button className="secondary" onClick={onMembers}>Xem</button></li></ul></section>}
    <Empty title="Bắt đầu bằng một khóa học" copy="Tạo khóa học, tải PDF lên, rồi tạo quiz để ôn. Khóa mới chỉ mình bạn thấy." action={<button className="primary" onClick={onCreate}>＋ Tạo khóa học</button>} />
  </>;

  return <>
    <PageHeading title={`Chào ${user.displayName}`} />
    {progressError ? <p className="form-error" role="alert">{progressError} <button type="button" onClick={onRetryProgress}>Thử lại</button></p>
      : !progress ? <Skeleton height="92px" />
      : progress.unfinished.length > 0 && <section className="home-block"><h2>Học tiếp</h2><ul className="todo-list resume-list">
        {progress.unfinished.slice(0, 4).map((work) => <li key={`${work.mode}-${work.quizId}`}><span>{work.quizTitle}<small>{work.mode === "study" ? "Ôn tập" : "Làm bài"} · xong {work.answeredCount}/{work.questionCount} câu · {work.courseTitle} · {formatAgo(work.updatedAt).toLowerCase()}</small></span><button className="primary" onClick={() => onContinue(work)}>Tiếp tục</button></li>)}
      </ul></section>}

    {todo > 0 && <section className="home-block"><h2>Việc cần làm</h2><ul className="todo-list">
      {data.pendingMemberCount > 0 && <li><b className="count warning">{data.pendingMemberCount}</b> <span>người xin tạo tài khoản</span><button className="secondary" onClick={onMembers}>Duyệt</button></li>}
      {data.questionReportCount > 0 && <li><b className="count warning">{data.questionReportCount}</b> <span>câu bị bạn học báo sai</span><button className="secondary" onClick={onReports}>Kiểm tra</button></li>}
      {reviews.slice(0, 4).map(({ quiz, course }) => <li key={quiz.id}><b className="count warning">{quiz.importWarningCount}</b> <span>câu cần xem lại trong “{quiz.title}”<small>{course.title}</small></span><button className="secondary" onClick={() => onEdit(quiz.id)}>Xem lại</button></li>)}
      {reviews.length > 4 && <li><span>Và {reviews.length - 4} quiz khác cần xem lại</span><button className="secondary" onClick={onCourses}>Mở khóa học</button></li>}
    </ul></section>}

    {progress && progress.wrongByCourse.length > 0 && <section className="home-block"><h2>Câu sai cần ôn lại</h2><ul className="todo-list">
      {progress.wrongByCourse.map((item) => <li key={item.courseId}><b className="count">{item.count}</b> <span>câu sai trong “{title(item.courseId)}”</span><button className="secondary" onClick={() => onRetryWrong(item.courseId)}>Ôn lại</button></li>)}
    </ul></section>}

    <section className="home-block"><div className="home-block-head"><h2>Khóa học gần đây</h2>{active.length > recent.length && <button className="text-button" onClick={onCourses}>Xem tất cả ({active.length})</button>}</div>
      <div className="tile-grid">{recent.map((course) => <CourseTile key={course.id} course={course} onOpen={onCourse} />)}</div>
    </section>
  </>;
}
