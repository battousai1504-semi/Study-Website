"use client";

import type { ReactNode } from "react";
import type { Course } from "@/app/types";

export default function CourseCard({
  course,
  onOpen,
  admin = false,
  actions,
}: {
  course: Course;
  onOpen: () => void;
  admin?: boolean;
  actions?: ReactNode;
}) {
  return (
    <article className="course-card">
      <div className="course-accent" style={{ "--course-color": course.color } as React.CSSProperties}>
        <span>{course.code}</span>
        <b>{course.isArchived ? "ĐÃ LƯU TRỮ" : course.status === "published" ? "ĐANG MỞ" : "BẢN NHÁP / ẨN"}</b>
      </div>
      <div className="course-card-body">
        <span className="eyebrow">{course.documents.length} TÀI LIỆU · {course.quizzes.length} QUIZ</span>
        <h2>{course.title}</h2>
        <p>{course.description || "Chưa có mô tả cho khóa học này."}</p>
        {!admin && (
          <div className="course-access-expiry">
            ⌁ {course.accessExpiresAt
              ? `Học đến ${new Date(course.accessExpiresAt).toLocaleDateString("vi-VN")}`
              : "Quyền học không thời hạn"}
          </div>
        )}
        <button className="primary wide" onClick={onOpen} disabled={course.isArchived}>
          {admin ? "Quản lý học liệu" : "Vào khóa học"} →
        </button>
        {actions && <div className="card-actions">{actions}</div>}
      </div>
    </article>
  );
}
