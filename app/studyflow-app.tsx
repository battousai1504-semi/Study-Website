"use client";

import { FormEvent, useCallback, useState, useEffect, useMemo, useRef } from "react";
import QuizEditor from "./quiz-editor";
import QuizImportModal from "./quiz-import-modal";
import PracticeQuizModal from "./practice-quiz-modal";

// Types
import type { AppData, Course, DocumentItem, Learner, Modal, Quiz, QuizDraft, StudyQuiz, User, View } from "@/app/types";

// Shared utils
import { api, fileToBase64 } from "@/app/lib/api-client";

// Auth screens
import SessionRecovery from "@/app/components/auth/SessionRecovery";
import AccessEditor from "@/app/components/admin/AccessEditor";
import AdminActionDialog from "@/app/components/admin/AdminActionDialog";
import CredentialsDialog from "@/app/components/admin/CredentialsDialog";
import SearchModal from "@/app/components/modals/SearchModal";
import { RequestSequence } from "@/app/lib/request-sequence";
import { getLastRouteHash, parseRoute, rememberRouteHash, writeRoute } from "@/app/lib/navigation";
import LoadingScreen from "@/app/components/auth/LoadingScreen";
import LoginScreen from "@/app/components/auth/LoginScreen";
import ChangePasswordScreen from "@/app/components/auth/ChangePasswordScreen";

// Layout
import NavigationShell from "@/app/components/layout/NavigationShell";
import Sidebar from "@/app/components/layout/Sidebar";
import { confirmDiscardUnsaved, hasUnsavedChanges } from "@/app/lib/unsaved-guard";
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
  const [modalError, setModalError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [credentials, setCredentials] = useState<{ username: string; temporaryPassword: string } | null>(null);
  const [action, setAction] = useState<{ title: string; copy: string; label: string; confirm: () => Promise<void> } | null>(null);
  const [quizRequests] = useState(() => new RequestSequence());
  const sessionEpoch = useRef(0);
  const routedUser = useRef<string | null>(null);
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

  useEffect(() => {
    const expired = () => { if (user) setSessionExpired(true); };
    const search = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && user && !document.querySelector("main[inert]") && !document.querySelector("dialog[open]")) { e.preventDefault(); setSearchOpen(true); } };
    window.addEventListener("studyflow:session-expired", expired); window.addEventListener("keydown", search);
    return () => { window.removeEventListener("studyflow:session-expired", expired); window.removeEventListener("keydown", search); };
  }, [user]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("studyflow-theme", next); } catch { /* Theme remains usable without storage. */ }
  }

  const showNotice = useCallback((message: string, type: "success" | "warning" | "error" | "info" = "success") => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.filter((t) => t.message !== message), { id, message, type }].slice(-2));
  }, []);

  const dismissToast = useCallback((id: string) => { setToasts((prev) => prev.filter((t) => t.id !== id)); }, []);

  async function refresh(section?: "courses" | "learners" | "history") {
    const epoch = sessionEpoch.current;
    const payload = await api<{ user: User; readNotificationIds: string[] } & Partial<AppData>>(`/api/bootstrap${section ? `?section=${section}` : ""}`);
    if (epoch !== sessionEpoch.current) return null;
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
      return error instanceof Error ? error.message : "Chưa lưu được trạng thái đã đọc. Vui lòng thử lại.";
    }
  }

  const loadQuiz = useCallback(async (quizId: number) => {
    const payload = await api<{ quiz: Quiz }>(`/api/quizzes?quizId=${quizId}`);
    return payload.quiz;
  }, []);

  const openQuiz = useCallback(async (quizId: number, mode: "play" | "edit" | "study", track = true) => {
    if (track && !confirmDiscardUnsaved()) return;
    const requestId = quizRequests.next();
    setBusy(true);
    try {
      if (mode === "study") {
        const [payload, progressPayload] = await Promise.all([
          api<{ quiz: StudyQuiz }>(`/api/quizzes?quizId=${quizId}&mode=study`),
          api<{ progress: SavedStudyProgress | null }>(`/api/study-progress?quizId=${quizId}`),
        ]);
        if (!quizRequests.isCurrent(requestId)) return;
        setActiveQuiz(null);
        setActiveDraft(null);
        setSelectedCourseId(payload.quiz.courseId); setView("course");
        if (track) writeRoute({ view: "course", courseId: payload.quiz.courseId, quizId, mode });
        setStudyQuiz({ quiz: payload.quiz, progress: progressPayload.progress });
        return;
      }
      const [quiz, draftPayload] = await Promise.all([
        loadQuiz(quizId),
        mode === "play" && user?.role === "learner"
          ? api<{ draft: QuizDraft | null }>(`/api/quiz-drafts?quizId=${quizId}`)
          : Promise.resolve({ draft: null }),
      ]);
      if (!quizRequests.isCurrent(requestId)) return;
      setSelectedCourseId(quiz.courseId); setView("course");
      if (track) writeRoute({ view: "course", courseId: quiz.courseId, quizId, mode });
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
  }, [loadQuiz, showNotice, user, quizRequests]);

  function clearSession() {
    sessionEpoch.current++; quizRequests.cancel(); setToasts([]); setSearchOpen(false); setBusy(false);
    setUser(null); setSessionExpired(false); setCredentials(null); setAction(null); setModal(null); setModalError(""); setEditingCourse(null); setEditingLearner(null);
    setNotificationReads({ userId: null, ids: new Set() }); setData(emptyData); setView("home"); setSelectedCourseId(null);
    setActiveQuiz(null); setStudyQuiz(null); setActiveDraft(null); setEditingQuiz(null); setImportDocument(null); setShowPracticeBuilder(false);
    routedUser.current = null; writeRoute({ view: "home" }, true);
  }
  async function logout() { await api("/api/auth/logout", { method: "POST" }); clearSession(); }

  const navigate = useCallback((nextView: View, track = true) => {
    if (track && !confirmDiscardUnsaved()) return;
    quizRequests.cancel();
    if (track) writeRoute({ view: nextView });
    setView(nextView);
    setActiveQuiz(null);
    setStudyQuiz(null);
    setActiveDraft(null);
    setEditingQuiz(null);
    setImportDocument(null);
  }, [quizRequests]);

  async function mutate(url: string, method: string, body: unknown, success: string, refreshSection?: "courses" | "learners" | "history") {
    setBusy(true); setModalError("");
    try {
      await api(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      setModal(null);
      setEditingCourse(null);
      setEditingLearner(null);
      showNotice(success);
      if (refreshSection) { try { await refresh(refreshSection); } catch { showNotice("Thao tác đã lưu, nhưng chưa tải lại được danh sách. Bấm Tải lại dữ liệu; không cần gửi lại.", "warning"); } }
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không thể hoàn tất thao tác.";
      if (modal) setModalError(message); else showNotice(message, "error");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setModalError("");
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
      setBusy(true);
      try {
        const result = await api<{ username: string; temporaryPassword?: string }>("/api/admin/users", {
          method: modal === "new-learner" ? "POST" : "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...(editingLearner ? { userId: editingLearner.id } : {}), username: String(form.get("username")), displayName: String(form.get("displayName")) }),
        });
        setModal(null); setEditingLearner(null);
        if (result.temporaryPassword) setCredentials({ username: result.username, temporaryPassword: result.temporaryPassword });
        showNotice("Đã lưu tài khoản học viên.");
        try { await refresh("learners"); } catch { showNotice("Tài khoản đã lưu; chưa tải lại được danh sách. Hãy bấm Tải lại dữ liệu.", "warning"); }
      } catch (e) { setModalError(e instanceof Error ? e.message : "Chưa lưu được học viên."); }
      finally { setBusy(false); }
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
    if (!confirmDiscardUnsaved()) return;
    quizRequests.cancel();
    if (course.isArchived) { showNotice("Khôi phục khóa học trước khi mở học liệu.", "info"); return; }
    writeRoute({ view: "course", courseId: course.id });
    setSelectedCourseId(course.id);
    setView("course");
    setActiveQuiz(null);
    setStudyQuiz(null);
    setActiveDraft(null);
    setEditingQuiz(null);
    setImportDocument(null);
    setShowPracticeBuilder(false);
  }

  useEffect(() => {
    if (!user || user.mustChangePassword || loading) return;
    let cancelled = false;
    const apply = async () => {
      const route = parseRoute(window.location.hash);
      if (user.role !== "admin" && ["learners", "settings", "reports"].includes(route.view)) { navigate("home", false); writeRoute({ view: "home" }, true); return; }
      if (route.courseId) {
        const course = data.courses.find((c) => c.id === route.courseId && !c.isArchived);
        if (!course) { navigate("courses", false); writeRoute({ view: "courses" }, true); showNotice("Khóa học không khả dụng hoặc bạn chưa có quyền truy cập.", "warning"); return; }
        navigate("course", false); setSelectedCourseId(course.id);
        if (route.quizId && route.mode) {
          if (!course.quizzes.some((q) => q.id === route.quizId) || (user.role !== "admin" && route.mode === "edit")) { writeRoute({ view: "course", courseId: course.id }, true); showNotice("Quiz không khả dụng trong khóa học này.", "warning"); return; }
          if (!cancelled) await openQuiz(route.quizId, route.mode, false);
        }
      } else navigate(route.view, false);
    };
    if (routedUser.current !== user.id) { routedUser.current = user.id; rememberRouteHash(); void apply(); }
    const pop = () => {
      // Back/Forward already changed the URL: restore it if the Admin keeps unsaved edits.
      if (hasUnsavedChanges() && !confirmDiscardUnsaved()) { window.history.pushState({}, "", getLastRouteHash() || window.location.hash); return; }
      rememberRouteHash(); void apply();
    };
    window.addEventListener("popstate", pop);
    return () => { cancelled = true; window.removeEventListener("popstate", pop); };
  }, [user, loading, data.courses, navigate, openQuiz, showNotice]);

  async function savedRefresh(section: "courses" | "learners") {
    try { await refresh(section); } catch { showNotice("Thay đổi đã lưu. Chưa tải lại được danh sách; hãy bấm Tải lại dữ liệu.", "warning"); }
  }
  function learnerAction(learner: Learner, reset = false) {
    setAction({ title: reset ? `Đặt lại mật khẩu @${learner.username}?` : `${learner.isActive ? "Khóa" : "Mở"} tài khoản @${learner.username}?`,
      copy: reset ? "Các phiên đăng nhập hiện tại sẽ kết thúc. Mật khẩu ngẫu nhiên mới hiển thị sau khi xác nhận; học viên phải đổi lại. Lịch sử và quyền học được giữ nguyên." : learner.isActive ? "Học viên không thể đăng nhập hoặc tiếp tục dùng phiên hiện tại. Điểm, tiến độ và quyền học được giữ để mở lại sau." : "Học viên sẽ có thể đăng nhập lại. Quyền học và thời hạn cũ vẫn áp dụng.",
      label: reset ? "Tạo mật khẩu tạm mới" : learner.isActive ? "Khóa tài khoản" : "Mở tài khoản", confirm: async () => {
        const result = await api<{ username: string; temporaryPassword?: string }>("/api/admin/users", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: learner.id, action: reset ? "reset-password" : "set-active", isActive: !learner.isActive }) });
        if (result.temporaryPassword) setCredentials({ username: result.username, temporaryPassword: result.temporaryPassword });
        await savedRefresh("learners"); showNotice(reset ? "Đã đặt lại mật khẩu." : "Đã cập nhật trạng thái tài khoản.");
      } });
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
    return data.courses.filter((c) => !c.isArchived).flatMap((c) => c.quizzes).reduce((sum, q) => sum + (q.importWarningCount || 0), 0);
  }, [data.courses]);

  const warningNotificationId = useMemo(() => {
    const signature = data.courses.filter((c) => !c.isArchived).flatMap((c) => c.quizzes).filter((q) => q.importWarningCount).map((q) => `${q.id}:${q.updatedAt}:${q.importWarningCount}`).sort().join("|");
    let hash = 2166136261; for (const char of signature) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return `admin-warnings-${(hash >>> 0).toString(36)}`;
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
          id: warningNotificationId,
          title: "Câu hỏi cần duyệt",
          message: `Hệ thống có ${warningCount} câu hỏi cần duyệt lại trong các khóa học.`,
          type: "warning",
          unread: !readNotificationIds.has(warningNotificationId),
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
  }, [user, isAdmin, warningCount, warningNotificationId, data.quizHistory, data.questionReportCount, data.questionReportNotificationId, newQuizzes, readNotificationIds, navigate, openQuiz]);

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
      <Sidebar user={user} view={view} badges={sidebarBadges} onNav={navigate} onLogout={() => setAction({ title: "Đăng xuất StudyFlow?", copy: "Hãy lưu các biểu mẫu và nội dung đang soạn trước khi đăng xuất. Bài học đã đồng bộ vẫn được giữ.", label: "Đăng xuất", confirm: logout })} />
      <main className="main">
        <Topbar
          key={user.id}
          role={user.role}
          theme={theme}
          onTheme={toggleTheme}
          notifications={notifications}
          onSearch={() => setSearchOpen(true)}
          onReadNotifications={markNotificationsRead}
        />
        <div className="page-wrap">
          <div className="data-toolbar"><span>Dữ liệu theo phiên hiện tại</span><button className="text-button" disabled={busy} onClick={async () => { setBusy(true); try { const loaded = await refresh(); if (loaded) showNotice("Đã tải lại dữ liệu.", "info"); } catch (e) { showNotice(e instanceof Error ? e.message : "Chưa tải lại được.", "error"); } finally { setBusy(false); } }}>Tải lại dữ liệu</button></div>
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
                onDelete={(course) => setAction({ title: `Lưu trữ khóa ${course.code}?`, copy: `${course.title}: ${course.documents.length} tài liệu, ${course.quizzes.length} quiz, ${data.learners.filter((l) => l.courseAccess.some((a) => a.courseId === course.id)).length} học viên có quyền. Khóa sẽ ẩn với học viên. Tài liệu, câu hỏi, bài làm, điểm và tiến độ được giữ nguyên; bạn có thể khôi phục sau.`, label: "Lưu trữ khóa học", confirm: async () => { await api("/api/admin/content", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ entity: "course", id: course.id }) }); await savedRefresh("courses"); showNotice("Đã lưu trữ khóa học."); } })}
                onRestore={(course) => setAction({ title: `Khôi phục khóa ${course.code}?`, copy: "Khóa học trở về bản nháp. Kiểm tra học liệu và quyền học trước khi mở lại cho học viên.", label: "Khôi phục về bản nháp", confirm: async () => { await api("/api/admin/content", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ entity: "course", id: course.id, action: "restore" }) }); await savedRefresh("courses"); showNotice("Đã khôi phục về bản nháp."); } })}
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
              onToggle={(learner) => learnerAction(learner)}
              onReset={(learner) => learnerAction(learner, true)}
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
                  key={editingQuiz.id}
                  quiz={editingQuiz}
                  chapters={selectedCourse.chapters}
                  onBack={() => { setEditingQuiz(null); writeRoute({ view: "course", courseId: selectedCourse.id }); }}
                  onRefresh={async () => {
                    const [quiz] = await Promise.all([loadQuiz(editingQuiz.id), refresh("courses")]);
                    setEditingQuiz(quiz);
                  }}
                  onOpenCopy={(quizId) => { void openQuiz(quizId, "edit"); }}
                  onNotice={showNotice}
                />
              : studyQuiz
                ? <QuizStudyPlayer key={`${user.id}-${studyQuiz.quiz.id}`} learnerId={user.id} quiz={studyQuiz.quiz} initialProgress={studyQuiz.progress} onBack={() => { setStudyQuiz(null); writeRoute({ view: "course", courseId: selectedCourse.id }); }} />
              : activeQuiz
                ? <QuizPlayer
                    quiz={activeQuiz}
                    initialDraft={activeDraft}
                    onBack={() => { setActiveQuiz(null); setActiveDraft(null); writeRoute({ view: "course", courseId: selectedCourse.id }); }}
                    onComplete={async () => {
                      setActiveDraft(null);
                      await Promise.all([refresh("history"), refresh("courses")]);
                    }}
                  />
                : <CourseDetail
                    course={selectedCourse}
                    admin={isAdmin}
                    onBack={() => navigate("courses")}
                    onQuiz={(quiz) => { void openQuiz(quiz.id, "play"); }}
                    onStudyQuiz={(quiz) => { void openQuiz(quiz.id, "study"); }}
                    onEditQuiz={(quizId) => { void openQuiz(quizId, "edit"); }}
                    onGenerate={setImportDocument}
                    onCreatePractice={() => setShowPracticeBuilder(true)}
                    onUpload={() => setModal("upload")}
                    onCreateQuiz={() => setModal("new-quiz")}
                    onBankChanged={async () => { await refresh("courses"); }}
                    onToggleDocument={async (document) => {
                      await mutate("/api/upload", "PATCH", { id: document.id, isVisibleToLearners: !document.isVisibleToLearners },
                        document.isVisibleToLearners ? "Đã ẩn tài liệu khỏi learner." : "Đã cho phép learner xem tài liệu.", "courses");
                    }}
                    onDeleteDocument={async (id) => {
                      let impact: { name: string; quizCount: number; attemptedQuizCount: number; bankCount: number };
                      try { impact = await api(`/api/upload?id=${encodeURIComponent(id)}`); }
                      catch (error) { showNotice(error instanceof Error ? error.message : "Chưa kiểm tra được tác động của tài liệu. Hãy thử lại.", "error"); return; }
                      const used = impact.quizCount + impact.bankCount > 0;
                      setAction({
                        title: `Xóa tài liệu “${impact.name}”?`,
                        copy: (used
                          ? `Tài liệu này là nguồn của ${impact.quizCount} quiz${impact.attemptedQuizCount ? ` (${impact.attemptedQuizCount} quiz đã có bài làm)` : ""} và ${impact.bankCount} câu trong ngân hàng. Câu hỏi, quiz và kết quả vẫn được giữ, nhưng liên kết “Đối chiếu PDF” sẽ mất và không khôi phục được. `
                          : "Chưa có quiz hoặc câu ngân hàng nào lấy nguồn từ tài liệu này. ")
                          + "Tệp PDF sẽ bị xóa vĩnh viễn. Nếu chỉ muốn học viên không xem nữa, hãy ẩn tài liệu thay vì xóa.",
                        label: "Xóa tài liệu",
                        confirm: async () => { await mutate("/api/upload", "DELETE", { id }, "Đã xóa tài liệu.", "courses"); },
                      });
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

      {action && <AdminActionDialog title={action.title} label={action.label} onClose={() => setAction(null)} onConfirm={action.confirm}>{action.copy}</AdminActionDialog>}
      {credentials && !action && <CredentialsDialog username={credentials.username} password={credentials.temporaryPassword} onClose={() => setCredentials(null)} />}
      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} role={user.role} courses={data.courses} onSelectCourse={openCourse} onSelectQuiz={(quiz, course) => { setSelectedCourseId(course.id); void openQuiz(quiz.id, isAdmin ? "edit" : "play"); }} />}
      {sessionExpired && <SessionRecovery user={user} onRecovered={() => { setSessionExpired(false); showNotice("Đã đăng nhập lại. Nội dung đang mở được giữ; thử lại thao tác chưa lưu.", "info"); }} onLeave={clearSession} />}
      {modal === "learner-access" && editingLearner && <AccessEditor learner={editingLearner} courses={data.courses} onClose={() => { setModal(null); setEditingLearner(null); }} onSaved={async () => { setModal(null); setEditingLearner(null); showNotice("Đã lưu quyền học."); await savedRefresh("learners"); }} />}
      {modal && modal !== "learner-access" && (
        <EditorModal
          key={`${modal}-${editingCourse?.id ?? editingLearner?.id ?? selectedCourse?.id ?? "new"}`}
          type={modal}
          error={modalError}
          course={modal === "new-course" || modal === "edit-course" ? editingCourse : selectedCourse}
          courses={data.courses}
          learner={editingLearner}
          busy={busy}
          onClose={() => { setModal(null); setModalError(""); setEditingCourse(null); setEditingLearner(null); }}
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
            writeRoute({ view: "course", courseId: quiz.courseId, quizId: quiz.id, mode: "edit" });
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
          onComplete={async (quizId, message, mode) => {
            if (mode === "study") {
              await refresh("courses");
              setShowPracticeBuilder(false);
              showNotice(message);
              await openQuiz(quizId, "study");
              return;
            }
            const [quiz] = await Promise.all([loadQuiz(quizId), refresh("courses")]);
            setShowPracticeBuilder(false);
            setStudyQuiz(null);
            setActiveDraft(null);
            setActiveQuiz(quiz);
            writeRoute({ view: "course", courseId: quiz.courseId, quizId: quiz.id, mode: "play" });
            showNotice(message);
          }}
        />
      )}
    </NavigationShell>
  );
}
