"use client";

import type { Course } from "@/app/types";
import PageHeading from "@/app/components/ui/PageHeading";
import Empty from "@/app/components/ui/Empty";
import CourseCard from "@/app/components/course/CourseCard";

export default function LearnerCourses({
  courses,
  onOpen,
}: {
  courses: Course[];
  onOpen: (course: Course) => void;
}) {
  return (
    <>
      <PageHeading
        eyebrow="THƯ VIỆN HỌC TẬP"
        title="Khóa học đang mở"
        copy="Tất cả tài liệu và quiz được sắp xếp theo từng khóa học."
      />
      {courses.length ? (
        <div className="course-grid">
          {courses.map((course: Course) => (
            <CourseCard key={course.id} course={course} onOpen={() => onOpen(course)} />
          ))}
        </div>
      ) : (
        <Empty title="Chưa có khóa học" copy="Hãy quay lại sau khi Admin xuất bản nội dung." />
      )}
    </>
  );
}
