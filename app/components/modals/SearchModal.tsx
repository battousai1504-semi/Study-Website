"use client";
import { useMemo, useState } from "react";
import type { Course, QuizSummary } from "@/app/types";
import AppDialog from "@/app/components/ui/AppDialog";
import { quizMeta, sharingLabel } from "@/app/lib/format";

/** Lowercase without Vietnamese accents, so "giai phau" finds "Giải phẫu". */
export const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

export default function SearchModal({ onClose, courses, onSelectCourse, onSelectQuiz }: {
  onClose: () => void; courses: Course[]; onSelectCourse: (course: Course) => void; onSelectQuiz: (quiz: QuizSummary, course: Course) => void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const matches = (text: string) => { const value = plain(text); return words.every((word) => value.includes(word)); };
    return courses.filter((course) => !course.isArchived).flatMap((course) => [
      ...(matches(course.title) ? [{ id: `c${course.id}`, type: "Khóa học", title: course.title, subtitle: sharingLabel(course), select: () => onSelectCourse(course) }] : []),
      ...course.quizzes.filter((quiz) => matches(quiz.title)).map((quiz) => ({ id: `q${quiz.id}`, type: "Quiz", title: quiz.title, subtitle: `${course.title} · ${quizMeta(quiz)}`, select: () => onSelectQuiz(quiz, course) })),
      ...course.documents.filter((document) => matches(document.name)).map((document) => ({ id: `d${document.id}`, type: "PDF", title: document.name, subtitle: course.title, select: () => { window.open(`/api/documents?id=${encodeURIComponent(document.id)}`, "_blank", "noopener,noreferrer"); } })),
    ]);
  }, [query, courses, onSelectCourse, onSelectQuiz]);
  return <AppDialog title="Tìm kiếm" onClose={onClose} className="search-dialog">
    <label>Tên khóa học, quiz hoặc tài liệu<input type="search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && results[0]) { event.preventDefault(); onClose(); results[0].select(); } }} /></label>
    <div className="search-results">{results.slice(0, 40).map((result) => <button className="search-result" key={result.id} onClick={() => { onClose(); result.select(); }}><small>{result.type}</small><strong>{result.title}</strong><span>{result.subtitle}</span></button>)}
      {!!query.trim() && !results.length && <p role="status">Không tìm thấy. Thử từ khác.</p>}</div>
  </AppDialog>;
}
