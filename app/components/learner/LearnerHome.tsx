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
        title={`Chào ${user.displayName}.`}
        copy="Tiếp tục với tài liệu, luyện một đề quiz hoặc ôn lại các thẻ ghi nhớ."
      />
      <div className="study-overview">
        <span><strong>{data.courses.length}</strong> khóa học của bạn</span>
        <span>{latest ? `Quiz gần nhất: ${latest.score}/${latest.total} câu đúng` : "Kết quả học tập sẽ được lưu sau mỗi bài quiz."}</span>
      </div>
      <div className="learner-grid">
        <section>
          <div className="section-head">
            <div>
              <span className="eyebrow">KHÓA HỌC</span>
              <h2>Chọn khóa học để tiếp tục</h2>
            </div>
          </div>
          {data.courses.length ? (
            <div className="course-stack">
              {data.courses.map((course: Course) => (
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
