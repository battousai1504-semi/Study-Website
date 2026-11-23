"use client";

import { useState } from "react";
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
  onRestore,
}: {
  data: AppData;
  onCreate: () => void;
  onOpen: (course: Course) => void;
  onEdit: (course: Course) => void;
  onDelete: (course: Course) => void;
  onOpenReports: () => void;
  onRestore: (course: Course) => void;
}) {
  const [scope, setScope] = useState("active"), [search, setSearch] = useState("");
  const shown = data.courses.filter((c) => Boolean(c.isArchived) === (scope === "archived") && `${c.title} ${c.code}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <PageHeading
        eyebrow="QUẢN LÝ HỌC LIỆU"
        title="Khóa học"
        copy="Mỗi khóa học chứa trực tiếp tài liệu PDF và quiz — đúng với cấu trúc gọn của giai đoạn đầu."
        action={<div className="item-actions"><button className="secondary" onClick={onOpenReports}>Báo cáo câu hỏi{data.questionReportCount ? ` (${data.questionReportCount} cần duyệt)` : ""}</button><button className="primary" onClick={onCreate}>＋ Tạo khóa học</button></div>}
      />
      <div className="admin-filters"><label>Tìm khóa học<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tên hoặc mã khóa học" /></label><label>Danh sách<select aria-label="Danh sách khóa học" value={scope} onChange={(e) => setScope(e.target.value)}><option value="active">Khóa đang quản lý</option><option value="archived">Đã lưu trữ</option></select></label><span role="status">{shown.length} khóa học</span></div>
      {shown.length ? (
        <div className="course-grid admin-course-grid">
          {shown.map((course: Course) => (
            <CourseCard
              key={course.id}
              course={course}
              onOpen={() => onOpen(course)}
              admin
              actions={
                <>
                  {course.isArchived ? <button onClick={() => onRestore(course)}>Khôi phục về bản nháp</button> : <><button onClick={() => onEdit(course)}>Sửa</button><button onClick={() => onDelete(course)}>Lưu trữ</button></>}
                </>
              }
            />
          ))}
        </div>
      ) : (
        <Empty title="Không có khóa học trong danh sách này" copy="Thử đổi bộ lọc hoặc tạo khóa học mới." />
      )}
    </>
  );
}
