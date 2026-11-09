"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import type { Course, Quiz, DocumentItem, Role } from "@/app/types";

export type SearchResult = {
  id: string;
  category: "course" | "quiz" | "document" | "flashcard";
  categoryLabel: string;
  title: string;
  subtitle: string;
  badge?: string;
  badgeTone?: "success" | "warning" | "default";
  onSelect: () => void;
};

export default function SearchModal({
  isOpen,
  onClose,
  courses,
  role,
  onSelectCourse,
  onSelectQuiz,
  onSelectFlashcards,
}: {
  isOpen: boolean;
  onClose: () => void;
  courses: Course[];
  role: Role;
  onSelectCourse: (course: Course) => void;
  onSelectQuiz: (quiz: Quiz, course: Course) => void;
  onSelectFlashcards: (course: Course) => void;
}) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "course" | "quiz" | "document">("all");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery("");
    }
  }, [isOpen]);

  // Keyboard navigation & closing
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Search indexing
  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const items: SearchResult[] = [];

    courses.forEach((course) => {
      // 1. Match course
      if (
        categoryFilter === "all" ||
        categoryFilter === "course"
      ) {
        const titleMatch = course.title.toLowerCase().includes(q);
        const codeMatch = course.code.toLowerCase().includes(q);
        if (titleMatch || codeMatch) {
          items.push({
            id: `course-${course.id}`,
            category: "course",
            categoryLabel: "Khóa học",
            title: course.title,
            subtitle: `Mã: ${course.code} · ${course.quizzes?.length ?? 0} quiz · ${course.documents?.length ?? 0} tài liệu`,
            badge: course.status === "published" ? "Đang mở" : "Bản nháp",
            badgeTone: course.status === "published" ? "success" : "default",
            onSelect: () => {
              onSelectCourse(course);
              onClose();
            },
          });
        }
      }

      // 2. Match quizzes
      if (
        categoryFilter === "all" ||
        categoryFilter === "quiz"
      ) {
        course.quizzes?.forEach((quiz) => {
          if (quiz.title.toLowerCase().includes(q)) {
            items.push({
              id: `quiz-${quiz.id}`,
              category: "quiz",
              categoryLabel: "Quiz",
              title: quiz.title,
              subtitle: `Thuộc: ${course.title} (${course.code}) · ${quiz.questionCount} câu hỏi`,
              badge: quiz.kind === "practice" ? "Luyện tập" : quiz.status === "published" ? "Đang mở" : "Bản nháp",
              badgeTone: quiz.status === "published" ? "success" : "default",
              onSelect: () => {
                onSelectQuiz(quiz, course);
                onClose();
              },
            });
          }
        });
      }

      // 3. Match documents
      if (
        categoryFilter === "all" ||
        categoryFilter === "document"
      ) {
        course.documents?.forEach((doc) => {
          if (doc.name.toLowerCase().includes(q)) {
            items.push({
              id: `doc-${doc.id}`,
              category: "document",
              categoryLabel: "Tài liệu",
              title: doc.name,
              subtitle: `Thuộc: ${course.title} (${course.code}) · PDF`,
              badge: doc.isVisibleToLearners ? "Công khai" : "Ẩn",
              badgeTone: doc.isVisibleToLearners ? "success" : "default",
              onSelect: () => {
                window.open(`/api/documents?id=${encodeURIComponent(doc.id)}`, "_blank");
                onClose();
              },
            });
          }
        });
      }
    });

    return items;
  }, [query, categoryFilter, courses, onSelectCourse, onSelectQuiz, onClose]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(4px)",
        zIndex: 9999,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "80px 20px 20px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "680px",
          background: "var(--surface-1, #1e1938)",
          borderRadius: "16px",
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.6)",
          border: "1px solid var(--border-color, rgba(255, 255, 255, 0.12))",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          maxHeight: "80vh",
          animation: "slideIn 0.18s ease-out",
        }}
      >
        {/* Search Input Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: "16px 20px",
            borderBottom: "1px solid var(--border-color, rgba(255, 255, 255, 0.08))",
            gap: "12px",
          }}
        >
          <span style={{ fontSize: "20px", opacity: 0.6 }}>🔍</span>
          <input
            ref={inputRef}
            type="text"
            placeholder="Tìm kiếm khóa học, bài quiz, tài liệu PDF..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              color: "var(--text-main, #ffffff)",
              fontSize: "16px",
              outline: "none",
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-light, #94a3b8)",
                cursor: "pointer",
                fontSize: "16px",
                padding: "4px 8px",
              }}
            >
              ✕
            </button>
          )}
          <span
            style={{
              padding: "2px 8px",
              fontSize: "11px",
              background: "rgba(255, 255, 255, 0.08)",
              borderRadius: "4px",
              color: "var(--text-light, #94a3b8)",
              letterSpacing: "0.5px",
            }}
          >
            ESC
          </span>
        </div>

        {/* Filter Categories */}
        <div
          style={{
            display: "flex",
            gap: "8px",
            padding: "10px 20px",
            borderBottom: "1px solid var(--border-color, rgba(255, 255, 255, 0.05))",
            background: "rgba(0, 0, 0, 0.15)",
          }}
        >
          {[
            { id: "all", label: "Tất cả" },
            { id: "course", label: "Khóa học" },
            { id: "quiz", label: "Quiz" },
            { id: "document", label: "Tài liệu PDF" },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id as any)}
              style={{
                padding: "4px 12px",
                fontSize: "12px",
                borderRadius: "20px",
                border: "none",
                cursor: "pointer",
                background: categoryFilter === cat.id ? "var(--primary-color, #7c3aed)" : "rgba(255, 255, 255, 0.06)",
                color: categoryFilter === cat.id ? "#fff" : "var(--text-light, #94a3b8)",
                fontWeight: categoryFilter === cat.id ? 600 : 400,
                transition: "all 0.15s ease",
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Results List */}
        <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px" }}>
          {!query.trim() ? (
            <div style={{ padding: "40px 20px", textAlign: "center", color: "var(--text-light, #94a3b8)" }}>
              <div style={{ fontSize: "32px", marginBottom: "12px", opacity: 0.5 }}>⚡</div>
              <p style={{ margin: 0, fontSize: "14px" }}>Nhập từ khóa để tìm kiếm nhanh khóa học, quiz hoặc tài liệu</p>
            </div>
          ) : results.length === 0 ? (
            <div style={{ padding: "40px 20px", textAlign: "center", color: "var(--text-light, #94a3b8)" }}>
              <div style={{ fontSize: "32px", marginBottom: "12px", opacity: 0.5 }}>🔎</div>
              <p style={{ margin: 0, fontSize: "14px" }}>Không tìm thấy kết quả nào phù hợp với &quot;{query}&quot;</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {results.map((res) => (
                <div
                  key={res.id}
                  onClick={res.onSelect}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 14px",
                    borderRadius: "10px",
                    cursor: "pointer",
                    background: "rgba(255, 255, 255, 0.03)",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(124, 58, 237, 0.15)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "rgba(255, 255, 255, 0.03)";
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0, flex: 1 }}>
                    <span
                      style={{
                        padding: "4px 8px",
                        fontSize: "11px",
                        fontWeight: 600,
                        borderRadius: "6px",
                        background:
                          res.category === "course"
                            ? "rgba(59, 130, 246, 0.15)"
                            : res.category === "quiz"
                            ? "rgba(16, 185, 129, 0.15)"
                            : "rgba(245, 158, 11, 0.15)",
                        color:
                          res.category === "course"
                            ? "#60a5fa"
                            : res.category === "quiz"
                            ? "#34d399"
                            : "#fbbf24",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {res.categoryLabel}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: "14px",
                          color: "var(--text-main, #ffffff)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {res.title}
                      </div>
                      <div
                        style={{
                          fontSize: "12px",
                          color: "var(--text-light, #94a3b8)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {res.subtitle}
                      </div>
                    </div>
                  </div>

                  {res.badge && (
                    <span
                      style={{
                        padding: "2px 8px",
                        fontSize: "11px",
                        borderRadius: "12px",
                        fontWeight: 500,
                        background:
                          res.badgeTone === "success"
                            ? "rgba(16, 185, 129, 0.1)"
                            : "rgba(255, 255, 255, 0.06)",
                        color:
                          res.badgeTone === "success"
                            ? "#34d399"
                            : "var(--text-light, #94a3b8)",
                        marginLeft: "12px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {res.badge}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
