"use client";
import { useMemo, useState } from "react";
import type { Course, Quiz, Role } from "@/app/types";
import AppDialog from "@/app/components/ui/AppDialog";
export default function SearchModal({ onClose, courses, role, onSelectCourse, onSelectQuiz }: {
  isOpen?: boolean; onClose: () => void; courses: Course[]; role: Role;
  onSelectCourse: (c: Course) => void; onSelectQuiz: (q: Quiz, c: Course) => void; onSelectFlashcards?: (c: Course) => void;
}) {
  const [query, setQuery] = useState(""), [category, setCategory] = useState("all");
  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("vi"); if (!q) return [];
    return courses.filter((c) => !c.isArchived).flatMap((c) => {
      const items: { id: string; type: string; title: string; subtitle: string; select: () => void }[] = [];
      if ((category === "all" || category === "course") && `${c.code} ${c.title}`.toLocaleLowerCase("vi").includes(q)) items.push({ id: `c${c.id}`, type: "Khóa học", title: c.title, subtitle: `${c.code} · ${c.status === "draft" ? "Bản nháp / ẩn" : "Đang mở"}`, select: () => onSelectCourse(c) });
      if (category === "all" || category === "quiz") for (const quiz of c.quizzes) if (quiz.title.toLocaleLowerCase("vi").includes(q)) items.push({ id: `q${quiz.id}`, type: "Quiz", title: quiz.title, subtitle: `${c.code} · ${quiz.questionCount} câu · ${quiz.status === "draft" ? "Bản nháp" : "Đã xuất bản"}`, select: () => onSelectQuiz(quiz, c) });
      if (category === "all" || category === "document") for (const doc of c.documents) if (doc.name.toLocaleLowerCase("vi").includes(q)) items.push({ id: `d${doc.id}`, type: "PDF", title: doc.name, subtitle: `${c.code} · ${doc.isVisibleToLearners ? "Học viên được xem" : "Tài liệu ẩn"}`, select: () => { window.open(`/api/documents?id=${encodeURIComponent(doc.id)}`, "_blank", "noopener,noreferrer"); } });
      return items;
    });
  }, [query, category, courses, onSelectCourse, onSelectQuiz]);
  return <AppDialog title="Tìm kiếm StudyFlow" onClose={onClose} className="search-dialog"><label>Từ khóa<input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tên/mã khóa, quiz hoặc tài liệu" /></label><label>Loại kết quả<select aria-label="Loại kết quả" value={category} onChange={(e) => setCategory(e.target.value)}><option value="all">Tất cả</option><option value="course">Khóa học</option><option value="quiz">Quiz</option><option value="document">Tài liệu PDF</option></select></label><p role="status">{!query.trim() ? "Nhập từ khóa. Dùng Tab để chọn kết quả, Enter để mở, Esc để đóng." : `${results.length} kết quả${results.length > 60 ? " · hiển thị 60 đầu tiên, thêm từ khóa để thu hẹp" : ""}`}</p><div className="search-results">{results.slice(0, 60).map((r) => <button className="search-result" key={r.id} onClick={() => { r.select(); onClose(); }}><small>{r.type}</small><strong>{r.title}</strong><span>{r.subtitle}</span></button>)}{!!query.trim() && !results.length && <p>Không tìm thấy. Thử từ khóa khác{role === "admin" ? "; khóa đã lưu trữ nằm trong bộ lọc Đã lưu trữ" : ""}.</p>}</div></AppDialog>;
}
