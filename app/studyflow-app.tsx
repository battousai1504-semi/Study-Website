"use client";

import { FormEvent, useCallback, useState, useEffect, useMemo } from "react";
import QuizEditor from "./quiz-editor";
import QuizImportModal from "./quiz-import-modal";
import PracticeQuizModal from "./practice-quiz-modal";

// Types
import type { AppData, Course, DocumentItem, Learner, Modal, Quiz, QuizDraft, StudyQuiz, User, View } from "@/app/types";

// Shared utils
import { api, fileToBase64 } from "@/app/lib/api-client";

// Auth screens
import LoadingScreen from "@/app/components/auth/LoadingScreen";
import LoginScreen from "@/app/components/auth/LoginScreen";
import ChangePasswordScreen from "@/app/components/auth/ChangePasswordScreen";

// Layout
import NavigationShell from "@/app/components/layout/NavigationShell";
import Sidebar from "@/app/components/layout/Sidebar";
import Topbar, { type TopbarNotification } from "@/app/components/layout/Topbar";
import ToastContainer, { type Toast } from "@/app/components/ui/ToastContainer";

// Admin views
import AdminHome from "@/app/components/admin/AdminHome";
import AdminCourses from "@/app/components/admin/AdminCourses";
import QuestionReports from "@/app/components/admin/QuestionReports";
import AdminSettings from "@/app/components/admin/AdminSettings";
import LearnerManager from "@/app/components/admin/LearnerManager";

// Learner views
import LearnerHome from "@/app/components/learner/LearnerHome";
import LearnerCourses from "@/app/components/learner/LearnerCourses";

// Course
import CourseDetail from "@/app/components/course/CourseDetail";

// Quiz
import QuizPlayer from "@/app/components/quiz/QuizPlayer";
import QuizStudyPlayer from "@/app/components/quiz/QuizStudyPlayer";
import type { SavedStudyProgress } from "@/app/lib/study-progress";

// Flashcards
import FlashcardManager from "@/app/flashcard-manager";
import FlashcardPlayer from "@/app/flashcard-player";

// Modals
import EditorModal from "@/app/components/modals/EditorModal";

// Progress
import ProgressDashboard from "@/app/components/progress/ProgressDashboard";

// Error Boundary
import ErrorBoundary from "@/app/components/ui/ErrorBoundary";

// Theme
import type { Theme } from "@/app/types";

const emptyData: AppData = { courses: [], learners: [], quizHistory: [] };

export default function StudyFlowApp() {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  });
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<AppData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState("");
  const [view, setView] = useState<View>("home");
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [studyQuiz, setStudyQuiz] = useState<{ quiz: StudyQuiz; progress: SavedStudyProgress | null } | null>(null);
  const [activeDraft, setActiveDraft] = useState<QuizDraft | null>(null);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [importDocument, setImportDocument] = useState<DocumentItem | null>(null);
  const [showPracticeBuilder, setShowPracticeBuilder] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [editingLearner, setEditingLearner] = useState<Learner | null>(null);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notificationReads, setNotificationReads] = useState<{ userId: string | null; ids: Set<string> }>({ userId: null, ids: new Set() });
  const readNotificationIds = useMemo(() => notificationReads.userId === user?.id ? notificationReads.ids : new Set<string>(), [notificationReads, user?.id]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/bootstrap")
      .then(async (response) => {
        if (response.status === 401) return null;
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Không thể tải dữ liệu StudyFlow.");
        return payload;
      })
      .then((payload) => {
        if (cancelled || !payload) return;
        setUser(payload.user);
        setNotificationReads({ userId: payload.user.id, ids: new Set(payload.readNotificationIds ?? []) });
        setData({ courses: payload.courses, learners: payload.learners, quizHistory: payload.quizHistory, questionReportCount: payload.questionReportCount ?? 0, questionReportNotificationId: payload.questionReportNotificationId ?? null });
      })
      .catch((error) => {
        if (!cancelled) setBootstrapError(error instanceof Error ? error.message : "Không thể kết nối StudyFlow.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem("studyflow-theme", next);
  }

  const showNotice = useCallback((message: string, type: "success" | "warning" | "error" | "info" = "success") => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { id, message, type }]);
  }, []);

  function dismissToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  async function refresh(section?: "courses" | "learners" | "history") {
    const payload = await api<{ user: User; readNotificationIds: string[] } & Partial<AppData>>(`/api/bootstrap${section ? `?section=${section}` : ""}`);
    setUser(payload.user);
    setNotificationReads((current) => ({
      userId: payload.user.id,
      ids: new Set([...(current.userId === payload.user.id ? current.ids : []), ...payload.readNotificationIds]),
    }));
    setData((current) => ({
      courses: payload.courses ?? current.courses,
      learners: payload.learners ?? current.learners,
      quizHistory: payload.quizHistory ?? current.quizHistory,
      questionReportCount: payload.questionReportCount ?? current.questionReportCount,
      questionReportNotificationId: payload.questionReportNotificationId !== undefined ? payload.questionReportNotificationId : current.questionReportNotificationId,
    }));
    return payload;
  }

  async function markNotificationsRead(notificationIds: string[]) {
    if (!user) return false;
    const ownerId = user.id;
    try {
      const payload = await api<{ readNotificationIds: string[] }>("/api/notifications/read", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ notificationIds }),
      });
      setNotificationReads((current) => current.userId === ownerId ? {
        userId: ownerId,
        ids: new Set([...current.ids, ...payload.readNotificationIds]),
      } : current);
      return true;
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "Chưa lưu được trạng thái đã đọc. Vui lòng thử lại.", "error");
      return false;
    }
  }

  async function loadQuiz(quizId: number) {
    const payload = await api<{ quiz: Quiz }>(`/api/quizzes?quizId=${quizId}`);
    return payload.quiz;
  }

  async function openQuiz(quizId: number, mode: "play" | "edit" | "study") {
    setBusy(true);
    try {
      if (mode === "study") {
        const [payload, progressPayload] = await Promise.all([
          api<{ quiz: StudyQuiz }>(`/api/quizzes?quizId=${quizId}&mode=study`),
          api<{ progress: SavedStudyProgress | null }>(`/api/study-progress?quizId=${quizId}`),
        ]);
        setActiveQuiz(null);
        setActiveDraft(null);
        setStudyQuiz({ quiz: payload.quiz, progress: progressPayload.progress });
        return;
      }
      const [quiz, draftPayload] = await Promise.all([
        loadQuiz(quizId),
        mode === "play" && user?.role === "learner"
          ? api<{ draft: QuizDraft | null }>(`/api/quiz-drafts?quizId=${quizId}`)
          : Promise.resolve({ draft: null }),
      ]);
      setStudyQuiz(null);
      if (mode === "edit") setEditingQuiz(quiz);
      else {
        setActiveDraft(draftPayload.draft);
        setActiveQuiz(quiz);
      }
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "Không thể tải quiz.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
    setNotificationReads({ userId: null, ids: new Set() });
    setData(emptyData);
    setView("home");
    setSelectedCourseId(null);
    setActiveQuiz(null);
    setStudyQuiz(null);
    setActiveDraft(null);
    setEditingQuiz(null);
    setImportDocument(null);
    setShowPracticeBuilder(false);
  }

  function navigate(nextView: View) {
    setView(nextView);
    setActiveQuiz(null);
    setStudyQuiz(null);
    setActiveDraft(null);
    setEditingQuiz(null);
    setImportDocument(null);
  }

  async function mutate(url: string, method: string, body: unknown, success: string, refreshSection?: "courses" | "learners" | "history") {
    setBusy(true);
    try {
      await api(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (refreshSection) await refresh(refreshSection);
      setModal(null);
      setEditingCourse(null);
      setEditingLearner(null);
      showNotice(success);
      return true;
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "Không thể hoàn tất thao tác.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (modal === "new-course" || modal === "edit-course") {
      await mutate("/api/admin/content", modal === "new-course" ? "POST" : "PATCH", {
        entity: "course",
        id: editingCourse?.id,
        code: String(form.get("code")),
        title: String(form.get("title")),
        description: String(form.get("description")),
        color: String(form.get("color")),
        status: String(form.get("status")),
      }, modal === "new-course" ? "Đã tạo khóa học." : "Đã cập nhật khóa học.", "courses");
    }
    if (modal === "new-quiz") {
      setBusy(true);
      try {
        const payload = await api<{ ok: boolean; quizId: number }>("/api/admin/content", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            entity: "quiz",
            courseId: Number(form.get("courseId")),
            title: String(form.get("title")),
            durationMinutes: Number(form.get("durationMinutes")) || 0,
          }),
        });
        await refresh("courses");
        setModal(null);
        showNotice("Đã tạo quiz mới. Đang mở trình soạn thảo...");
        if (payload.quizId) {
          await openQuiz(payload.quizId, "edit");
        }
      } catch (error) {
        showNotice(error instanceof Error ? error.message : "Không thể tạo quiz.");
      } finally {
        setBusy(false);
      }
    }
    if (modal === "new-learner" || modal === "edit-learner") {
      const body = modal === "new-learner"
        ? { username: String(form.get("username")), displayName: String(form.get("displayName")) }
        : {
          userId: editingLearner?.id,
          username: String(form.get("username")),
          displayName: String(form.get("displayName")),
          resetPassword: form.get("resetPassword") === "on",
          isActive: form.get("isActive") === "on",
        };
      await mutate("/api/admin/users", modal === "new-learner" ? "POST" : "PATCH", body,
        modal === "new-learner" ? "Đã tạo tài khoản học viên." : "Đã cập nhật học viên.", "learners");
    }
    if (modal === "learner-access" && editingLearner) {
      const access = data.courses.filter((course) => form.get(`access-${course.id}`) === "on").map((course) => ({
        courseId: course.id,
        expiresAt: String(form.get(`expiry-${course.id}`) ?? "") || null,
      }));
      await mutate("/api/admin/course-access", "PUT", { userId: editingLearner.id, access }, "Đã cập nhật khóa học và thời hạn cho learner.", "learners");
    }
    if (modal === "upload") {
      setBusy(true);
      try {
        const file = form.get("file");
        if (!(file instanceof File) || !file.name) throw new Error("Vui lòng chọn tệp PDF.");
        await api("/api/upload", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            courseId: Number(form.get("courseId")),
            name: file.name,
            contentType: file.type,
            base64: await fileToBase64(file),
            isVisibleToLearners: form.get("isVisibleToLearners") === "on",
          }),
        });
        await refresh("courses");
        setModal(null);
        showNotice("Đã tải tài liệu lên khóa học.");
      } catch (error) {
        showNotice(error instanceof Error ? error.message : "Không thể tải tài liệu.");
      } finally {
        setBusy(false);
      }
    }
  }

  function openCourse(course: Course) {
    setSelectedCourseId(course.id);
    setView("course");
    setActiveQuiz(null);
    setStudyQuiz(null);
    setActiveDraft(null);
    setEditingQuiz(null);
    setImportDocument(null);
    setShowPracticeBuilder(false);
  }

  const isAdmin = user?.role === "admin";
  const selectedCourse = data.courses.find((course) => course.id === selectedCourseId) ?? null;

  // Notification & Badge calculations
  const newQuizzes = useMemo(() => {
    return data.courses.flatMap((c) =>
      c.quizzes.map((q) => ({ ...q, courseTitle: c.title }))
    ).filter((q) => q.status === "published" && q.userAttemptCount === 0 && q.kind !== "practice");
  }, [data.courses]);

  const warningCount = useMemo(() => {
    return data.courses.flatMap((c) => c.quizzes).reduce((sum, q) => sum + (q.importWarningCount || 0), 0);
  }, [data.courses]);

  const sidebarBadges = useMemo(() => {
    if (isAdmin) {
      return {
        courses: warningCount > 0 ? `${warningCount} cần duyệt` : data.questionReportCount ? `${data.questionReportCount} báo cáo` : "",
      };
    }
    return {
      courses: newQuizzes.length > 0 ? `${newQuizzes.length} mới` : "",
    };
  }, [isAdmin, warningCount, newQuizzes.length, data.questionReportCount]);

  const notifications = useMemo<TopbarNotification[]>(() => {
    const list: TopbarNotification[] = [];
    if (!user) return list;

    if (isAdmin) {
      if (data.questionReportCount && data.questionReportNotificationId) {
        list.push({ id: data.questionReportNotificationId, title: "Learner báo câu hỏi có vấn đề",
          message: `${data.questionReportCount} báo cáo đang chờ giáo viên đối chiếu.`, type: "warning",
          unread: !readNotificationIds.has(data.questionReportNotificationId), onClick: () => navigate("reports") });
      }
      if (warningCount > 0) {
        list.push({
          id: "admin-warnings",
          title: "Câu hỏi cần duyệt",
          message: `Hệ thống có ${warningCount} câu hỏi cần duyệt lại trong các khóa học.`,
          type: "warning",
          unread: !readNotificationIds.has("admin-warnings"),
          onClick: () => navigate("courses"),
        });
      }
      data.quizHistory.slice(0, 4).forEach((h) => {
        list.push({
          id: `admin-hist-${h.id}`,
          title: "Lượt làm quiz mới",
          message: `${h.learnerName || h.learnerUsername || "Học viên"} vừa hoàn thành "${h.title}" (${h.score}/${h.total} điểm).`,
          type: "info",
          time: new Date(h.submittedAt).toLocaleDateString("vi-VN"),
          unread: !readNotificationIds.has(`admin-hist-${h.id}`),
          onClick: () => navigate("progress"),
        });
      });
    } else {
      newQuizzes.slice(0, 5).forEach((q) => {
        list.push({
          id: `quiz-${q.id}`,
          title: "Quiz mới khả dụng",
          message: `${q.courseTitle}: "${q.title}" (${q.questionCount} câu)`,
          type: "quiz",
          unread: !readNotificationIds.has(`quiz-${q.id}`),
          onClick: () => {
            setSelectedCourseId(q.courseId);
            setView("course");
            void openQuiz(q.id, "play");
          },
        });
      });
      data.quizHistory.slice(0, 3).forEach((h) => {
        list.push({
          id: `hist-${h.id}`,
          title: "Kết quả làm bài gần nhất",
          message: `Bạn đã đạt ${h.score}/${h.total} điểm ở quiz "${h.title}".`,
          type: "result",
          time: new Date(h.submittedAt).toLocaleDateString("vi-VN"),
          unread: !readNotificationIds.has(`hist-${h.id}`),
          onClick: () => navigate("progress"),
        });
      });
    }

    return list;
  }, [user, isAdmin, warningCount, data.quizHistory, data.questionReportCount, data.questionReportNotificationId, newQuizzes, readNotificationIds]);

  // Keep authentication screens below every hook so transitions preserve hook order.
  if (loading) return <LoadingScreen theme={theme} onTheme={toggleTheme} />;
  if (!user) return (
    <LoginScreen
      theme={theme}
      initialError={bootstrapError}
      onTheme={toggleTheme}
      onLogin={async (nextUser) => {
        if (!nextUser.mustChangePassword) await refresh();
        setUser(nextUser);
        setBootstrapError("");
      }}
    />
  );
  if (user.mustChangePassword) return (
    <ChangePasswordScreen
      user={user}
      theme={theme}
      onTheme={toggleTheme}
      onChanged={async () => {
        await refresh();
        showNotice("Mật khẩu đã được đổi. Chào mừng bạn đến StudyFlow!");
      }}
    />
  );

  // ── Main app shell ────────────────────────────────────────────────────────────
  return (
    <NavigationShell>
      <Sidebar user={user} view={view} badges={sidebarBadges} onNav={navigate} onLogout={logout} />
      <main className="main">
        <Topbar
          key={user.id}
          role={user.role}
          theme={theme}
          onTheme={toggleTheme}
          notifications={notifications}
          onReadNotifications={markNotificationsRead}
        />
        <div className="page-wrap">
          <ErrorBoundary>
            {/* Home */}
          {view === "home" && (isAdmin
            ? <AdminHome data={data} onCourses={() => navigate("courses")} onLearners={() => navigate("learners")} onCreate={() => setModal("new-course")} />
            : <LearnerHome user={user} data={data} onCourse={openCourse} />)}

          {/* Courses */}
          {view === "courses" && (isAdmin
            ? <AdminCourses
                data={data}
                onOpenReports={() => navigate("reports")}
                onCreate={() => setModal("new-course")}
                onOpen={openCourse}
                onEdit={(course) => { setEditingCourse(course); setModal("edit-course"); }}
                onDelete={async (course) => {
                  if (confirm(`Xóa khóa học "${course.title}" và toàn bộ tài liệu, quiz?`))
                    await mutate("/api/admin/content", "DELETE", { entity: "course", id: course.id }, "Đã xóa khóa học.", "courses");
                }}
              />
            : <LearnerCourses courses={data.courses} onOpen={openCourse} />)}

          {view === "reports" && isAdmin && <>
            <button className="back-button" onClick={() => navigate("courses")}>← Trở về khóa học</button>
            <QuestionReports onResolved={async () => { await refresh("courses"); }} onOpenQuiz={(quizId, courseId) => {
              setSelectedCourseId(courseId); setEditingQuiz(null); setView("course"); void openQuiz(quizId, "edit");
            }} />
          </>}

          {/* Learners (Admin only) */}
          {view === "learners" && isAdmin && (
            <LearnerManager
              learners={data.learners}
              onCreate={() => setModal("new-learner")}
              onAccess={(learner) => { setEditingLearner(learner); setModal("learner-access"); }}
              onEdit={(learner) => { setEditingLearner(learner); setModal("edit-learner"); }}
              onDelete={async (learner) => {
                if (confirm(`Xóa tài khoản @${learner.username}?`))
                  await mutate("/api/admin/users", "DELETE", { userId: learner.id }, "Đã xóa tài khoản học viên.", "learners");
              }}
            />
          )}

          {/* Progress */}
          {view === "progress" && (
            <ProgressDashboard
              role={user.role}
              courses={data.courses}
              onOpenQuiz={(quizId, courseId) => {
                setSelectedCourseId(courseId);
                setView("course");
                void openQuiz(quizId, "play");
              }}
              onRetryWrong={async (courseId) => {
                setBusy(true);
                try {
                  const payload = await api<{ quizId: number; questionCount: number }>("/api/learner/wrong-questions", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ courseId, questionCount: 40 }),
                  });
                  await refresh("courses");
                  setSelectedCourseId(courseId);
                  setView("course");
                  await openQuiz(payload.quizId, "play");
                  showNotice(`Đã tạo quiz ôn lại ${payload.questionCount} câu sai.`);
                } catch (error) {
                  showNotice(error instanceof Error ? error.message : "Không thể tạo quiz ôn câu sai.");
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}

          {/* Settings (Admin only) */}
          {view === "settings" && isAdmin && (
            <AdminSettings user={user} onNotice={showNotice} />
          )}

          {/* Course detail / Quiz editor / Quiz player */}
          {view === "course" && selectedCourse && (
            editingQuiz
              ? <QuizEditor
                  quiz={editingQuiz}
                  chapters={selectedCourse.chapters}
                  onBack={() => setEditingQuiz(null)}
                  onRefresh={async () => {
                    const [quiz] = await Promise.all([loadQuiz(editingQuiz.id), refresh("courses")]);
                    setEditingQuiz(quiz);
                  }}
                  onOpenCopy={(quizId) => { void openQuiz(quizId, "edit"); }}
                  onNotice={showNotice}
                />
              : studyQuiz
                ? <QuizStudyPlayer key={`${user.id}-${studyQuiz.quiz.id}`} learnerId={user.id} quiz={studyQuiz.quiz} initialProgress={studyQuiz.progress} onBack={() => setStudyQuiz(null)} />
              : activeQuiz
                ? <QuizPlayer
                    quiz={activeQuiz}
                    initialDraft={activeDraft}
                    onBack={() => { setActiveQuiz(null); setActiveDraft(null); }}
                    onComplete={async () => {
                      setActiveDraft(null);
                      await Promise.all([refresh("history"), refresh("courses")]);
                    }}
                  />
                : <CourseDetail
                    course={selectedCourse}
                    admin={isAdmin}
                    onBack={() => setView("courses")}
                    onQuiz={(quiz) => { void openQuiz(quiz.id, "play"); }}
                    onStudyQuiz={(quiz) => { void openQuiz(quiz.id, "study"); }}
                    onEditQuiz={(quizId) => { void openQuiz(quizId, "edit"); }}
                    onGenerate={setImportDocument}
                    onCreatePractice={() => setShowPracticeBuilder(true)}
                    onUpload={() => setModal("upload")}
                    onCreateQuiz={() => setModal("new-quiz")}
                    onToggleDocument={async (document) => {
                      await mutate("/api/upload", "PATCH", { id: document.id, isVisibleToLearners: !document.isVisibleToLearners },
                        document.isVisibleToLearners ? "Đã ẩn tài liệu khỏi learner." : "Đã cho phép learner xem tài liệu.", "courses");
                    }}
                    onDeleteDocument={async (id) => {
                      if (confirm("Xóa tài liệu này?"))
                        await mutate("/api/upload", "DELETE", { id }, "Đã xóa tài liệu.", "courses");
                    }}
                    onDeleteQuiz={async (quiz) => {
                      if (confirm(`Xóa quiz "${quiz.title}"?`))
                        await mutate("/api/admin/content", "DELETE", { entity: "quiz", id: quiz.id }, "Đã xóa quiz.", "courses");
                    }}
                    onDeletePracticeQuiz={async (quiz) => {
                      if (confirm(`Xóa quiz cá nhân "${quiz.title}"?\n\nQuiz sẽ biến mất khỏi danh sách, nhưng lịch sử kết quả của bạn vẫn được giữ.`))
                        await mutate("/api/learner/practice-quizzes", "DELETE", { quizId: quiz.id }, "Đã xóa quiz cá nhân.", "courses");
                    }}
                    onOpenFlashcardManager={() => setView("flashcardManager")}
                    onOpenFlashcardPlayer={() => setView("flashcardPlayer")}
                  />
          )}

          {view === "flashcardManager" && selectedCourse && isAdmin && (
            <FlashcardManager courseId={selectedCourse.id} onBack={() => setView("course")} onNotice={showNotice} />
          )}

          {view === "flashcardPlayer" && selectedCourse && !isAdmin && (
            <FlashcardPlayer courseId={selectedCourse.id} onBack={() => setView("course")} onNotice={showNotice} />
          )}
          </ErrorBoundary>
        </div>
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      {busy && <div className="toast" role="status" aria-live="polite">Đang xử lý...</div>}

      {modal && (
        <EditorModal
          type={modal}
          course={selectedCourse ?? editingCourse}
          courses={data.courses}
          learner={editingLearner}
          busy={busy}
          onClose={() => { setModal(null); setEditingCourse(null); setEditingLearner(null); }}
          onSubmit={submitModal}
        />
      )}
      {importDocument && selectedCourse && (
        <QuizImportModal
          courseId={selectedCourse.id}
          courseTitle={selectedCourse.title}
          sourceDocument={importDocument}
          onClose={() => setImportDocument(null)}
          onComplete={async (quizId, message) => {
            const [quiz] = await Promise.all([loadQuiz(quizId), refresh("courses")]);
            setImportDocument(null);
            setEditingQuiz(quiz);
            showNotice(message);
          }}
        />
      )}
      {showPracticeBuilder && selectedCourse && (
        <PracticeQuizModal
          courseId={selectedCourse.id}
          courseTitle={selectedCourse.title}
          chapters={selectedCourse.chapters}
          totalQuestions={selectedCourse.bankQuestionCount}
          onClose={() => setShowPracticeBuilder(false)}
          onComplete={async (quizId, message) => {
            const [quiz] = await Promise.all([loadQuiz(quizId), refresh("courses")]);
            setShowPracticeBuilder(false);
            setStudyQuiz(null);
            setActiveDraft(null);
            setActiveQuiz(quiz);
            showNotice(message);
          }}
        />
      )}
    </NavigationShell>
  );
}
