"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import QuizEditor from "./quiz-editor";
import QuizImportModal from "./quiz-import-modal";
import PracticeQuizModal from "./practice-quiz-modal";

type Role = "admin" | "learner";
type Theme = "dark" | "light";
type View = "home" | "courses" | "learners" | "progress" | "course";
type Modal = "new-course" | "edit-course" | "upload" | "new-quiz" | "new-learner" | "edit-learner" | "learner-access" | null;

type User = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  mustChangePassword: boolean;
};
type Learner = {
  id: string;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
  isActive: boolean;
  createdAt: string;
  courseAccess: { courseId: number; enrolledAt: string; expiresAt: string | null }[];
};
type Question = {
  id: number;
  prompt: string;
  explanation: string;
  options: string[];
  answer?: number;
  sourcePage?: number | null;
  sourceNumber?: number | null;
  confidence?: number;
  reviewStatus?: "ready" | "needs_review";
  warnings?: string[];
  chapterId?: number | null;
  chapterTitle?: string | null;
  bankQuestionId?: number | null;
};
type Quiz = {
  id: number;
  courseId: number;
  title: string;
  status: "draft" | "published";
  sourceDocumentId?: string | null;
  kind: "full" | "manual" | "practice";
  creatorUsername?: string | null;
  creatorRole?: Role | null;
  durationMinutes: number;
  attemptCount: number;
  questionCount: number;
  importStatus?: "processing" | "review" | "failed" | null;
  importProgress?: number | null;
  importWarningCount?: number | null;
  questions: Question[];
};
type DocumentItem = { id: string; courseId: number; name: string; size: number; createdAt: string; isVisibleToLearners: boolean };
type Chapter = { id: number; courseId: number; title: string; position: number; questionCount: number };
type Course = {
  id: number;
  code: string;
  title: string;
  description: string;
  color: string;
  status: "draft" | "published";
  accessExpiresAt: string | null;
  documents: DocumentItem[];
  chapters: Chapter[];
  bankQuestionCount: number;
  quizzes: Quiz[];
};
type QuizHistory = { id: string; score: number; total: number; submittedAt: string; title: string; courseId: number };
type AppData = { courses: Course[]; learners: Learner[]; quizHistory: QuizHistory[] };
type QuizDraft = {
  answers: Record<number, number>;
  flaggedQuestionIds: number[];
  currentIndex: number;
  secondsLeft: number | null;
  updatedAt: string;
};
type ProgressSummary = { attemptCount: number; correctAnswers: number; totalAnswers: number; accuracy: number };
type LearnerProgress = {
  role: "learner";
  summary: ProgressSummary & { lastStudyAt: string | null; wrongQuestionCount: number };
  history: { id: string; score: number; total: number; submittedAt: string; quizId: number; title: string; kind: string; courseId: number; courseTitle: string; color: string }[];
  chapterStats: { courseId: number; courseTitle: string; color: string; chapterId: number; chapterTitle: string; answered: number; correct: number; accuracy: number }[];
  wrongQuestions: { questionId: number; prompt: string; courseId: number; courseTitle: string; color: string; chapterTitle: string; wrongCount: number; lastAnsweredAt: string }[];
  drafts: { quizId: number; quizTitle: string; courseId: number; courseTitle: string; answeredCount: number; updatedAt: string }[];
};
type AdminProgress = {
  role: "admin";
  summary: ProgressSummary & { learnerCount: number };
  learnerStats: { id: string; username: string; displayName: string; attemptCount: number; correctAnswers: number; totalAnswers: number; accuracy: number; lastStudyAt: string | null }[];
  chapterStats: { courseId: number; courseTitle: string; color: string; chapterId: number; chapterTitle: string; answered: number; correct: number; accuracy: number }[];
};
type ProgressData = LearnerProgress | AdminProgress;

const emptyData: AppData = { courses: [], learners: [], quizHistory: [] };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

export default function StudyFlowApp() {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  });
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<AppData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>("home");
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [activeDraft, setActiveDraft] = useState<QuizDraft | null>(null);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [importDocument, setImportDocument] = useState<DocumentItem | null>(null);
  const [showPracticeBuilder, setShowPracticeBuilder] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [editingLearner, setEditingLearner] = useState<Learner | null>(null);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/bootstrap")
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (cancelled || !payload) return;
        setUser(payload.user);
        setData({ courses: payload.courses, learners: payload.learners, quizHistory: payload.quizHistory });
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

  async function refresh(section?: "courses" | "learners" | "history") {
    const payload = await api<{ user: User } & Partial<AppData>>(`/api/bootstrap${section ? `?section=${section}` : ""}`);
    setUser(payload.user);
    setData((current) => ({
      courses: payload.courses ?? current.courses,
      learners: payload.learners ?? current.learners,
      quizHistory: payload.quizHistory ?? current.quizHistory,
    }));
    return payload;
  }

  async function loadQuiz(quizId: number) {
    const payload = await api<{ quiz: Quiz }>(`/api/quizzes?quizId=${quizId}`);
    return payload.quiz;
  }

  async function openQuiz(quizId: number, mode: "play" | "edit") {
    setBusy(true);
    try {
      const [quiz, draftPayload] = await Promise.all([
        loadQuiz(quizId),
        mode === "play" && user?.role === "learner"
          ? api<{ draft: QuizDraft | null }>(`/api/quiz-drafts?quizId=${quizId}`)
          : Promise.resolve({ draft: null }),
      ]);
      if (mode === "edit") setEditingQuiz(quiz);
      else {
        setActiveDraft(draftPayload.draft);
        setActiveQuiz(quiz);
      }
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "Không thể tải quiz.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
    setData(emptyData);
    setView("home");
    setSelectedCourseId(null);
    setActiveQuiz(null);
    setActiveDraft(null);
    setEditingQuiz(null);
    setImportDocument(null);
    setShowPracticeBuilder(false);
  }

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3200);
  }

  if (loading) return <LoadingScreen theme={theme} onTheme={toggleTheme} />;
  if (!user) return <LoginScreen theme={theme} onTheme={toggleTheme} onLogin={async (nextUser) => {
    setUser(nextUser);
    if (!nextUser.mustChangePassword) await refresh();
  }} />;
  if (user.mustChangePassword) return <ChangePasswordScreen user={user} theme={theme} onTheme={toggleTheme} onChanged={async () => {
    await refresh();
    showNotice("Mật khẩu đã được đổi. Chào mừng bạn đến StudyFlow!");
  }} />;

  const selectedCourse = data.courses.find((course) => course.id === selectedCourseId) ?? null;
  function openCourse(course: Course) {
    setSelectedCourseId(course.id);
    setView("course");
    setActiveQuiz(null);
    setActiveDraft(null);
    setEditingQuiz(null);
    setImportDocument(null);
    setShowPracticeBuilder(false);
  }

  async function mutate(url: string, method: string, body: unknown, success: string, refreshSection?: "courses" | "learners" | "history") {
    setBusy(true);
    try {
      await api(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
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
      const body = {
        entity: "course",
        id: editingCourse?.id,
        code: String(form.get("code")),
        title: String(form.get("title")),
        description: String(form.get("description")),
        color: String(form.get("color")),
        status: String(form.get("status")),
      };
      await mutate("/api/admin/content", modal === "new-course" ? "POST" : "PATCH", body, modal === "new-course" ? "Đã tạo khóa học." : "Đã cập nhật khóa học.", "courses");
    }
    if (modal === "new-quiz") {
      await mutate("/api/admin/content", "POST", {
        entity: "quiz",
        courseId: Number(form.get("courseId")),
        title: String(form.get("title")),
        prompt: String(form.get("prompt")),
        options: ["A", "B", "C", "D"].map((label) => String(form.get(`option${label}`))),
        answer: Number(form.get("answer")),
        explanation: String(form.get("explanation")),
      }, "Đã tạo quiz mới.", "courses");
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
      await mutate("/api/admin/users", modal === "new-learner" ? "POST" : "PATCH", body, modal === "new-learner" ? "Đã tạo tài khoản học viên." : "Đã cập nhật học viên.", "learners");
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

  const isAdmin = user.role === "admin";
  const nav = isAdmin
    ? [["home", "⌂", "Tổng quan"], ["courses", "▤", "Khóa học"], ["learners", "♙", "Học viên"], ["progress", "↗", "Báo cáo"]] as const
    : [["home", "⌂", "Tổng quan"], ["courses", "▤", "Khóa học"], ["progress", "↗", "Tiến độ"]] as const;

  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand" type="button" onClick={() => setView("home")}><span className="brand-mark">S</span><span>study<b>flow</b></span></button>
      <p className="workspace-label">{isAdmin ? "KHÔNG GIAN QUẢN TRỊ" : "KHÔNG GIAN HỌC TẬP"}</p>
      <nav aria-label="Điều hướng chính">
        {nav.map(([id, icon, label]) => <button type="button" key={id} className={`nav-item ${view === id || (id === "courses" && view === "course") ? "active" : ""}`} onClick={() => { setView(id); setActiveQuiz(null); setActiveDraft(null); setEditingQuiz(null); setImportDocument(null); }}><span>{icon}</span>{label}</button>)}
      </nav>
      <div className="sidebar-grow" />
      <div className="sidebar-note"><span>✦</span><p><strong>Tập trung vào điều cần học.</strong><br />Tài liệu và quiz, không có phần thừa.</p></div>
      <button className="profile-button" type="button" onClick={logout}><span className="avatar">{user.displayName.slice(0, 1).toUpperCase()}</span><span><strong>{user.displayName}</strong><small>@{user.username} · Đăng xuất</small></span></button>
    </aside>

    <main className="main">
      <header className="topbar"><div><span className="status-dot" />Hệ thống đang hoạt động</div><ThemeButton theme={theme} onClick={toggleTheme} /><span className="role-pill">{isAdmin ? "ADMIN" : "LEARNER"}</span></header>
      <div className="page-wrap">
        {view === "home" && (isAdmin
          ? <AdminHome data={data} onCourses={() => setView("courses")} onLearners={() => setView("learners")} onCreate={() => setModal("new-course")} />
          : <LearnerHome user={user} data={data} onCourse={openCourse} />)}
        {view === "courses" && (isAdmin
          ? <AdminCourses data={data} onCreate={() => setModal("new-course")} onOpen={openCourse} onEdit={(course) => { setEditingCourse(course); setModal("edit-course"); }} onDelete={async (course) => { if (confirm(`Xóa khóa học “${course.title}” và toàn bộ tài liệu, quiz?`)) await mutate("/api/admin/content", "DELETE", { entity: "course", id: course.id }, "Đã xóa khóa học.", "courses"); }} />
          : <LearnerCourses courses={data.courses} onOpen={openCourse} />)}
        {view === "learners" && isAdmin && <LearnerManager learners={data.learners} onCreate={() => setModal("new-learner")} onAccess={(learner) => { setEditingLearner(learner); setModal("learner-access"); }} onEdit={(learner) => { setEditingLearner(learner); setModal("edit-learner"); }} onDelete={async (learner) => { if (confirm(`Xóa tài khoản @${learner.username}?`)) await mutate("/api/admin/users", "DELETE", { userId: learner.id }, "Đã xóa tài khoản học viên.", "learners"); }} />}
        {view === "progress" && <ProgressDashboard role={user.role} courses={data.courses} onOpenQuiz={(quizId, courseId) => { setSelectedCourseId(courseId); setView("course"); void openQuiz(quizId, "play"); }} onRetryWrong={async (courseId) => {
          setBusy(true);
          try {
            const payload = await api<{ quizId: number; questionCount: number }>("/api/learner/wrong-questions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ courseId, questionCount: 40 }) });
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
        }} />}
        {view === "course" && selectedCourse && (editingQuiz
          ? <QuizEditor quiz={editingQuiz} chapters={selectedCourse.chapters} onBack={() => setEditingQuiz(null)} onRefresh={async () => { const [quiz] = await Promise.all([loadQuiz(editingQuiz.id), refresh("courses")]); setEditingQuiz(quiz); }} onOpenCopy={(quizId) => { void openQuiz(quizId, "edit"); }} onNotice={showNotice} />
          : activeQuiz
            ? <QuizPlayer quiz={activeQuiz} initialDraft={activeDraft} onBack={() => { setActiveQuiz(null); setActiveDraft(null); }} onComplete={async () => { setActiveDraft(null); await refresh("history"); }} />
            : <CourseDetail course={selectedCourse} admin={isAdmin} onBack={() => setView("courses")} onQuiz={(quiz) => { void openQuiz(quiz.id, "play"); }} onEditQuiz={(quizId) => { void openQuiz(quizId, "edit"); }} onGenerate={setImportDocument} onCreatePractice={() => setShowPracticeBuilder(true)} onUpload={() => setModal("upload")} onCreateQuiz={() => setModal("new-quiz")} onToggleDocument={async (document) => { await mutate("/api/upload", "PATCH", { id: document.id, isVisibleToLearners: !document.isVisibleToLearners }, document.isVisibleToLearners ? "Đã ẩn tài liệu khỏi learner." : "Đã cho phép learner xem tài liệu.", "courses"); }} onDeleteDocument={async (id) => { if (confirm("Xóa tài liệu này?")) await mutate("/api/upload", "DELETE", { id }, "Đã xóa tài liệu.", "courses"); }} onDeleteQuiz={async (quiz) => { if (confirm(`Xóa quiz “${quiz.title}”?`)) await mutate("/api/admin/content", "DELETE", { entity: "quiz", id: quiz.id }, "Đã xóa quiz.", "courses"); }} onDeletePracticeQuiz={async (quiz) => { if (confirm(`Xóa quiz cá nhân “${quiz.title}”?\n\nQuiz sẽ biến mất khỏi danh sách, nhưng lịch sử kết quả của bạn vẫn được giữ.`)) await mutate("/api/learner/practice-quizzes", "DELETE", { quizId: quiz.id }, "Đã xóa quiz cá nhân.", "courses"); }} />)}
      </div>
    </main>

    {notice && <div className="toast" role="status">{notice}</div>}
    {modal && <EditorModal type={modal} course={selectedCourse ?? editingCourse} courses={data.courses} learner={editingLearner} busy={busy} onClose={() => { setModal(null); setEditingCourse(null); setEditingLearner(null); }} onSubmit={submitModal} />}
    {importDocument && selectedCourse && <QuizImportModal courseId={selectedCourse.id} courseTitle={selectedCourse.title} sourceDocument={importDocument} onClose={() => setImportDocument(null)} onComplete={async (quizId, message) => { const [quiz] = await Promise.all([loadQuiz(quizId), refresh("courses")]); setImportDocument(null); setEditingQuiz(quiz); showNotice(message); }} />}
    {showPracticeBuilder && selectedCourse && <PracticeQuizModal courseId={selectedCourse.id} courseTitle={selectedCourse.title} chapters={selectedCourse.chapters} totalQuestions={selectedCourse.bankQuestionCount} onClose={() => setShowPracticeBuilder(false)} onComplete={async (quizId, message) => { const [quiz] = await Promise.all([loadQuiz(quizId), refresh("courses")]); setShowPracticeBuilder(false); setActiveDraft(null); setActiveQuiz(quiz); showNotice(message); }} />}
  </div>;
}

function ThemeButton({ theme, onClick }: { theme: Theme; onClick: () => void }) {
  return <button className="theme-button" type="button" onClick={onClick} aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}><span>{theme === "dark" ? "☀" : "☾"}</span>{theme === "dark" ? "Light" : "Dark"}</button>;
}

function LoadingScreen({ theme, onTheme }: { theme: Theme; onTheme: () => void }) {
  return <main className="loading-screen"><ThemeButton theme={theme} onClick={onTheme} /><div className="loading-mark">S</div><strong>Đang mở không gian học tập...</strong></main>;
}

function LoginScreen({ theme, onTheme, onLogin }: { theme: Theme; onTheme: () => void; onLogin: (user: User) => Promise<void> }) {
  const [role, setRole] = useState<Role>("admin");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const payload = await api<{ user: User }>("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role, username: form.get("username"), password: form.get("password") }),
      });
      await onLogin(payload.user);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể đăng nhập.");
    } finally { setBusy(false); }
  }
  return <main className="login-shell">
    <section className="login-story"><div className="login-brand"><span className="brand-mark">S</span>study<b>flow</b></div><div className="story-copy"><span className="eyebrow">STUDYFLOW · FOCUS MODE</span><h1>Không gian đủ tối.<br /><em>Tâm trí đủ sáng.</em></h1><p>Vào khóa học, mở đúng tài liệu và kiểm tra kiến thức bằng quiz. Gọn gàng để bạn dành năng lượng cho việc học.</p><div className="story-points"><span>01 <b>Tài liệu theo khóa học</b></span><span>02 <b>Quiz đúng trọng tâm</b></span><span>03 <b>Tài khoản được bảo vệ</b></span></div></div></section>
    <section className="login-panel"><div className="login-top"><ThemeButton theme={theme} onClick={onTheme} /></div><form className="login-card" onSubmit={submit}><span className="eyebrow">CHÀO MỪNG TRỞ LẠI</span><h2>Đăng nhập StudyFlow</h2><p>Chọn đúng cổng đăng nhập dành cho tài khoản của bạn.</p><div className="role-tabs"><button type="button" className={role === "admin" ? "active" : ""} onClick={() => { setRole("admin"); setError(""); }}><span>◆</span><strong>Admin</strong><small>Quản trị hệ thống</small></button><button type="button" className={role === "learner" ? "active" : ""} onClick={() => { setRole("learner"); setError(""); }}><span>●</span><strong>Learner</strong><small>Học và làm quiz</small></button></div><label>Tên đăng nhập<input name="username" key={role} autoComplete="username" placeholder="Nhập tên đăng nhập" required /></label><label>Mật khẩu<input name="password" type="password" autoComplete="current-password" placeholder="Nhập mật khẩu" required /></label>{error && <div className="form-error">{error}</div>}<button className="primary wide" disabled={busy}>{busy ? "Đang xác thực..." : `Đăng nhập với vai trò ${role === "admin" ? "Admin" : "Learner"}`} <span>→</span></button>{role === "learner" && <div className="login-help"><strong>Learner không thể tự đăng ký</strong><span>Vui lòng dùng tài khoản và mật khẩu tạm do Admin cung cấp.</span></div>}</form></section>
  </main>;
}

function ChangePasswordScreen({ user, theme, onTheme, onChanged }: { user: User; theme: Theme; onTheme: () => void; onChanged: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("newPassword"));
    if (newPassword !== String(form.get("confirmPassword"))) return setError("Mật khẩu xác nhận chưa khớp.");
    setBusy(true); setError("");
    try {
      await api("/api/auth/change-password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword }) });
      await onChanged();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không thể đổi mật khẩu."); }
    finally { setBusy(false); }
  }
  return <main className="password-shell"><div className="password-top"><div className="login-brand"><span className="brand-mark">S</span>study<b>flow</b></div><ThemeButton theme={theme} onClick={onTheme} /></div><form className="password-card" onSubmit={submit}><span className="security-icon">⌁</span><span className="eyebrow">BƯỚC BẢO MẬT BẮT BUỘC</span><h1>Chào {user.displayName},<br />hãy tạo mật khẩu riêng.</h1><p>Đây là lần đăng nhập đầu tiên. Mật khẩu tạm chỉ dùng một lần và sẽ được thay thế sau bước này.</p><label>Mật khẩu tạm<input name="currentPassword" type="password" autoComplete="current-password" required /></label><label>Mật khẩu mới<input name="newPassword" type="password" autoComplete="new-password" required /><small>Ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.</small></label><label>Xác nhận mật khẩu mới<input name="confirmPassword" type="password" autoComplete="new-password" required /></label>{error && <div className="form-error">{error}</div>}<button className="primary wide" disabled={busy}>{busy ? "Đang bảo vệ tài khoản..." : "Đổi mật khẩu và tiếp tục"}</button></form></main>;
}

function PageHeading({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{copy}</p></div>{action}</div>;
}

function AdminHome({ data, onCourses, onLearners, onCreate }: { data: AppData; onCourses: () => void; onLearners: () => void; onCreate: () => void }) {
  const documents = data.courses.reduce((total, course) => total + course.documents.length, 0);
  const quizzes = data.courses.reduce((total, course) => total + course.quizzes.length, 0);
  return <><PageHeading eyebrow="TRUNG TÂM QUẢN TRỊ" title="Mọi thứ cần thiết, trong một nơi." copy="Tạo tài khoản học viên, chuẩn bị khóa học và đưa tài liệu cùng quiz lên hệ thống." action={<button className="primary" onClick={onCreate}>＋ Tạo khóa học</button>} /><div className="stats-grid"><Stat value={data.learners.length} label="Học viên" icon="♙" /><Stat value={data.courses.length} label="Khóa học" icon="▤" /><Stat value={documents} label="Tài liệu PDF" icon="▱" /><Stat value={quizzes} label="Quiz" icon="✓" /></div><section className="focus-panel"><div><span className="eyebrow">QUY TRÌNH GIAI ĐOẠN ĐẦU</span><h2>Ba bước để một học viên bắt đầu học</h2><p>Tạo tài khoản → tạo khóa học → thêm tài liệu và quiz. Cấu trúc gọn để Admin vận hành nhanh và learner dễ học.</p></div><div className="flow-steps"><button onClick={onLearners}><b>01</b><span>Tạo learner<small>Cấp mật khẩu tạm</small></span><i>→</i></button><button onClick={onCourses}><b>02</b><span>Tạo khóa học<small>Đặt tên và mô tả</small></span><i>→</i></button><button onClick={onCourses}><b>03</b><span>Đưa học liệu lên<small>PDF và quiz</small></span><i>✓</i></button></div></section><section className="panel recent-panel"><div className="panel-head"><div><span className="eyebrow">KHÓA HỌC GẦN ĐÂY</span><h2>Nội dung đang có</h2></div><button className="text-button" onClick={onCourses}>Quản lý tất cả →</button></div>{data.courses.length ? <div className="compact-course-list">{data.courses.slice(0, 4).map((course) => <div key={course.id}><i style={{ background: course.color }}>{course.code.slice(0, 2)}</i><span><strong>{course.title}</strong><small>{course.documents.length} tài liệu · {course.quizzes.length} quiz</small></span><b className={course.status}>{course.status === "published" ? "Đang mở" : "Đã ẩn"}</b></div>)}</div> : <Empty title="Chưa có khóa học" copy="Tạo khóa học đầu tiên để bắt đầu đưa tài liệu lên." />}</section></>;
}

function Stat({ value, label, icon }: { value: number; label: string; icon: string }) {
  return <article className="stat-card"><span>{icon}</span><div><strong>{String(value).padStart(2, "0")}</strong><small>{label}</small></div></article>;
}

function LearnerHome({ user, data, onCourse }: { user: User; data: AppData; onCourse: (course: Course) => void }) {
  const latest = data.quizHistory[0];
  return <><PageHeading eyebrow="KHÔNG GIAN CỦA BẠN" title={`Chào ${user.displayName}, sẵn sàng học chưa?`} copy="Chọn một khóa học, mở tài liệu cần xem và làm quiz khi bạn muốn kiểm tra lại kiến thức." /><section className="learner-hero"><div><span className="eyebrow">HỌC GỌN · NHỚ SÂU</span><h2>Mỗi phiên học chỉ cần<br />một mục tiêu rõ ràng.</h2><p>{data.courses.length ? `${data.courses.length} khóa học đang còn quyền truy cập.` : "Bạn chưa được cấp khóa học hoặc quyền học đã hết hạn."}</p>{data.courses[0] && <button className="primary" onClick={() => onCourse(data.courses[0])}>Vào khóa học đầu tiên →</button>}</div><div className="hero-metric"><span>{latest ? `${latest.score}/${latest.total}` : "—"}</span><small>{latest ? "Kết quả quiz gần nhất" : "Chưa có bài quiz"}</small></div></section><div className="learner-grid"><section><div className="section-head"><div><span className="eyebrow">KHÓA HỌC</span><h2>Tiếp tục học</h2></div></div>{data.courses.length ? <div className="course-stack">{data.courses.slice(0, 3).map((course) => <CourseRow key={course.id} course={course} onClick={() => onCourse(course)} />)}</div> : <Empty title="Chưa có khóa học" copy="Liên hệ Admin để được cấp khóa học và thời hạn sử dụng." />}</section><section className="panel history-panel"><span className="eyebrow">KẾT QUẢ GẦN ĐÂY</span><h2>Lịch sử quiz</h2>{data.quizHistory.length ? data.quizHistory.slice(0, 5).map((item) => <div className="history-row" key={item.id}><span>{item.score}/{item.total}</span><div><strong>{item.title}</strong><small>{new Date(item.submittedAt).toLocaleDateString("vi-VN")}</small></div></div>) : <Empty title="Chưa làm quiz" copy="Kết quả đầu tiên sẽ được lưu ở đây." />}</section></div></>;
}

function CourseRow({ course, onClick }: { course: Course; onClick: () => void }) {
  return <button className="course-row" onClick={onClick}><i style={{ background: course.color }}>{course.code.slice(0, 2)}</i><span><strong>{course.title}</strong><small>{course.description || "Khóa học StudyFlow"}</small></span><b>{course.documents.length} PDF · {course.quizzes.length} quiz</b><em>→</em></button>;
}

function LearnerCourses({ courses, onOpen }: { courses: Course[]; onOpen: (course: Course) => void }) {
  return <><PageHeading eyebrow="THƯ VIỆN HỌC TẬP" title="Khóa học đang mở" copy="Tất cả tài liệu và quiz được sắp xếp theo từng khóa học." />{courses.length ? <div className="course-grid">{courses.map((course) => <CourseCard key={course.id} course={course} onOpen={() => onOpen(course)} />)}</div> : <Empty title="Chưa có khóa học" copy="Hãy quay lại sau khi Admin xuất bản nội dung." />}</>;
}

function ProgressDashboard({ role, courses, onOpenQuiz, onRetryWrong }: {
  role: Role;
  courses: Course[];
  onOpenQuiz: (quizId: number, courseId: number) => void;
  onRetryWrong: (courseId: number) => Promise<void>;
}) {
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryingCourseId, setRetryingCourseId] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    api<ProgressData>("/api/progress")
      .then((payload) => { if (!cancelled) setProgress(payload); })
      .catch((caught) => { if (!cancelled) setError(caught instanceof Error ? caught.message : "Không thể tải tiến độ."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [role]);
  if (loading) return <section className="panel progress-loading"><span className="eyebrow">ĐANG TỔNG HỢP</span><h2>Đang tải tiến độ học tập...</h2></section>;
  if (error || !progress) return <><PageHeading eyebrow="TIẾN ĐỘ HỌC TẬP" title="Chưa thể tải báo cáo" copy={error || "Vui lòng thử lại sau."} /><div className="form-error">{error}</div></>;

  if (progress.role === "admin") {
    return <>
      <PageHeading eyebrow="BÁO CÁO HỌC TẬP" title="Toàn cảnh tiến độ learner" copy="Theo dõi mức độ tham gia, độ chính xác và những chương đang gây khó khăn cho học viên." />
      <div className="progress-stat-grid">
        <ProgressStat value={progress.summary.learnerCount} label="Learner" note="Tài khoản trong hệ thống" />
        <ProgressStat value={progress.summary.attemptCount} label="Lượt làm quiz" note="Tất cả kết quả đã nộp" />
        <ProgressStat value={`${progress.summary.accuracy}%`} label="Độ chính xác" note={`${progress.summary.correctAnswers}/${progress.summary.totalAnswers} câu`} />
      </div>
      <div className="progress-layout">
        <section className="panel progress-section progress-wide">
          <div className="progress-section-head"><div><span className="eyebrow">THEO DÕI LEARNER</span><h2>Kết quả từng học viên</h2></div><b>{progress.learnerStats.length} learner</b></div>
          {progress.learnerStats.length ? <div className="progress-table">
            <div className="progress-table-head"><span>Học viên</span><span>Lượt làm</span><span>Độ chính xác</span><span>Hoạt động gần nhất</span></div>
            {progress.learnerStats.map((learner) => <div className="progress-table-row" key={learner.id}><span><strong>{learner.displayName}</strong><small>@{learner.username}</small></span><b>{learner.attemptCount}</b><span className="accuracy-cell"><i><em style={{ width: `${learner.accuracy}%` }} /></i><strong>{learner.accuracy}%</strong></span><span>{learner.lastStudyAt ? new Date(learner.lastStudyAt).toLocaleString("vi-VN") : "Chưa làm quiz"}</span></div>)}
          </div> : <Empty title="Chưa có dữ liệu" copy="Báo cáo sẽ xuất hiện sau khi learner nộp quiz đầu tiên." />}
        </section>
        <ChapterProgressList chapters={progress.chapterStats} title="Hiệu quả theo chương" />
      </div>
    </>;
  }

  const wrongCourses = courses.map((course) => ({
    ...course,
    wrongCount: progress.wrongQuestions.filter((question) => question.courseId === course.id).length,
  })).filter((course) => course.wrongCount > 0);
  return <>
    <PageHeading eyebrow="TIẾN ĐỘ CỦA BẠN" title="Học có định hướng, ôn đúng chỗ sai" copy="Xem toàn bộ lịch sử, nhận diện chương còn yếu và tiếp tục chính xác bài quiz đang làm dở." />
    <div className="progress-stat-grid learner-progress-stats">
      <ProgressStat value={progress.summary.attemptCount} label="Quiz đã làm" note={progress.summary.lastStudyAt ? `Gần nhất ${new Date(progress.summary.lastStudyAt).toLocaleDateString("vi-VN")}` : "Chưa có kết quả"} />
      <ProgressStat value={`${progress.summary.accuracy}%`} label="Độ chính xác" note={`${progress.summary.correctAnswers}/${progress.summary.totalAnswers} câu trả lời`} />
      <ProgressStat value={progress.summary.wrongQuestionCount} label="Câu cần ôn" note="Câu sai gần nhất chưa sửa được" tone="warning" />
    </div>

    {progress.drafts.length > 0 && <section className="panel progress-section draft-section">
      <div className="progress-section-head"><div><span className="eyebrow">BÀI ĐANG LÀM DỞ</span><h2>Tiếp tục từ đúng vị trí đã dừng</h2></div><b>Tự động lưu</b></div>
      <div className="draft-grid">{progress.drafts.map((draft) => <button key={draft.quizId} type="button" onClick={() => onOpenQuiz(draft.quizId, draft.courseId)}><span>↗</span><div><small>{draft.courseTitle}</small><strong>{draft.quizTitle}</strong><em>{draft.answeredCount} câu đã trả lời · lưu {new Date(draft.updatedAt).toLocaleString("vi-VN")}</em></div><b>Tiếp tục →</b></button>)}</div>
    </section>}

    <div className="progress-layout">
      <ChapterProgressList chapters={progress.chapterStats} title="Kết quả theo từng chương" />
      <section className="panel progress-section wrong-section">
        <div className="progress-section-head"><div><span className="eyebrow">SỔ CÂU SAI</span><h2>Ôn lại phần còn nhầm</h2></div><b>{progress.wrongQuestions.length} câu</b></div>
        {wrongCourses.length ? <div className="wrong-course-actions">{wrongCourses.map((course) => <article key={course.id}><i style={{ background: course.color }}>{course.code.slice(0, 2)}</i><span><strong>{course.title}</strong><small>{course.wrongCount} câu cần ôn lại</small></span><button type="button" disabled={retryingCourseId !== null} onClick={async () => { setRetryingCourseId(course.id); await onRetryWrong(course.id); setRetryingCourseId(null); }}>{retryingCourseId === course.id ? "Đang tạo..." : "Luyện câu sai →"}</button></article>)}</div> : <Empty title="Không còn câu sai" copy="Tuyệt vời! Những câu bạn từng làm sai gần nhất đều đã được trả lời đúng." />}
        {progress.wrongQuestions.length > 0 && <div className="wrong-question-preview">{progress.wrongQuestions.slice(0, 6).map((question) => <div key={`${question.courseId}-${question.questionId}`}><span style={{ background: question.color }} /><p><small>{question.courseTitle} · {question.chapterTitle}</small><strong>{question.prompt}</strong><em>Đã sai {question.wrongCount} lần</em></p></div>)}</div>}
      </section>
    </div>

    <section className="panel progress-section history-section">
      <div className="progress-section-head"><div><span className="eyebrow">LỊCH SỬ QUIZ</span><h2>Các lần làm bài gần đây</h2></div><b>{progress.history.length} kết quả</b></div>
      {progress.history.length ? <div className="history-timeline">{progress.history.map((attempt) => { const accuracy = attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0; return <article key={attempt.id}><i style={{ background: attempt.color }} /><div><small>{attempt.courseTitle}</small><strong>{attempt.title}</strong><em>{new Date(attempt.submittedAt).toLocaleString("vi-VN")}</em></div><span><strong>{attempt.score}/{attempt.total}</strong><small>{accuracy}% chính xác</small></span></article>; })}</div> : <Empty title="Chưa có lịch sử" copy="Kết quả quiz đầu tiên của bạn sẽ xuất hiện tại đây." />}
    </section>
  </>;
}

function ProgressStat({ value, label, note, tone = "default" }: { value: string | number; label: string; note: string; tone?: "default" | "warning" }) {
  return <article className={`progress-stat ${tone}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></article>;
}

function ChapterProgressList({ chapters, title }: { chapters: { courseId: number; courseTitle: string; color: string; chapterId: number; chapterTitle: string; answered: number; correct: number; accuracy: number }[]; title: string }) {
  return <section className="panel progress-section chapter-progress-section"><div className="progress-section-head"><div><span className="eyebrow">THEO CHƯƠNG</span><h2>{title}</h2></div><b>{chapters.length} chương</b></div>{chapters.length ? <div className="chapter-progress-list">{chapters.map((chapter) => <article key={`${chapter.courseId}-${chapter.chapterId}`}><span style={{ background: chapter.color }} /><div><small>{chapter.courseTitle}</small><strong>{chapter.chapterTitle}</strong><i><em style={{ width: `${chapter.accuracy}%` }} /></i></div><b>{chapter.accuracy}%<small>{chapter.correct}/{chapter.answered} câu</small></b></article>)}</div> : <Empty title="Chưa có dữ liệu theo chương" copy="Hãy hoàn thành một quiz để bắt đầu theo dõi." />}</section>;
}

function AdminCourses({ data, onCreate, onOpen, onEdit, onDelete }: { data: AppData; onCreate: () => void; onOpen: (course: Course) => void; onEdit: (course: Course) => void; onDelete: (course: Course) => void }) {
  return <><PageHeading eyebrow="QUẢN LÝ HỌC LIỆU" title="Khóa học" copy="Mỗi khóa học chứa trực tiếp tài liệu PDF và quiz — đúng với cấu trúc gọn của giai đoạn đầu." action={<button className="primary" onClick={onCreate}>＋ Tạo khóa học</button>} />{data.courses.length ? <div className="course-grid admin-course-grid">{data.courses.map((course) => <CourseCard key={course.id} course={course} onOpen={() => onOpen(course)} admin actions={<><button onClick={() => onEdit(course)}>Sửa</button><button className="danger-link" onClick={() => onDelete(course)}>Xóa</button></>} />)}</div> : <Empty title="Chưa có khóa học" copy="Tạo khóa học đầu tiên, sau đó tải PDF và tạo quiz." />}</>;
}

function CourseCard({ course, onOpen, admin = false, actions }: { course: Course; onOpen: () => void; admin?: boolean; actions?: React.ReactNode }) {
  return <article className="course-card"><div className="course-accent" style={{ background: course.color }}><span>{course.code}</span><b>{course.status === "published" ? "ĐANG MỞ" : "ĐÃ ẨN"}</b></div><div className="course-card-body"><span className="eyebrow">{course.documents.length} TÀI LIỆU · {course.quizzes.length} QUIZ</span><h2>{course.title}</h2><p>{course.description || "Chưa có mô tả cho khóa học này."}</p>{!admin && <div className="course-access-expiry">⌁ {course.accessExpiresAt ? `Học đến ${new Date(course.accessExpiresAt).toLocaleDateString("vi-VN")}` : "Quyền học không thời hạn"}</div>}<button className="primary wide" onClick={onOpen}>{admin ? "Quản lý học liệu" : "Vào khóa học"} →</button>{actions && <div className="card-actions">{actions}</div>}</div></article>;
}

function CourseDetail({ course, admin, onBack, onQuiz, onEditQuiz, onGenerate, onCreatePractice, onUpload, onCreateQuiz, onToggleDocument, onDeleteDocument, onDeleteQuiz, onDeletePracticeQuiz }: {
  course: Course;
  admin: boolean;
  onBack: () => void;
  onQuiz: (quiz: Quiz) => void;
  onEditQuiz: (quizId: number) => void;
  onGenerate: (document: DocumentItem) => void;
  onCreatePractice: () => void;
  onUpload: () => void;
  onCreateQuiz: () => void;
  onToggleDocument: (document: DocumentItem) => void;
  onDeleteDocument: (id: string) => void;
  onDeleteQuiz: (quiz: Quiz) => void;
  onDeletePracticeQuiz: (quiz: Quiz) => void;
}) {
  return <>
    <button className="back-button" onClick={onBack}>← Quay lại danh sách khóa học</button>
    <section className="course-banner" style={{ "--course-color": course.color } as React.CSSProperties}>
      <div><span className="course-code">{course.code}</span><span className="eyebrow">{admin ? "CHẾ ĐỘ QUẢN TRỊ" : "KHÓA HỌC CỦA BẠN"}</span><h1>{course.title}</h1><p>{course.description || "Tài liệu và quiz của khóa học được tập hợp tại đây."}</p></div>
      <div className="banner-counts"><span><strong>{course.documents.length}</strong>Tài liệu</span><span><strong>{course.bankQuestionCount}</strong>Câu hỏi</span><span><strong>{course.chapters.length}</strong>Chương</span></div>
    </section>
    <section className="question-bank-panel">
      <div><span className="eyebrow">NGÂN HÀNG CÂU HỎI</span><h2>{course.bankQuestionCount} câu đã được phân loại</h2><p>{admin ? "Câu hỏi nhập từ PDF được lưu theo chương và đồng bộ khi bạn duyệt quiz đầy đủ." : "Tự chọn chương, số câu và thời gian để tạo một đề luyện tập riêng."}</p></div>
      <div className="chapter-summary">{course.chapters.slice(0, 6).map((chapter) => <span key={chapter.id}><strong>{chapter.title}</strong><small>{chapter.questionCount} câu</small></span>)}</div>
      {!admin && <button className="primary" disabled={!course.bankQuestionCount} onClick={onCreatePractice}>✦ Tạo đề luyện tập</button>}
    </section>
    <div className="course-content-grid">
      <section className="panel">
        <div className="panel-head"><div><span className="eyebrow">THƯ VIỆN PDF</span><h2>Tài liệu khóa học</h2></div>{admin && <button className="secondary" onClick={onUpload}>⇧ Tải tài liệu</button>}</div>
        {course.documents.length ? <div className="document-list">{course.documents.map((document) => <div className="document-item" key={document.id}>
          <span>PDF</span><div><strong>{document.name}</strong><small>{formatBytes(document.size)} · {document.createdAt}{admin ? ` · ${document.isVisibleToLearners ? "Learner được xem" : "Chỉ Admin"}` : ""}</small></div>
          <div className="item-actions"><a href={`/api/documents?id=${encodeURIComponent(document.id)}`} target="_blank" rel="noreferrer">Xem</a>{admin && <button className="generate-button" onClick={() => onGenerate(document)}>✦ Tạo câu hỏi</button>}{admin && <button type="button" className={`document-visibility-switch ${document.isVisibleToLearners ? "visible" : "hidden"}`} role="switch" aria-checked={document.isVisibleToLearners} aria-label={`${document.isVisibleToLearners ? "Ẩn" : "Hiện"} tài liệu ${document.name} với learner`} onClick={() => onToggleDocument(document)}><span aria-hidden="true"><i /></span><b>{document.isVisibleToLearners ? "Hiện" : "Ẩn"}</b></button>}</div>
          {admin && <button className="icon-danger" onClick={() => onDeleteDocument(document.id)}>×</button>}
        </div>)}</div> : <Empty title="Chưa có tài liệu" copy={admin ? "Tải PDF đầu tiên lên khóa học này." : "Admin chưa tải tài liệu lên."} />}
      </section>
      <section className="panel">
        <div className="panel-head"><div><span className="eyebrow">KIỂM TRA KIẾN THỨC</span><h2>Quiz</h2></div>{admin && <button className="secondary" onClick={onCreateQuiz}>＋ Tạo thủ công</button>}</div>
        {course.quizzes.length ? <div className="quiz-list">{course.quizzes.map((quiz) => <div className="quiz-item" key={quiz.id}>
          <span>{quiz.status === "published" ? "✓" : "··"}</span><div><strong>{quiz.title}</strong><small>{quiz.questionCount} câu hỏi · {quiz.kind === "practice" ? `Đề cá nhân${quiz.durationMinutes ? ` · ${quiz.durationMinutes} phút` : " · không giới hạn"}` : quiz.kind === "full" ? "Quiz đầy đủ" : "Quiz thủ công"}{!admin ? ` · ${quiz.kind === "practice" ? `Quiz tạo bởi @${quiz.creatorUsername ?? "learner"}` : "Quiz tạo bởi Admin"}` : ""} · {quiz.importStatus === "failed" ? "Import lỗi" : quiz.status === "published" ? "Đang mở" : "Bản nháp"}{quiz.importWarningCount ? ` · ${quiz.importWarningCount} cần duyệt` : ""}</small></div>
          {admin ? <button onClick={() => onEditQuiz(quiz.id)}>Chỉnh sửa →</button> : <button onClick={() => onQuiz(quiz)}>Làm bài →</button>}
          {admin && <button className="icon-danger" onClick={() => onDeleteQuiz(quiz)}>×</button>}
          {!admin && quiz.kind === "practice" && <button className="quiz-delete-button" type="button" onClick={() => onDeletePracticeQuiz(quiz)} aria-label={`Xóa quiz cá nhân ${quiz.title}`}>Xóa</button>}
        </div>)}</div> : <Empty title="Chưa có quiz" copy={admin ? "Tạo quiz thủ công hoặc trích xuất trực tiếp từ PDF." : "Admin chưa tạo quiz cho khóa học này."} />}
      </section>
    </div>
  </>;
}

function LearnerManager({ learners, onCreate, onAccess, onEdit, onDelete }: { learners: Learner[]; onCreate: () => void; onAccess: (learner: Learner) => void; onEdit: (learner: Learner) => void; onDelete: (learner: Learner) => void }) {
  return <><PageHeading eyebrow="QUẢN LÝ TÀI KHOẢN" title="Học viên" copy="Tạo tài khoản, sau đó cấp riêng từng khóa học và thời hạn sử dụng cho learner." action={<button className="primary" onClick={onCreate}>＋ Tạo learner</button>} /><section className="panel learner-table"><div className="table-head"><span>HỌC VIÊN</span><span>TÀI KHOẢN</span><span>NGÀY TẠO</span><span>BẢO MẬT</span><span>TRẠNG THÁI</span><span></span></div>{learners.length ? learners.map((learner) => <div className="learner-row" key={learner.id}><span className="learner-name"><i>{learner.displayName.slice(0, 1).toUpperCase()}</i><strong>{learner.displayName}</strong></span><span>@{learner.username}</span><span>{new Date(learner.createdAt).toLocaleDateString("vi-VN")}</span><span><b className={learner.mustChangePassword ? "pending" : "ready"}>{learner.mustChangePassword ? "Chờ đổi mật khẩu" : "Đã bảo mật"}</b></span><span><b className={learner.isActive ? "ready" : "disabled"}>{learner.isActive ? "Hoạt động" : "Đã khóa"}</b></span><span className="row-actions"><button className="access-link" onClick={() => onAccess(learner)}>Khóa học ({learner.courseAccess.length})</button><button onClick={() => onEdit(learner)}>Sửa</button><button className="danger-link" onClick={() => onDelete(learner)}>Xóa</button></span></div>) : <Empty title="Chưa có learner" copy="Nhập họ tên và username để tạo học viên đầu tiên." />}</section></>;
}

function QuizPlayer({ quiz, initialDraft, onBack, onComplete }: { quiz: Quiz; initialDraft: QuizDraft | null; onBack: () => void; onComplete: () => Promise<void> }) {
  const initialAnswers = initialDraft?.answers ?? {};
  const [answers, setAnswers] = useState<Record<number, number>>(initialAnswers);
  const answersRef = useRef<Record<number, number>>(initialAnswers);
  const submittedRef = useRef(false);
  const initialIndex = Math.min(Math.max(initialDraft?.currentIndex ?? 0, 0), Math.max(quiz.questions.length - 1, 0));
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const currentIndexRef = useRef(initialIndex);
  const initialFlags = new Set(initialDraft?.flaggedQuestionIds ?? []);
  const [flaggedQuestions, setFlaggedQuestions] = useState<Set<number>>(initialFlags);
  const flaggedQuestionsRef = useRef(initialFlags);
  const [result, setResult] = useState<{ score: number; total: number; responses: { questionId: number; correctIndex: number; isCorrect: boolean }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initialSeconds = quiz.durationMinutes ? Math.max(0, initialDraft?.secondsLeft ?? quiz.durationMinutes * 60) : 0;
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const secondsLeftRef = useRef(initialSeconds);
  const persistDraft = useCallback(async () => {
    if (submittedRef.current) return;
    try {
      await api("/api/quiz-drafts", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          quizId: quiz.id,
          answers: answersRef.current,
          flaggedQuestionIds: [...flaggedQuestionsRef.current],
          currentIndex: currentIndexRef.current,
          secondsLeft: quiz.durationMinutes ? secondsLeftRef.current : null,
          clientUpdatedAt: new Date().toISOString(),
        }),
        keepalive: true,
      });
    } catch {
      // Autosave retries on the next interaction or heartbeat.
    }
  }, [quiz.durationMinutes, quiz.id]);
  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setBusy(true); setError("");
    try {
      const payload = await api<{ score: number; total: number; responses: { questionId: number; correctIndex: number; isCorrect: boolean }[] }>("/api/quiz-attempts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quizId: quiz.id, answers: quiz.questions.map((question) => ({ questionId: question.id, optionIndex: answersRef.current[question.id] })) }) });
      setResult(payload);
      await onComplete();
    } catch (caught) { submittedRef.current = false; setError(caught instanceof Error ? caught.message : "Không thể nộp bài."); }
    finally { setBusy(false); }
  }, [onComplete, quiz.id, quiz.questions]);
  useEffect(() => {
    if (result || submittedRef.current) return;
    const saveTimer = window.setTimeout(() => { void persistDraft(); }, 650);
    return () => window.clearTimeout(saveTimer);
  }, [answers, currentIndex, flaggedQuestions, persistDraft, result]);
  useEffect(() => {
    if (result) return;
    const heartbeat = window.setInterval(() => { void persistDraft(); }, 10000);
    return () => window.clearInterval(heartbeat);
  }, [persistDraft, result]);
  useEffect(() => {
    if (!quiz.durationMinutes || result) return;
    const timer = window.setInterval(() => setSecondsLeft((current) => {
      if (current <= 1) {
        window.clearInterval(timer);
        secondsLeftRef.current = 0;
        queueMicrotask(() => void submit());
        return 0;
      }
      const next = current - 1;
      secondsLeftRef.current = next;
      return next;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [quiz.durationMinutes, result, submit]);
  function chooseAnswer(questionId: number, optionIndex: number) {
    const next = { ...answersRef.current, [questionId]: optionIndex };
    answersRef.current = next;
    setAnswers(next);
  }
  function toggleFlag(questionId: number) {
    setFlaggedQuestions((current) => {
      const next = new Set(current);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      flaggedQuestionsRef.current = next;
      return next;
    });
  }
  function moveTo(index: number) {
    const next = Math.min(Math.max(index, 0), Math.max(quiz.questions.length - 1, 0));
    currentIndexRef.current = next;
    setCurrentIndex(next);
  }
  function requestSubmit() {
    const unanswered = quiz.questions.length - Object.keys(answersRef.current).length;
    if (unanswered > 0 && !window.confirm(`Bạn còn ${unanswered} câu chưa trả lời. Bạn vẫn muốn nộp bài?`)) return;
    void submit();
  }
  function restartQuiz() {
    answersRef.current = {};
    submittedRef.current = false;
    setAnswers({});
    const emptyFlags = new Set<number>();
    flaggedQuestionsRef.current = emptyFlags;
    setFlaggedQuestions(emptyFlags);
    currentIndexRef.current = 0;
    setCurrentIndex(0);
    const resetSeconds = Math.max(0, quiz.durationMinutes * 60);
    secondsLeftRef.current = resetSeconds;
    setSecondsLeft(resetSeconds);
    setResult(null);
    setError("");
    void api("/api/quiz-drafts", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ quizId: quiz.id }) }).catch(() => undefined);
  }
  if (result) return <><button className="back-button" onClick={onBack}>← Trở về khóa học</button><section className="quiz-result"><div className="result-score"><strong>{result.score}/{result.total}</strong><span>câu chính xác</span></div><div><span className="eyebrow">KẾT QUẢ QUIZ</span><h1>{result.score === result.total ? "Xuất sắc — bạn đã nắm rất chắc!" : "Hoàn thành rồi, xem lại phần còn nhầm nhé."}</h1><p>Bạn đã trả lời đúng {result.score} trên tổng số {result.total} câu hỏi.</p><div className="result-actions"><button className="secondary" onClick={restartQuiz}>Làm lại quiz</button><button className="primary" onClick={onBack}>Về khóa học</button></div></div></section><div className="question-list quiz-review-list">{quiz.questions.map((question, index) => { const response = result.responses.find((item) => item.questionId === question.id); return <article className={`question-card ${response?.isCorrect ? "correct" : "wrong"}`} key={question.id}><span className="eyebrow">CÂU {index + 1}{question.chapterTitle ? ` · ${question.chapterTitle}` : ""}</span><h2>{question.prompt}</h2><p>Bạn chọn: <strong>{question.options[answers[question.id]] ?? "Chưa trả lời"}</strong></p>{response && !response.isCorrect && <p>Đáp án đúng: <strong>{question.options[response.correctIndex]}</strong></p>}{question.explanation && <div className="explanation"><strong>Giải thích</strong><br />{question.explanation}</div>}</article>; })}</div></>;
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const currentQuestion = quiz.questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const progress = quiz.questions.length ? Math.round((answeredCount / quiz.questions.length) * 100) : 0;
  if (!currentQuestion) return <><button className="back-button" onClick={onBack}>← Trở về khóa học</button><Empty title="Quiz chưa có câu hỏi" copy="Admin cần bổ sung câu hỏi trước khi learner có thể làm bài." /></>;
  return <div className="quiz-session">
    <div className="quiz-session-topbar">
      <button className="back-button" onClick={() => { void persistDraft().finally(onBack); }}>← Lưu & trở về khóa học</button>
      <span className="quiz-session-type">{quiz.kind === "practice" ? `Quiz tạo bởi @${quiz.creatorUsername ?? "learner"}` : "Quiz tạo bởi Admin"}</span>
    </div>
    <header className="quiz-session-header">
      <div><span className="eyebrow">KHÔNG GIAN LÀM BÀI</span><h1>{quiz.title}</h1><p>{quiz.questions.length} câu hỏi · {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn thời gian"}</p></div>
      <div className="quiz-progress-summary"><span><strong>{answeredCount}/{quiz.questions.length}</strong> đã trả lời</span><div><i style={{ width: `${progress}%` }} /></div><small>{progress}% hoàn thành</small></div>
    </header>
    <div className="quiz-workspace">
      <main className="quiz-question-panel">
        <div className="quiz-question-meta">
          <span>Câu {currentIndex + 1} / {quiz.questions.length}</span>
          {currentQuestion.chapterTitle && <b>{currentQuestion.chapterTitle}</b>}
        </div>
        <h2>{currentQuestion.prompt}</h2>
        <div className="quiz-choice-list" role="radiogroup" aria-label={`Đáp án cho câu ${currentIndex + 1}`}>
          {currentQuestion.options.map((option, optionIndex) => {
            const selected = answers[currentQuestion.id] === optionIndex;
            return <button key={`${currentQuestion.id}-${optionIndex}`} type="button" role="radio" aria-checked={selected} className={`quiz-choice ${selected ? "selected" : ""}`} onClick={() => chooseAnswer(currentQuestion.id, optionIndex)}><span>{String.fromCharCode(65 + optionIndex)}</span><strong>{option}</strong><i aria-hidden="true">{selected ? "✓" : ""}</i></button>;
          })}
        </div>
        <div className="quiz-question-controls">
          <button className="secondary" type="button" disabled={currentIndex === 0} onClick={() => moveTo(currentIndex - 1)}>← Câu trước</button>
          <button className={`quiz-flag-button ${flaggedQuestions.has(currentQuestion.id) ? "active" : ""}`} type="button" aria-pressed={flaggedQuestions.has(currentQuestion.id)} onClick={() => toggleFlag(currentQuestion.id)}>⚑ {flaggedQuestions.has(currentQuestion.id) ? "Đã đánh dấu" : "Đánh dấu xem lại"}</button>
          {currentIndex < quiz.questions.length - 1 ? <button className="primary" type="button" onClick={() => moveTo(currentIndex + 1)}>Câu sau →</button> : <button className="primary" type="button" onClick={requestSubmit}>Xem lại & nộp</button>}
        </div>
      </main>
      <aside className="quiz-side-panel" aria-label="Tiến độ làm bài">
        <div className={`quiz-time-card ${quiz.durationMinutes && secondsLeft <= 300 ? "warning" : ""}`}><span>THỜI GIAN CÒN LẠI</span><strong>{quiz.durationMinutes ? `${minutes}:${String(seconds).padStart(2, "0")}` : "Không giới hạn"}</strong><small>{quiz.durationMinutes ? "Bài sẽ tự nộp khi hết giờ" : "Bạn có thể học theo nhịp độ riêng"}</small></div>
        <div className="quiz-navigator-head"><div><strong>Danh sách câu hỏi</strong><small>Chọn số để chuyển nhanh</small></div><b>{answeredCount}/{quiz.questions.length}</b></div>
        <div className="quiz-question-grid">
          {quiz.questions.map((question, index) => {
            const answered = answers[question.id] !== undefined;
            const flagged = flaggedQuestions.has(question.id);
            return <button key={question.id} type="button" aria-label={`Câu ${index + 1}${answered ? ", đã trả lời" : ", chưa trả lời"}${flagged ? ", đã đánh dấu" : ""}`} aria-current={index === currentIndex ? "step" : undefined} className={`${index === currentIndex ? "current" : ""} ${answered ? "answered" : ""} ${flagged ? "flagged" : ""}`} onClick={() => moveTo(index)}><span>{index + 1}</span>{flagged && <i>•</i>}</button>;
          })}
        </div>
        <div className="quiz-legend"><span><i className="current" />Đang xem</span><span><i className="answered" />Đã trả lời</span><span><i className="flagged" />Đánh dấu</span></div>
        {error && <div className="form-error">{error}</div>}
        <button className="quiz-final-submit" type="button" disabled={busy} onClick={requestSubmit}>{busy ? "Đang chấm bài..." : "Nộp bài quiz"}</button>
        <small className="quiz-submit-note">Bạn vẫn có thể nộp khi còn câu chưa trả lời.</small>
      </aside>
    </div>
  </div>;
}

function EditorModal({ type, course, courses, learner, busy, onClose, onSubmit }: { type: Exclude<Modal, null>; course: Course | null; courses: Course[]; learner: Learner | null; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const title = { "new-course": "Tạo khóa học", "edit-course": "Sửa khóa học", upload: "Tải tài liệu PDF", "new-quiz": "Tạo quiz", "new-learner": "Tạo tài khoản learner", "edit-learner": "Sửa tài khoản learner", "learner-access": "Khóa học của learner" }[type];
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className={`modal ${type === "learner-access" ? "course-access-modal" : ""}`} onSubmit={onSubmit}><div className="modal-head"><div><span className="eyebrow">STUDYFLOW ADMIN</span><h2>{title}</h2></div><button type="button" onClick={onClose}>×</button></div>
    {(type === "new-course" || type === "edit-course") && <><div className="field-row"><label>Mã khóa học<input name="code" defaultValue={course?.code} placeholder="VD: TOAN12" required /></label><label>Màu nhận diện<input className="color-input" name="color" type="color" defaultValue={course?.color ?? "#8b5cf6"} /></label></div><label>Tên khóa học<input name="title" defaultValue={course?.title} placeholder="Ôn thi Toán 12" required /></label><label>Mô tả<textarea name="description" defaultValue={course?.description} placeholder="Nội dung chính của khóa học" /></label><label>Trạng thái<select name="status" defaultValue={course?.status ?? "published"}><option value="published">Đang mở cho learner</option><option value="draft">Tạm ẩn</option></select></label></>}
    {type === "upload" && <><input type="hidden" name="courseId" value={course?.id ?? ""} /><div className="selected-course">Khóa học: <strong>{course?.title}</strong></div><label className="upload-zone"><input name="file" type="file" accept="application/pdf" required /><span>⇧</span><strong>Chọn tệp PDF</strong><small>Tối đa 20 MB</small></label><label className="check-field document-visibility-check"><input name="isVisibleToLearners" type="checkbox" defaultChecked /> Cho learner xem tài liệu này sau khi tải lên<small>Bỏ chọn nếu PDF chỉ dùng để tạo ngân hàng câu hỏi.</small></label></>}
    {type === "new-quiz" && <><input type="hidden" name="courseId" value={course?.id ?? ""} /><div className="selected-course">Khóa học: <strong>{course?.title}</strong></div><label>Tên quiz<input name="title" placeholder="Quiz kiểm tra chương 1" required /></label><label>Câu hỏi<textarea name="prompt" placeholder="Nhập nội dung câu hỏi" required /></label><div className="option-fields">{["A", "B", "C", "D"].map((label) => <label key={label}>Đáp án {label}<input name={`option${label}`} required /></label>)}</div><label>Đáp án đúng<select name="answer"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label><label>Giải thích<textarea name="explanation" placeholder="Giải thích sau khi learner nộp bài" /></label></>}
    {type === "new-learner" && <><label>Họ và tên hiển thị<input name="displayName" placeholder="Nguyễn Văn An" minLength={2} maxLength={80} autoFocus required /></label><label>Tên đăng nhập<input name="username" placeholder="nguyenvanan" minLength={4} maxLength={32} required /></label><div className="selected-course">Mật khẩu tạm được cấp tự động: <strong>1234567@</strong><br />Learner sẽ phải đổi mật khẩu trong lần đăng nhập đầu tiên. Tài khoản mới chưa có khóa học cho đến khi Admin cấp quyền.</div></>}
    {type === "edit-learner" && <><label>Họ và tên hiển thị<input name="displayName" defaultValue={learner?.displayName} placeholder="Nguyễn Văn An" required /></label><label>Tên đăng nhập<input name="username" defaultValue={learner?.username} placeholder="nguyenvanan" required /></label><label className="check-field"><input name="resetPassword" type="checkbox" /> Đặt lại mật khẩu về 1234567@ và buộc đổi ở lần đăng nhập kế tiếp</label><label className="check-field"><input name="isActive" type="checkbox" defaultChecked={learner?.isActive} /> Cho phép tài khoản đăng nhập</label></>}
    {type === "learner-access" && <><div className="access-modal-intro"><span className="avatar">{learner?.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{learner?.displayName}</strong><small>@{learner?.username} · Chọn khóa học learner được phép sử dụng</small></div></div>{courses.length ? <div className="access-course-list">{courses.map((item) => { const access = learner?.courseAccess.find((entry) => entry.courseId === item.id); return <label className="access-course-option" key={item.id}><input name={`access-${item.id}`} type="checkbox" defaultChecked={Boolean(access)} /><i style={{ background: item.color }}>{item.code.slice(0, 2)}</i><span><strong>{item.title}</strong><small>{item.status === "published" ? "Đang mở" : "Khóa học đang ẩn"}</small></span><div><small>Hạn sử dụng</small><input name={`expiry-${item.id}`} type="date" defaultValue={access?.expiresAt?.slice(0, 10) ?? ""} aria-label={`Ngày hết hạn ${item.title}`} /><em>Để trống = không thời hạn</em></div></label>; })}</div> : <Empty title="Chưa có khóa học" copy="Hãy tạo khóa học trước khi phân quyền." />}</>}
    <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Hủy</button><button className="primary" disabled={busy}>{busy ? "Đang lưu..." : "Lưu thay đổi"}</button></div></form></div>;
}

function Empty({ title, copy }: { title: string; copy: string }) {
  return <div className="empty-state"><span>✦</span><strong>{title}</strong><p>{copy}</p></div>;
}

function formatBytes(bytes: number) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;
}

async function fileToBase64(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 32_768;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
