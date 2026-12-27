"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { AppData, Course, CourseCounts, CourseTab, DocumentItem, ProgressData, Quiz, QuizDraft, QuizSummary, StudyQuiz, Theme, UnfinishedWork, User, View } from "@/app/types";
import { api } from "@/app/lib/api-client";
import { getLastRouteHash, parseRoute, rememberRouteHash, writeRoute } from "@/app/lib/navigation";
import { RequestSequence } from "@/app/lib/request-sequence";
import type { SavedStudyProgress } from "@/app/lib/study-progress";
import { confirmDiscardUnsaved, hasUnsavedChanges } from "@/app/lib/unsaved-guard";
import QuestionReports from "@/app/components/admin/QuestionReports";
import ChangePasswordScreen from "@/app/components/auth/ChangePasswordScreen";
import LoadingScreen from "@/app/components/auth/LoadingScreen";
import LoginScreen from "@/app/components/auth/LoginScreen";
import SessionRecovery from "@/app/components/auth/SessionRecovery";
import CourseDetail from "@/app/components/course/CourseDetail";
import CourseDialog from "@/app/components/course/CourseDialog";
import Courses from "@/app/components/course/Courses";
import ChaptersDialog from "@/app/components/course/ChaptersDialog";
import NewQuizDialog from "@/app/components/course/NewQuizDialog";
import ShareDialog from "@/app/components/course/ShareDialog";
import UploadDialog from "@/app/components/course/UploadDialog";
import Home from "@/app/components/home/Home";
import NavigationShell from "@/app/components/layout/NavigationShell";
import Sidebar from "@/app/components/layout/Sidebar";
import Topbar from "@/app/components/layout/Topbar";
import Members from "@/app/components/members/Members";
import SearchModal from "@/app/components/modals/SearchModal";
import ProgressDashboard from "@/app/components/progress/ProgressDashboard";
import QuizPlayer from "@/app/components/quiz/QuizPlayer";
import QuizStudyPlayer from "@/app/components/quiz/QuizStudyPlayer";
import Settings from "@/app/components/settings/Settings";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import ErrorBoundary from "@/app/components/ui/ErrorBoundary";
import PageHeading from "@/app/components/ui/PageHeading";
import ToastContainer, { type Toast } from "@/app/components/ui/ToastContainer";
import PracticeQuizModal from "./practice-quiz-modal";
import QuizEditor from "./quiz-editor";
import QuizImportModal from "./quiz-import-modal";

const currentTheme = (): Theme => document.documentElement.dataset.theme === "light" ? "light" : "dark";
const serverTheme = (): Theme => "dark";
function watchTheme(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const EMPTY: AppData = { courses: [], questionReportCount: 0, pendingMemberCount: 0 };
/** Lists are reloaded when returning to Home or Courses after this long. */
const STALE_AFTER = 5 * 60_000;

type Mode = "play" | "edit" | "study";
/** What is open inside a course. `id` changes on every opening, so no player keeps state from an earlier quiz. */
type Session =
  | { kind: "loading"; id: number }
  | { kind: "play"; id: number; quiz: Quiz; draft: QuizDraft | null }
  | { kind: "study"; id: number; quiz: StudyQuiz; progress: SavedStudyProgress | null }
  | { kind: "edit"; id: number; quiz: Quiz; questionId?: number };
type Dialog =
  | { kind: "course"; course: Course | null }
  | { kind: "share" | "chapters" | "new-quiz" | "upload" | "practice"; course: Course }
  | { kind: "import"; course: Course; document: Pick<DocumentItem, "id" | "name"> | null }
  | { kind: "confirm"; title: string; copy: ReactNode; label: string; danger?: boolean; run: () => Promise<void> };

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export default function StudyFlowApp() {
  // The server always renders "dark"; the saved choice is read after hydration, otherwise React rebuilds the page and drops it.
  const theme = useSyncExternalStore(watchTheme, currentTheme, serverTheme);
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<AppData>(EMPTY);
  const [counts, setCounts] = useState<CourseCounts | null>(null);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [progressError, setProgressError] = useState("");
  const [loading, setLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState("");
  const [view, setView] = useState<View>("home");
  const [courseId, setCourseId] = useState<number | null>(null);
  const [tab, setTab] = useState<CourseTab>("quizzes");
  const [session, setSession] = useState<Session | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [quizRequests] = useState(() => new RequestSequence());
  const sessionEpoch = useRef(0);
  const routedUser = useRef<string | null>(null);
  const loadedAt = useRef(0);
  const openings = useRef(0);

  const course = data.courses.find((item) => item.id === courseId) ?? null;
  const isAdmin = user?.role === "admin";

  const showNotice = useCallback((text: string, type: "success" | "warning" | "error" | "info" = "success") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((previous) => [...previous.filter((toast) => toast.message !== text), { id, message: text, type }].slice(-2));
  }, []);
  const dismissToast = useCallback((id: string) => { setToasts((previous) => previous.filter((toast) => toast.id !== id)); }, []);

  // ── Data ─────────────────────────────────────────────────────────────────────
  const refresh = useCallback(async () => {
    const epoch = sessionEpoch.current;
    const payload = await api<{ user: User } & AppData>("/api/bootstrap");
    if (epoch !== sessionEpoch.current) return;
    loadedAt.current = Date.now();
    setUser(payload.user);
    setData({ courses: payload.courses, questionReportCount: payload.questionReportCount, pendingMemberCount: payload.pendingMemberCount });
  }, []);
  /** Only the progress page asks for `full`: history and chapters read every answer again. */
  const refreshProgress = useCallback(async (full = false) => {
    const epoch = sessionEpoch.current;
    try {
      const payload = await api<ProgressData>(full ? "/api/progress" : "/api/progress?summary=1");
      if (epoch === sessionEpoch.current) { setProgress((previous) => ({ ...previous, ...payload })); setProgressError(""); }
    } catch (error) { if (epoch === sessionEpoch.current) setProgressError(message(error, "Không tải được tiến độ.")); }
  }, []);
  /** After a change that is already stored: a failed reload must not look like a failed change. */
  const refreshAfterSave = useCallback(async () => {
    try { await refresh(); } catch { showNotice("Đã lưu, nhưng danh sách chưa cập nhật. Hãy tải lại trang.", "warning"); }
  }, [refresh, showNotice]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/bootstrap")
      .then(async (response) => {
        if (response.status === 401) return null;
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Không thể tải dữ liệu StudyFlow.");
        return payload as { user: User } & AppData;
      })
      .then((payload) => {
        if (cancelled || !payload) return;
        loadedAt.current = Date.now();
        setUser(payload.user);
        setData({ courses: payload.courses, questionReportCount: payload.questionReportCount, pendingMemberCount: payload.pendingMemberCount });
      })
      .catch((error) => { if (!cancelled) setBootstrapError(message(error, "Không thể kết nối StudyFlow.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const readyUserId = user && !user.mustChangePassword ? user.id : null;
  const onProgressPage = view === "progress", progressLoadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!readyUserId) { progressLoadedFor.current = null; return; }
    if (!onProgressPage && progressLoadedFor.current === readyUserId) return;
    const timer = window.setTimeout(() => { progressLoadedFor.current = readyUserId; void refreshProgress(onProgressPage); }, 0);
    return () => window.clearTimeout(timer);
  }, [readyUserId, onProgressPage, refreshProgress]);

  useEffect(() => {
    const expired = () => { if (user) setSessionExpired(true); };
    const search = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k" || !readyUserId || document.querySelector("main[inert], dialog[open]")) return;
      event.preventDefault(); setSearchOpen(true);
    };
    window.addEventListener("studyflow:session-expired", expired); window.addEventListener("keydown", search);
    return () => { window.removeEventListener("studyflow:session-expired", expired); window.removeEventListener("keydown", search); };
  }, [user, readyUserId]);

  // Counting reads every question of a course, so only the open course is counted, again after each refresh.
  const openedCourse = view === "course" ? course : null;
  useEffect(() => {
    if (!openedCourse) return;
    let replaced = false;
    void api<CourseCounts>(`/api/course-counts?courseId=${openedCourse.id}`).then((loaded) => { if (!replaced) setCounts(loaded); }, () => undefined);
    return () => { replaced = true; };
  }, [openedCourse]);

  /** After a while, or once a quiz was opened: taking or editing it changes the lists. */
  const refreshIfStale = useCallback(() => {
    if (Date.now() - loadedAt.current <= STALE_AFTER) return;
    loadedAt.current = Date.now();
    // Give the last autosave, sent while the player closes, a moment to arrive first.
    window.setTimeout(() => { void refresh().catch(() => undefined); void refreshProgress(); }, 400);
  }, [refresh, refreshProgress]);

  // ── Navigation ───────────────────────────────────────────────────────────────
  const navigate = useCallback((next: View, track = true) => {
    if (track && !confirmDiscardUnsaved()) return;
    quizRequests.cancel();
    if (track) writeRoute({ view: next });
    setView(next); setSession(null); setBusy(false);
    window.scrollTo(0, 0);
    refreshIfStale();
  }, [quizRequests, refreshIfStale]);

  const showCourse = useCallback((id: number, nextTab: CourseTab = "quizzes", track = true) => {
    if (track && !confirmDiscardUnsaved()) return;
    quizRequests.cancel();
    if (track) writeRoute({ view: "course", courseId: id, tab: nextTab });
    setCourseId(id); setTab(nextTab); setView("course"); setSession(null); setBusy(false);
    refreshIfStale();
  }, [quizRequests, refreshIfStale]);
  const openCourse = useCallback((item: Course) => { showCourse(item.id); window.scrollTo(0, 0); }, [showCourse]);

  const openQuiz = useCallback(async (quizId: number, mode: Mode, options: { track?: boolean; questionId?: number; courseId?: number } = {}) => {
    const track = options.track ?? true;
    if (track && !confirmDiscardUnsaved()) return;
    const requestId = quizRequests.next(), id = ++openings.current;
    // Take the previous quiz off the screen first: its clock and answers must not touch the next one.
    setSession({ kind: "loading", id });
    if (options.courseId) setCourseId(options.courseId);
    setView("course");
    try {
      const query = mode === "play" ? "" : `&mode=${mode}`;
      const [{ quiz }, saved] = await Promise.all([
        api<{ quiz: Quiz }>(`/api/quizzes?quizId=${quizId}${query}`),
        mode === "play" ? api<{ draft: QuizDraft | null }>(`/api/quiz-drafts?quizId=${quizId}`)
          : mode === "study" ? api<{ progress: SavedStudyProgress | null }>(`/api/study-progress?quizId=${quizId}`) : null,
      ]);
      if (!quizRequests.isCurrent(requestId)) return;
      setCourseId(quiz.courseId);
      loadedAt.current = 0;
      if (track) writeRoute({ view: "course", courseId: quiz.courseId, quizId, mode, questionId: options.questionId });
      if (mode === "play") setSession({ kind: "play", id, quiz, draft: (saved as { draft: QuizDraft | null }).draft });
      else if (mode === "study") setSession({ kind: "study", id, quiz: quiz as StudyQuiz, progress: (saved as { progress: SavedStudyProgress | null }).progress });
      else setSession({ kind: "edit", id, quiz, questionId: options.questionId });
      window.scrollTo(0, 0);
    } catch (error) {
      if (!quizRequests.isCurrent(requestId)) return;
      setSession(null);
      if (!options.courseId && !courseId) navigate("courses", false);
      else { const back = { view: "course" as const, courseId: options.courseId ?? courseId! }; setTab("quizzes"); writeRoute(back, true); }
      showNotice(message(error, "Không thể mở quiz."), "error");
    }
  }, [courseId, navigate, quizRequests, showNotice]);

  function closeSession() {
    const id = session && session.kind !== "loading" ? session.quiz.courseId : courseId;
    if (id) showCourse(id); else navigate("courses");
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (!readyUserId || loading) return;
    const apply = async () => {
      const route = parseRoute(window.location.hash);
      if (route.view === "members" && !isAdmin) { navigate("home", false); writeRoute({ view: "home" }, true); return; }
      if (!route.courseId) { navigate(route.view, false); return; }
      const target = data.courses.find((item) => item.id === route.courseId && !item.isArchived);
      if (!target) { navigate("courses", false); writeRoute({ view: "courses" }, true); showNotice("Khóa học này không còn được chia sẻ với bạn.", "warning"); return; }
      if (!route.quizId || !route.mode) { showCourse(target.id, route.tab, false); return; }
      if (route.mode === "edit" && !target.isOwner) { showCourse(target.id, "quizzes", false); writeRoute({ view: "course", courseId: target.id }, true); return; }
      await openQuiz(route.quizId, route.mode, { track: false, questionId: route.questionId, courseId: target.id });
    };
    if (routedUser.current !== readyUserId) { routedUser.current = readyUserId; rememberRouteHash(); void apply(); }
    const pop = () => {
      // Back/Forward already changed the URL: restore it if unsaved edits are kept.
      if (hasUnsavedChanges() && !confirmDiscardUnsaved()) { window.history.pushState({}, "", getLastRouteHash() || window.location.hash); return; }
      rememberRouteHash(); void apply();
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [readyUserId, isAdmin, loading, data.courses, navigate, openQuiz, showCourse, showNotice]);

  // ── Actions ──────────────────────────────────────────────────────────────────
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("studyflow-theme", next); } catch { /* Theme remains usable without storage. */ }
  }

  function clearSession() {
    sessionEpoch.current++; quizRequests.cancel(); routedUser.current = null; loadedAt.current = 0;
    setToasts([]); setSearchOpen(false); setBusy(false); setDialog(null); setSessionExpired(false); setSession(null);
    setUser(null); setData(EMPTY); setProgress(null); setProgressError(""); setBootstrapError(""); setView("home"); setCourseId(null); setTab("quizzes");
    writeRoute({ view: "home" }, true);
  }
  function askLogout() {
    if (hasUnsavedChanges()) { if (!confirmDiscardUnsaved()) return; setSession(null); }
    setDialog({ kind: "confirm", title: "Đăng xuất?", copy: "Bài đang làm dở đã được lưu.", label: "Đăng xuất", run: async () => { await api("/api/auth/logout", { method: "POST" }); clearSession(); } });
  }

  /** A quick change without a dialog of its own. */
  async function act(work: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    try { await work(); showNotice(success); await refreshAfterSave(); }
    catch (error) { showNotice(message(error, "Chưa hoàn tất. Hãy thử lại."), "error"); }
    finally { setBusy(false); }
  }

  async function retryWrong(id: number) {
    if (busy) return;
    setBusy(true);
    try {
      const created = await api<{ quizId: number }>("/api/learner/wrong-questions", json("POST", { courseId: id, questionCount: 40 }));
      setBusy(false);
      await openQuiz(created.quizId, "play", { courseId: id });
    } catch (error) { showNotice(message(error, "Chưa tạo được bài ôn câu sai."), "error"); }
    finally { setBusy(false); }
  }
  const continueWork = (work: UnfinishedWork) => void openQuiz(work.quizId, work.mode === "study" ? "study" : "play", { courseId: work.courseId });
  const askRestore = (item: Course) => setDialog({ kind: "confirm", title: `Khôi phục “${item.title}”?`, copy: "Khóa quay lại ở chế độ chỉ mình bạn thấy. Bạn chia sẻ lại sau nếu muốn.", label: "Khôi phục",
    run: async () => { await api("/api/library/content", json("PATCH", { entity: "course", id: item.id, action: "restore" })); await refreshAfterSave(); showNotice("Đã khôi phục khóa học."); } });

  function askDeleteQuiz(quiz: QuizSummary) {
    const practice = quiz.kind === "practice";
    setDialog({ kind: "confirm", title: `Xóa “${quiz.title}”?`, label: "Xóa", danger: true,
      copy: practice ? "Đề biến mất khỏi danh sách. Kết quả bạn đã nộp vẫn còn trong Tiến độ."
        : quiz.attemptCount ? "Đã có bạn học làm quiz này nên không xóa được, để giữ kết quả của họ. Bạn có thể ẩn quiz thay vì xóa."
          : `Các câu hỏi vẫn còn trong ngân hàng.${quiz.userAttemptCount ? ` ${quiz.userAttemptCount} kết quả bạn từng làm với quiz này sẽ bị xóa theo.` : ""}`,
      run: async () => {
        await api(practice ? "/api/learner/practice-quizzes" : "/api/library/content", json("DELETE", practice ? { quizId: quiz.id } : { entity: "quiz", id: quiz.id }));
        await refreshAfterSave(); void refreshProgress(); showNotice("Đã xóa.");
      } });
  }
  async function askDeleteDocument(document: DocumentItem) {
    let impact: { quizCount: number; bankCount: number };
    try { impact = await api(`/api/upload?id=${encodeURIComponent(document.id)}`); }
    catch (error) { showNotice(message(error, "Chưa kiểm tra được tài liệu này."), "error"); return; }
    setDialog({ kind: "confirm", title: `Xóa “${document.name}”?`, label: "Xóa tài liệu", danger: true,
      copy: `${impact.quizCount + impact.bankCount ? `Quiz và câu hỏi tạo từ tài liệu này vẫn được giữ, nhưng không mở lại được trang PDF gốc. ` : ""}Tệp bị xóa vĩnh viễn.`,
      run: async () => { await api("/api/upload", json("DELETE", { id: document.id })); await refreshAfterSave(); showNotice("Đã xóa tài liệu."); } });
  }

  // Search handlers must keep their identity while typing.
  const searchQuiz = useMemo(() => (quiz: QuizSummary, item: Course) => { void openQuiz(quiz.id, "study", { courseId: item.id }); }, [openQuiz]);

  // Each screen has its own tab title. When the button that opened it is gone, the keyboard starts at the new heading, not at the top of the page.
  const screenName = !user ? "Đăng nhập" : session?.kind === "loading" ? "Đang mở quiz" : session ? session.quiz.title : view === "course" ? course?.title ?? "Khóa học"
    : { home: "Trang chủ", courses: "Khóa học", members: "Bạn học", progress: "Tiến độ", reports: "Câu bị báo sai", settings: "Cài đặt" }[view];
  const screenKey = `${view}/${view === "course" ? courseId : ""}/${session?.id ?? ""}/${session?.kind ?? ""}`;
  useEffect(() => { document.title = `${screenName} · StudyFlow`; }, [screenName]);
  useEffect(() => {
    if (!readyUserId || loading || session?.kind === "loading") return;
    // A page that was just loaded keeps the browser's own starting point.
    if (document.activeElement !== document.body || !navigator.userActivation?.hasBeenActive) return;
    const heading = document.querySelector<HTMLElement>(".page-wrap h1");
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }, [screenKey, readyUserId, loading, session?.kind]);

  // Keep authentication screens below every hook so transitions preserve hook order.
  if (loading) return <LoadingScreen theme={theme} onTheme={toggleTheme} />;
  if (!user) return <LoginScreen theme={theme} initialError={bootstrapError} onTheme={toggleTheme}
    onLogin={async (next) => { if (!next.mustChangePassword) await refresh(); else setUser(next); setBootstrapError(""); }} />;
  if (user.mustChangePassword) return <ChangePasswordScreen user={user} theme={theme} onTheme={toggleTheme} onChanged={async () => { await refresh(); showNotice("Đã đổi mật khẩu."); }} />;

  const quizCourse = session && session.kind !== "loading" ? data.courses.find((item) => item.id === session.quiz.courseId) ?? course : course;
  const editFromPlayer = session && session.kind !== "loading" && session.quiz.isOwner && session.quiz.kind !== "practice"
    ? (questionId: number) => void openQuiz(session.quiz.id, "edit", { questionId }) : undefined;

  return (
    <NavigationShell>
      <button type="button" className="skip-link" onClick={() => document.getElementById("content")?.focus()}>Tới nội dung chính</button>
      <Sidebar user={user} view={view} pendingMembers={data.pendingMemberCount} onNav={navigate} onLogout={askLogout} />
      <main className="main">
        <Topbar theme={theme} onTheme={toggleTheme} onSearch={() => setSearchOpen(true)} />
        <div className="page-wrap" id="content" tabIndex={-1}>
          <ErrorBoundary key={`${view}-${session?.id ?? courseId ?? ""}`}>
            {view === "home" && <Home user={user} data={data} progress={progress} progressError={progressError} onRetryProgress={() => void refreshProgress()} onCourse={openCourse} onCourses={() => navigate("courses")}
              onCreate={() => setDialog({ kind: "course", course: null })} onContinue={continueWork} onRetryWrong={(id) => void retryWrong(id)} onEdit={(id) => void openQuiz(id, "edit")} onReports={() => navigate("reports")} onMembers={() => navigate("members")} />}
            {view === "courses" && <Courses courses={data.courses} reportCount={data.questionReportCount} onOpen={openCourse} onCreate={() => setDialog({ kind: "course", course: null })} onRestore={askRestore} onReports={() => navigate("reports")} />}
            {view === "reports" && <><PageHeading title="Câu bị báo sai" copy="Câu đang bị báo được tạm bỏ khỏi đề luyện tập cho tới khi bạn kiểm tra." />
              <QuestionReports onResolved={refresh} onOpenQuiz={(id, inCourse, questionId) => void openQuiz(id, "edit", { courseId: inCourse, questionId })} /></>}
            {view === "members" && isAdmin && <Members onNotice={showNotice} onChanged={refresh} />}
            {view === "progress" && <ProgressDashboard progress={progress} error={progressError} onRetry={() => void refreshProgress(true)} onOpenQuiz={(id) => void openQuiz(id, "play")} onContinue={continueWork} onRetryWrong={(id) => void retryWrong(id)} />}
            {view === "settings" && <Settings user={user} theme={theme} onTheme={toggleTheme} onNotice={showNotice} onLogout={askLogout} />}

            {view === "course" && session?.kind === "loading" && <p className="page-loading" role="status">Đang mở quiz…</p>}
            {view === "course" && session?.kind === "edit" && <QuizEditor key={session.id} quiz={session.quiz} chapters={quizCourse?.chapters ?? []} shared={(quizCourse?.sharing ?? "private") !== "private"} canUseAi={isAdmin} initialQuestionId={session.questionId}
              onBack={closeSession} onNotice={showNotice} onOpenQuiz={(id) => void openQuiz(id, "edit")} onTry={() => void openQuiz(session.quiz.id, "study")}
              onRefresh={async () => {
                const { quiz } = await api<{ quiz: Quiz }>(`/api/quizzes?quizId=${session.quiz.id}&mode=edit`);
                // The lists are reloaded on leaving; only a new chapter is needed here, for the suggestions.
                if (quiz.questions.some((question) => question.chapterId && !quizCourse?.chapters.some((chapter) => chapter.id === question.chapterId))) void refresh().catch(() => undefined);
                setSession((current) => current?.id === session.id && current.kind === "edit" ? { ...current, quiz } : current);
              }} />}
            {view === "course" && session?.kind === "study" && <QuizStudyPlayer key={session.id} learnerId={user.id} quiz={session.quiz} initialProgress={session.progress} onBack={closeSession} onEditQuestion={editFromPlayer} />}
            {view === "course" && session?.kind === "play" && <QuizPlayer key={session.id} quiz={session.quiz} initialDraft={session.draft} onBack={closeSession} onEditQuestion={editFromPlayer} />}
            {view === "course" && !session && course && <CourseDetail course={course} counts={counts?.courseId === course.id ? counts : null} tab={tab} wrongCount={progress?.wrongByCourse.find((item) => item.courseId === course.id)?.count ?? 0} actions={{
                onBack: () => navigate("courses"),
                onTab: (next) => showCourse(course.id, next),
                onPlay: (id) => void openQuiz(id, "play"),
                onStudy: (id) => void openQuiz(id, "study"),
                onEdit: (id, questionId) => void openQuiz(id, "edit", { questionId }),
                onPractice: () => setDialog({ kind: "practice", course }),
                onRetryWrong: () => void retryWrong(course.id),
                onShare: () => setDialog({ kind: "share", course }),
                onEditCourse: () => setDialog({ kind: "course", course }),
                onArchive: () => setDialog({ kind: "confirm", title: `Lưu trữ “${course.title}”?`, label: "Lưu trữ", copy: `Khóa ẩn khỏi danh sách${course.sharing === "private" ? "" : " và bạn học không mở được nữa"}. Tài liệu, quiz và kết quả vẫn được giữ; bạn khôi phục được ở cuối trang Khóa học.`,
                  run: async () => { await api("/api/library/content", json("DELETE", { entity: "course", id: course.id })); navigate("courses"); await refreshAfterSave(); showNotice("Đã lưu trữ khóa học."); } }),
                onChapters: () => setDialog({ kind: "chapters", course }),
                onNewQuiz: () => setDialog({ kind: "new-quiz", course }),
                onImport: (document) => setDialog({ kind: "import", course, document }),
                onUpload: () => setDialog({ kind: "upload", course }),
                onToggleQuiz: (quiz) => void act(() => api("/api/library/quizzes", json("PATCH", { quizId: quiz.id, action: quiz.status === "published" ? "unpublish" : "publish" })), quiz.status === "published" ? "Bạn học không còn thấy quiz này." : "Bạn học đã thấy quiz này."),
                onDeleteQuiz: askDeleteQuiz,
                onToggleDocument: (document) => void act(() => api("/api/upload", json("PATCH", { id: document.id, isVisibleToLearners: !document.isVisibleToLearners })), document.isVisibleToLearners ? "Bạn học không còn thấy tài liệu này." : "Bạn học đã thấy tài liệu này."),
                onDeleteDocument: (document) => void askDeleteDocument(document),
                onBankChanged: refresh,
              }} />}
          </ErrorBoundary>
        </div>
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      {busy && <div className="toast" role="status" aria-live="polite">Đang xử lý…</div>}
      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} courses={data.courses} onSelectCourse={openCourse} onSelectQuiz={searchQuiz} />}
      {sessionExpired && <SessionRecovery user={user} onRecovered={() => { setSessionExpired(false); showNotice("Đã đăng nhập lại. Hãy bấm lại nút vừa rồi.", "info"); }} onLeave={clearSession} />}

      {dialog?.kind === "course" && <CourseDialog course={dialog.course} onClose={() => setDialog(null)} onSaved={async (id) => { await refreshAfterSave(); setDialog(null); showNotice(dialog.course ? "Đã lưu khóa học." : "Đã tạo khóa học."); if (!dialog.course) showCourse(id); }} />}
      {dialog?.kind === "share" && <ShareDialog course={dialog.course} onClose={() => setDialog(null)} onSaved={async (text) => { await refreshAfterSave(); setDialog(null); showNotice(text); }} />}
      {dialog?.kind === "chapters" && <ChaptersDialog course={data.courses.find((item) => item.id === dialog.course.id) ?? dialog.course} counts={counts?.courseId === dialog.course.id ? counts.chapters : {}} onClose={() => setDialog(null)} onChanged={refresh} />}
      {dialog?.kind === "new-quiz" && <NewQuizDialog courseId={dialog.course.id} onClose={() => setDialog(null)} onCreated={async (id) => { await refreshAfterSave(); setDialog(null); await openQuiz(id, "edit"); }} />}
      {dialog?.kind === "upload" && <UploadDialog courseId={dialog.course.id} onClose={() => setDialog(null)} onUploaded={refreshAfterSave} onCreateQuiz={(document) => setDialog({ kind: "import", course: dialog.course, document })} />}
      {dialog?.kind === "import" && <QuizImportModal courseId={dialog.course.id} documents={data.courses.find((item) => item.id === dialog.course.id)?.documents ?? []} initialDocument={dialog.document} canUseAi={isAdmin} onClose={() => setDialog(null)} onUploaded={refreshAfterSave}
        onComplete={async (id, text) => { await refreshAfterSave(); setDialog(null); showNotice(text); await openQuiz(id, "edit"); }} />}
      {dialog?.kind === "practice" && <PracticeQuizModal courseId={dialog.course.id} courseTitle={dialog.course.title} chapters={dialog.course.chapters} onClose={() => setDialog(null)}
        onComplete={async (id, text, mode) => { await refreshAfterSave(); setDialog(null); showNotice(text); await openQuiz(id, mode === "study" ? "study" : "play"); }} />}
      {dialog?.kind === "confirm" && <ConfirmDialog title={dialog.title} label={dialog.label} danger={dialog.danger} onClose={() => setDialog(null)} onConfirm={dialog.run}>{dialog.copy}</ConfirmDialog>}
    </NavigationShell>
  );
}
