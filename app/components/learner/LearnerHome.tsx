"use client";

import type { AppData, Course, QuizHistory, User } from "@/app/types";
import PageHeading from "@/app/components/ui/PageHeading";
import Empty from "@/app/components/ui/Empty";
import CourseRow from "@/app/components/course/CourseRow";

export default function LearnerHome({
  user,
  data,
  onCourse,
}: {
  user: User;
  data: AppData;
  onCourse: (course: Course) => void;
}) {
  const latest: QuizHistory | undefined = data.quizHistory[0];

  return (
    <>
      <PageHeading
        eyebrow="KHÔNG GIAN CỦA BẠN"
        title={`Chào ${user.displayName}, sẵn sàng học chưa?`}
        copy="Chọn một khóa học, mở tài liệu cần xem và làm quiz khi bạn muốn kiểm tra lại kiến thức."
      />
      <section className="learner-hero">
        <div>
          <span className="eyebrow">HỌC GỌN · NHỚ SÂU</span>
          <h2>Mỗi phiên học chỉ cần<br />một mục tiêu rõ ràng.</h2>
          <p>
            {data.courses.length
              ? `${data.courses.length} khóa học đang còn quyền truy cập.`
              : "Bạn chưa được cấp khóa học hoặc quyền học đã hết hạn."}
          </p>
          {data.courses[0] && (
            <button className="primary" onClick={() => onCourse(data.courses[0])}>
              Vào khóa học đầu tiên →
            </button>
          )}
        </div>
        <div className="hero-metric">
          <span>{latest ? `${latest.score}/${latest.total}` : "—"}</span>
          <small>{latest ? "Kết quả quiz gần nhất" : "Chưa có bài quiz"}</small>
        </div>
      </section>
      <div className="learner-grid">
        <section>
          <div className="section-head">
            <div>
              <span className="eyebrow">KHÓA HỌC</span>
              <h2>Tiếp tục học</h2>
            </div>
          </div>
          {data.courses.length ? (
            <div className="course-stack">
              {data.courses.slice(0, 3).map((course: Course) => (
                <CourseRow key={course.id} course={course} onClick={() => onCourse(course)} />
              ))}
            </div>
          ) : (
            <Empty title="Chưa có khóa học" copy="Liên hệ Admin để được cấp khóa học và thời hạn sử dụng." />
          )}
        </section>
        <section className="panel history-panel">
          <span className="eyebrow">KẾT QUẢ GẦN ĐÂY</span>
          <h2>Lịch sử quiz</h2>
          {data.quizHistory.length ? data.quizHistory.slice(0, 5).map((item: QuizHistory) => (
            <div className="history-row" key={item.id}>
              <span>{item.score}/{item.total}</span>
              <div>
                <strong>{item.title}</strong>
                <small>{new Date(item.submittedAt).toLocaleDateString("vi-VN")}</small>
              </div>
            </div>
          )) : (
            <Empty title="Chưa làm quiz" copy="Kết quả đầu tiên sẽ được lưu ở đây." />
          )}
        </section>
      </div>
    </>
  );
}
