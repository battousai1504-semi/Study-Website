"use client";
import type { Course } from "@/app/types";
import Empty from "@/app/components/ui/Empty";
import PageHeading from "@/app/components/ui/PageHeading";
import { courseColor, formatAgo, sharingLabel } from "@/app/lib/format";

export function CourseTile({ course, onOpen }: { course: Course; onOpen: (course: Course) => void }) {
  const waiting = course.quizzes.reduce((sum, quiz) => sum + quiz.importWarningCount, 0);
  const quizzes = course.quizzes.filter((quiz) => quiz.kind !== "practice").length;
  return <button type="button" className="course-tile" style={{ "--course-color": courseColor(course.color) } as React.CSSProperties} onClick={() => onOpen(course)}>
    <strong>{course.title}</strong>
    <span>{quizzes} quiz · {course.documents.length} tài liệu</span>
    <span className="tile-foot"><span className={`tag ${course.isOwner && course.sharing === "private" ? "" : "shared"}`}>{sharingLabel(course)}</span>{waiting > 0 && <span className="tag warning">{waiting} câu cần xem lại</span>}</span>
    {course.lastStudiedAt && <small>Làm bài gần nhất: {formatAgo(course.lastStudiedAt)}</small>}
  </button>;
}

export default function Courses({ courses, reportCount, onOpen, onCreate, onRestore, onReports }: {
  courses: Course[]; reportCount: number; onOpen: (course: Course) => void; onCreate: () => void; onRestore: (course: Course) => void; onReports: () => void;
}) {
  const active = courses.filter((course) => !course.isArchived), mine = active.filter((course) => course.isOwner), shared = active.filter((course) => !course.isOwner), archived = courses.filter((course) => course.isArchived);
  return <>
    <PageHeading title="Khóa học" action={<div className="heading-actions">{reportCount > 0 && <button className="secondary" onClick={onReports}><b className="count warning">{reportCount}</b> câu bị báo sai</button>}<button className="primary" onClick={onCreate}>＋ Tạo khóa học</button></div>} />
    <section className="tile-section"><h2>Khóa của tôi</h2>
      {mine.length ? <div className="tile-grid">{mine.map((course) => <CourseTile key={course.id} course={course} onOpen={onOpen} />)}</div>
        : <Empty title="Bạn chưa có khóa học nào" copy="Tạo một khóa, tải PDF lên rồi tạo quiz từ đó." action={<button className="primary" onClick={onCreate}>＋ Tạo khóa học</button>} />}
    </section>
    {shared.length > 0 && <section className="tile-section"><h2>Được chia sẻ với tôi</h2><div className="tile-grid">{shared.map((course) => <CourseTile key={course.id} course={course} onOpen={onOpen} />)}</div></section>}
    {archived.length > 0 && <details className="archived-courses"><summary>Đã lưu trữ ({archived.length})</summary><ul>{archived.map((course) => <li key={course.id}><span>{course.title}</span><button className="secondary" onClick={() => onRestore(course)}>Khôi phục</button></li>)}</ul></details>}
  </>;
}
