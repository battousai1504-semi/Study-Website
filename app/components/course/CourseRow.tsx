"use client";

import type { Course } from "@/app/types";

export default function CourseRow({ course, onClick }: { course: Course; onClick: () => void }) {
  return (
    <button className="course-row" onClick={onClick}>
      <i style={{ background: course.color }}>{course.code.slice(0, 2)}</i>
      <span>
        <strong>{course.title}</strong>
        <small>{course.description || "Khóa học StudyFlow"}</small>
      </span>
      <b>{course.documents.length} PDF · {course.quizzes.length} quiz</b>
      <em>→</em>
    </button>
  );
}
