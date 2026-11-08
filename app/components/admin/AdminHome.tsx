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
  const documents = data.courses.reduce((total, course) => total + course.documents.length, 0);
  const quizzes = data.courses.reduce((total, course) => total + course.quizzes.length, 0);

  return (
    <>
      <PageHeading
        eyebrow="TRUNG TÂM QUẢN TRỊ"
        title="Mọi thứ cần thiết, trong một nơi."
        copy="Tạo tài khoản học viên, chuẩn bị khóa học và đưa tài liệu cùng quiz lên hệ thống."
        action={<button className="primary" onClick={onCreate}>＋ Tạo khóa học</button>}
      />
      <div className="stats-grid">
        <Stat value={data.learners.length} label="Học viên" icon="♙" />
        <Stat value={data.courses.length} label="Khóa học" icon="▤" />
        <Stat value={documents} label="Tài liệu PDF" icon="▱" />
        <Stat value={quizzes} label="Quiz" icon="✓" />
      </div>
      <section className="focus-panel">
        <div>
          <span className="eyebrow">QUY TRÌNH GIAI ĐOẠN ĐẦU</span>
          <h2>Ba bước để một học viên bắt đầu học</h2>
          <p>Tạo tài khoản → tạo khóa học → thêm tài liệu và quiz. Cấu trúc gọn để Admin vận hành nhanh và learner dễ học.</p>
        </div>
        <div className="flow-steps">
          <button onClick={onLearners}>
            <b>01</b><span>Tạo learner<small>Cấp mật khẩu tạm</small></span><i>→</i>
          </button>
          <button onClick={onCourses}>
            <b>02</b><span>Tạo khóa học<small>Đặt tên và mô tả</small></span><i>→</i>
          </button>
          <button onClick={onCourses}>
            <b>03</b><span>Đưa học liệu lên<small>PDF và quiz</small></span><i>✓</i>
          </button>
        </div>
      </section>
      <section className="panel recent-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">KHÓA HỌC GẦN ĐÂY</span>
            <h2>Nội dung đang có</h2>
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
