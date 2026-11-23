"use client";

import type { AppData, Course } from "@/app/types";
import PageHeading from "@/app/components/ui/PageHeading";
import Stat from "@/app/components/ui/Stat";
import Empty from "@/app/components/ui/Empty";

export default function AdminHome({
  data,
  onCourses,
  onLearners,
  onCreate,
}: {
  data: AppData;
  onCourses: () => void;
  onLearners: () => void;
  onCreate: () => void;
}) {
  data = { ...data, courses: data.courses.filter((c) => !c.isArchived) };
  const documents = data.courses.reduce((total, course) => total + course.documents.length, 0);
  const quizzes = data.courses.reduce((total, course) => total + course.quizzes.length, 0);

  return (
    <>
      <PageHeading
        eyebrow="TRUNG TÂM QUẢN TRỊ"
        title="Tổng quan"
        copy="Chuẩn bị học liệu và theo dõi việc học trong một không gian gọn gàng."
        action={<button className="primary" onClick={onCreate}>＋ Tạo khóa học</button>}
      />
      <div className="stats-grid">
        <Stat value={data.learners.length} label="Học viên" icon="♙" />
        <Stat value={data.courses.length} label="Khóa học" icon="▤" />
        <Stat value={documents} label="Tài liệu PDF" icon="▱" />
        <Stat value={quizzes} label="Quiz" icon="✓" />
      </div>
      <nav className="admin-shortcuts" aria-label="Thao tác quản trị">
        <button className="secondary" onClick={onCourses}>Quản lý khóa học →</button>
        <button className="secondary" onClick={onLearners}>Quản lý học viên →</button>
      </nav>
      <section className="panel recent-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">KHÓA HỌC GẦN ĐÂY</span>
            <h2>Khóa học của bạn</h2>
          </div>
          <button className="text-button" onClick={onCourses}>Quản lý tất cả →</button>
        </div>
        {data.courses.length ? (
          <div className="compact-course-list">
            {data.courses.slice(0, 4).map((course: Course) => (
              <div key={course.id}>
                <i style={{ background: course.color }}>{course.code.slice(0, 2)}</i>
                <span>
                  <strong>{course.title}</strong>
                  <small>{course.documents.length} tài liệu · {course.quizzes.length} quiz</small>
                </span>
                <b className={course.status}>{course.status === "published" ? "Đang mở" : "Đã ẩn"}</b>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Chưa có khóa học" copy="Tạo khóa học đầu tiên để bắt đầu đưa tài liệu lên." />
        )}
      </section>
    </>
  );
}
