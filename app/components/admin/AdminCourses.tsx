"use client";

import type { AppData, Course } from "@/app/types";
import PageHeading from "@/app/components/ui/PageHeading";
import Empty from "@/app/components/ui/Empty";
import CourseCard from "@/app/components/course/CourseCard";

export default function AdminCourses({
  data,
  onCreate,
  onOpen,
  onEdit,
  onDelete,
  onOpenReports,
}: {
  data: AppData;
  onCreate: () => void;
  onOpen: (course: Course) => void;
  onEdit: (course: Course) => void;
  onDelete: (course: Course) => void;
  onOpenReports: () => void;
}) {
  return (
    <>
      <PageHeading
        eyebrow="QUẢN LÝ HỌC LIỆU"
        title="Khóa học"
        copy="Mỗi khóa học chứa trực tiếp tài liệu PDF và quiz — đúng với cấu trúc gọn của giai đoạn đầu."
        action={<div className="item-actions"><button className="secondary" onClick={onOpenReports}>Báo cáo câu hỏi{data.questionReportCount ? ` (${data.questionReportCount} cần duyệt)` : ""}</button><button className="primary" onClick={onCreate}>＋ Tạo khóa học</button></div>}
      />
      {data.courses.length ? (
        <div className="course-grid admin-course-grid">
          {data.courses.map((course: Course) => (
            <CourseCard
              key={course.id}
              course={course}
              onOpen={() => onOpen(course)}
              admin
              actions={
                <>
                  <button onClick={() => onEdit(course)}>Sửa</button>
                  <button className="danger-link" onClick={() => onDelete(course)}>Xóa</button>
                </>
              }
            />
          ))}
        </div>
      ) : (
        <Empty title="Chưa có khóa học" copy="Tạo khóa học đầu tiên, sau đó tải PDF và tạo quiz." />
      )}
    </>
  );
}
