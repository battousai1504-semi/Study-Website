"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type Role = "learner" | "admin";
type View = "dashboard" | "courses" | "lesson" | "flashcards" | "quiz" | "content" | "analytics" | "learners";
type ModalType = "course" | "chapter" | "lesson" | "flashcard" | "quiz" | "upload" | null;

type Flashcard = { id: number; front: string; back: string; mastered: boolean };
type Question = { id: number; quizId?: number; prompt: string; options: string[]; optionIds?: number[]; answer: number; explanation: string };
type Lesson = { id: number; title: string; duration: string; durationMinutes?: number; completed: boolean; summary: string; status?: "draft" | "published"; position?: number };
type Course = {
  id: number;
  code: string;
  title: string;
  description: string;
  color: string;
  progress: number;
  students: number;
  status?: "draft" | "published";
  position?: number;
  chapters: { id?: number; title: string; position?: number; lessons: Lesson[] }[];
};
type DocumentItem = { id: string; name: string; size: number; createdAt: string };
type QuizAttempt = { id: string; score: number; total: number; submittedAt: string; title: string };
type ManagedUser = { id: string; email: string; displayName: string; role: Role; createdAt: string };
type AppData = { courses: Course[]; flashcards: Flashcard[]; questions: Question[]; documents: DocumentItem[]; quizHistory?: QuizAttempt[]; users?: ManagedUser[] };
type Identity = { displayName: string; email: string };

const initialData: AppData = {
  courses: [
    {
      id: 1,
      code: "VL12",
      title: "Vật lý 12 — Ôn thi THPT",
      description: "Điện xoay chiều, dao động và sóng điện từ",
      color: "#7158e2",
      progress: 68,
      students: 124,
      chapters: [
        {
          title: "Chương 1 · Dao động cơ",
          lessons: [
            { id: 1, title: "Dao động điều hòa", duration: "18 phút", completed: true, summary: "Các đại lượng đặc trưng và phương trình dao động." },
            { id: 2, title: "Con lắc lò xo", duration: "22 phút", completed: true, summary: "Chu kỳ, năng lượng và các dạng bài thường gặp." },
            { id: 3, title: "Con lắc đơn", duration: "20 phút", completed: false, summary: "Cấu tạo, chu kỳ và ảnh hưởng của gia tốc trọng trường." },
          ],
        },
        {
          title: "Chương 2 · Sóng cơ",
          lessons: [
            { id: 4, title: "Sóng cơ và sự truyền sóng", duration: "24 phút", completed: false, summary: "Bước sóng, vận tốc và phương trình sóng." },
            { id: 5, title: "Giao thoa sóng", duration: "26 phút", completed: false, summary: "Điều kiện cực đại, cực tiểu và bài toán giao thoa." },
          ],
        },
      ],
    },
    {
      id: 2,
      code: "HH12",
      title: "Hóa học 12 — Trọng tâm",
      description: "Este, kim loại và hóa học hữu cơ",
      color: "#ef7f45",
      progress: 42,
      students: 98,
      chapters: [{ title: "Chương 1 · Este — Lipit", lessons: [{ id: 6, title: "Khái niệm và danh pháp este", duration: "16 phút", completed: true, summary: "Công thức, danh pháp và tính chất vật lý." }, { id: 7, title: "Phản ứng thủy phân", duration: "19 phút", completed: false, summary: "Thủy phân trong môi trường axit và bazơ." }] }],
    },
    {
      id: 3,
      code: "TA12",
      title: "Tiếng Anh — Chinh phục 9+",
      description: "Ngữ pháp, từ vựng và chiến thuật đọc hiểu",
      color: "#1a9a82",
      progress: 31,
      students: 156,
      chapters: [{ title: "Unit 1 · Tenses", lessons: [{ id: 8, title: "Perfect tenses", duration: "21 phút", completed: false, summary: "Cách dùng và dấu hiệu nhận biết các thì hoàn thành." }] }],
    },
  ],
  flashcards: [
    { id: 1, front: "Chu kỳ của con lắc đơn được tính như thế nào?", back: "T = 2π√(ℓ/g)", mastered: true },
    { id: 2, front: "Tần số góc của dao động điều hòa là gì?", back: "ω = 2π/T = 2πf", mastered: false },
    { id: 3, front: "Cơ năng của con lắc lò xo?", back: "W = ½kA² = ½mω²A²", mastered: false },
    { id: 4, front: "Vận tốc cực đại trong dao động điều hòa?", back: "vmax = ωA", mastered: true },
    { id: 5, front: "Gia tốc cực đại?", back: "amax = ω²A", mastered: false },
  ],
  questions: [
    { id: 1, prompt: "Một vật dao động điều hòa có phương trình x = 4cos(2πt + π/3) cm. Chu kỳ dao động là bao nhiêu?", options: ["0,5 giây", "1 giây", "2 giây", "4 giây"], answer: 1, explanation: "Từ ω = 2π rad/s, ta có T = 2π/ω = 1 giây." },
    { id: 2, prompt: "Khi vật dao động điều hòa đi qua vị trí cân bằng, đại lượng nào đạt giá trị cực đại?", options: ["Li độ", "Gia tốc", "Vận tốc", "Thế năng"], answer: 2, explanation: "Tại vị trí cân bằng, thế năng nhỏ nhất và động năng lớn nhất nên vận tốc đạt cực đại." },
    { id: 3, prompt: "Cơ năng của một vật dao động điều hòa tỉ lệ với đại lượng nào sau đây?", options: ["Biên độ A", "Bình phương biên độ A²", "Tần số f", "Chu kỳ T"], answer: 1, explanation: "Cơ năng W = ½mω²A² nên tỉ lệ với bình phương biên độ." },
  ],
  documents: [
    { id: "doc-1", name: "Tóm tắt Dao động cơ.pdf", size: 1240000, createdAt: "30/07/2026" },
    { id: "doc-2", name: "Bộ đề luyện tập Chương 1.pdf", size: 2860000, createdAt: "01/08/2026" },
  ],
};

const learnerNav = [
  ["dashboard", "⌂", "Tổng quan"], ["courses", "▤", "Khóa học"], ["flashcards", "◇", "Flashcard"], ["quiz", "✓", "Luyện tập"],
] as const;
const adminNav = [
  ["dashboard", "⌂", "Tổng quan"], ["content", "▤", "Nội dung"], ["learners", "♙", "Học viên"], ["analytics", "↗", "Phân tích"],
] as const;

export default function StudyFlowApp({ initialIdentity, allowDemo }: { initialIdentity: Identity | null; allowDemo: boolean }) {
  const [role, setRole] = useState<Role | null>(null);
  const [currentUser, setCurrentUser] = useState<(Identity & { id?: string; role?: Role }) | null>(initialIdentity);
  const [demoRole, setDemoRole] = useState<Role | null>(null);
  const [view, setView] = useState<View>("dashboard");
  const [data, setData] = useState<AppData>(initialData);
  const [modal, setModal] = useState<ModalType>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [syncState, setSyncState] = useState<"loading" | "saved" | "saving" | "offline">("loading");
  const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [serverScore, setServerScore] = useState<number | null>(null);
  const [currentCard, setCurrentCard] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  function requestHeaders(roleOverride = demoRole) {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (allowDemo && roleOverride) headers["x-studyflow-demo-role"] = roleOverride;
    return headers;
  }

  async function loadData(roleOverride = demoRole) {
    setSyncState("loading");
    try {
      const response = await fetch("/api/bootstrap", { headers: requestHeaders(roleOverride) });
      if (!response.ok) throw new Error("Unable to load data");
      const payload = await response.json();
      setData({ courses: payload.courses, flashcards: payload.flashcards, questions: payload.questions, documents: payload.documents, quizHistory: payload.quizHistory, users: payload.users });
      setCurrentUser(payload.user);
      setRole(payload.user.role);
      setSyncState("saved");
    } catch {
      setSyncState("offline");
    }
  }

  useEffect(() => { if (initialIdentity) void loadData(null); }, []);

  const completedLessons = useMemo(() => data.courses.flatMap((c) => c.chapters.flatMap((ch) => ch.lessons)).filter((l) => l.completed).length, [data]);
  const totalLessons = useMemo(() => data.courses.reduce((sum, c) => sum + c.chapters.reduce((n, ch) => n + ch.lessons.length, 0), 0), [data]);
  const activeLesson = useMemo(() => { const lessons = data.courses.flatMap((course) => course.chapters.flatMap((chapter) => chapter.lessons)); return lessons.find((lesson) => !lesson.completed) ?? lessons[0]; }, [data]);
  const quizScore = quizSubmitted ? (serverScore ?? data.questions.reduce((sum, q, i) => sum + (selectedAnswers[i] === q.answer ? 1 : 0), 0)) : 0;

  function login(nextRole: Role) {
    setDemoRole(nextRole);
    setView("dashboard");
    void loadData(nextRole);
  }

  function navigate(next: View) {
    setView(next);
    setMobileNav(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function completeLesson(id: number) {
    setData((current) => ({ ...current, courses: current.courses.map((course) => ({ ...course, progress: course.id === 1 ? Math.max(course.progress, 74) : course.progress, chapters: course.chapters.map((chapter) => ({ ...chapter, lessons: chapter.lessons.map((lesson) => lesson.id === id ? { ...lesson, completed: true } : lesson) })) })) }));
    await fetch("/api/progress", { method: "POST", headers: requestHeaders(), body: JSON.stringify({ type: "lesson", id, completed: true }) });
  }

  async function reviewFlashcard(id: number, mastered: boolean) {
    setData((current) => ({ ...current, flashcards: current.flashcards.map((card) => card.id === id ? { ...card, mastered } : card) }));
    await fetch("/api/progress", { method: "POST", headers: requestHeaders(), body: JSON.stringify({ type: "flashcard", id, result: mastered ? "remembered" : "again" }) });
  }

  async function submitQuiz() {
    const quizId = data.questions[0]?.quizId ?? 1;
    const response = await fetch("/api/quiz-attempts", { method: "POST", headers: requestHeaders(), body: JSON.stringify({ quizId, answers: data.questions.map((question, index) => ({ questionId: question.id, optionIndex: selectedAnswers[index] })) }) });
    if (response.ok) { const result = await response.json(); setServerScore(result.score); }
    setQuizSubmitted(true);
    window.setTimeout(() => void loadData(), 250);
  }

  async function contentAction(method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>) {
    setSyncState("saving");
    const response = await fetch("/api/admin/content", { method, headers: requestHeaders(), body: JSON.stringify(body) });
    if (!response.ok) { setSyncState("offline"); return false; }
    await loadData();
    return true;
  }

  async function changeUserRole(userId: string, nextRole: Role) {
    const response = await fetch("/api/admin/users", { method: "PATCH", headers: requestHeaders(), body: JSON.stringify({ userId, role: nextRole }) });
    if (response.ok) await loadData();
  }

  function signOut() {
    if (initialIdentity) window.location.href = "/signout-with-chatgpt?return_to=/";
    else { setRole(null); setCurrentUser(null); setDemoRole(null); }
  }

  if (!role) return <LoginScreen onLogin={login} allowDemo={allowDemo} loading={syncState === "loading" && Boolean(initialIdentity)} />;

  const navItems = role === "admin" ? adminNav : learnerNav;
  const roleName = role === "admin" ? "Quản trị viên" : "Học viên";

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "is-open" : ""}`}>
        <button className="brand" onClick={() => navigate("dashboard")} aria-label="Về trang tổng quan">
          <span className="brand-mark">S</span><span>study<span>flow</span></span>
        </button>
        <div className="workspace-label">KHÔNG GIAN HỌC TẬP</div>
        <nav aria-label="Điều hướng chính">
          {navItems.map(([id, icon, label]) => (
            <button key={id} className={`nav-item ${view === id ? "active" : ""}`} onClick={() => navigate(id as View)}>
              <span className="nav-icon">{icon}</span><span>{label}</span>{id === "flashcards" && <b>12</b>}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sync-pill"><i className={syncState === "offline" ? "offline" : ""} />{syncState === "saving" ? "Đang lưu..." : syncState === "offline" ? "Chế độ ngoại tuyến" : "Đã đồng bộ"}</div>
        <div className="sidebar-help"><span>?</span><div><strong>Cần trợ giúp?</strong><small>Xem hướng dẫn sử dụng</small></div></div>
        <button className="profile" onClick={signOut}>
          <span className="avatar">{role === "admin" ? "AD" : "MN"}</span>
          <span><strong>{currentUser?.displayName ?? (role === "admin" ? "Admin StudyFlow" : "Minh Ngọc")}</strong><small>{roleName}</small></span><span className="more">•••</span>
        </button>
      </aside>
      {mobileNav && <button className="scrim" onClick={() => setMobileNav(false)} aria-label="Đóng menu" />}

      <main className="main">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileNav(true)} aria-label="Mở menu">☰</button>
          <div className="topbar-search"><span>⌕</span><input aria-label="Tìm kiếm" placeholder="Tìm bài học, tài liệu, câu hỏi..." /><kbd>⌘ K</kbd></div>
          <button className="icon-button" aria-label="Thông báo">♢<i /></button>
          {allowDemo && <button className="role-switch" onClick={() => login(role === "admin" ? "learner" : "admin")}>Xem vai trò {role === "admin" ? "Learner" : "Admin"}</button>}
        </header>

        <div className="page-wrap">
          {role === "learner" && view === "dashboard" && <LearnerDashboard courses={data.courses} history={data.quizHistory ?? []} onNavigate={navigate} />}
          {role === "learner" && view === "courses" && <CoursesView courses={data.courses} onLearn={() => navigate("lesson")} />}
          {role === "learner" && view === "lesson" && (activeLesson ? <LessonView lesson={activeLesson} onComplete={completeLesson} onQuiz={() => navigate("quiz")} /> : <div className="empty-state">Chưa có bài học nào được xuất bản.</div>)}
          {role === "learner" && view === "flashcards" && (data.flashcards.length ? <FlashcardView cards={data.flashcards} current={Math.min(currentCard, data.flashcards.length - 1)} flipped={cardFlipped} onFlip={() => setCardFlipped((v) => !v)} onMove={(delta) => { setCurrentCard((v) => (v + delta + data.flashcards.length) % data.flashcards.length); setCardFlipped(false); }} onMaster={(mastered) => void reviewFlashcard(data.flashcards[Math.min(currentCard, data.flashcards.length - 1)].id, mastered)} /> : <div className="empty-state">Chưa có flashcard được xuất bản.</div>)}
          {role === "learner" && view === "quiz" && <QuizView questions={data.questions} answers={selectedAnswers} submitted={quizSubmitted} score={quizScore} onAnswer={(i, answer) => setSelectedAnswers((current) => { const next = [...current]; next[i] = answer; return next; })} onSubmit={() => void submitQuiz()} onReset={() => { setSelectedAnswers([]); setQuizSubmitted(false); setServerScore(null); }} />}

          {role === "admin" && view === "dashboard" && <AdminDashboard data={data} onOpen={setModal} onNavigate={navigate} />}
          {role === "admin" && view === "content" && <ContentView data={data} onOpen={setModal} onAction={contentAction} />}
          {role === "admin" && view === "learners" && <LearnersView users={data.users ?? []} onRoleChange={(id, nextRole) => void changeUserRole(id, nextRole)} />}
          {role === "admin" && view === "analytics" && <AnalyticsView />}
        </div>
      </main>
      {modal && <AdminModal type={modal} data={data} onClose={() => setModal(null)} onCreate={(body) => contentAction("POST", body)} onUploaded={() => void loadData()} headers={requestHeaders()} />}
    </div>
  );
}

function LoginScreen({ onLogin, allowDemo, loading }: { onLogin: (role: Role) => void; allowDemo: boolean; loading: boolean }) {
  return (
    <main className="login-shell">
      <section className="login-visual">
        <div className="login-brand"><span className="brand-mark">S</span> study<span>flow</span></div>
        <div className="login-copy">
          <span className="eyebrow light">HỌC CÓ LỘ TRÌNH · THI CÓ TỰ TIN</span>
          <h1>Biến mỗi ngày học<br />thành một bước <em>tiến bộ.</em></h1>
          <p>Tài liệu, flashcard, quiz và tiến độ học tập — tất cả trong một không gian được thiết kế để bạn tập trung.</p>
          <div className="login-stats"><div><strong>12.4k</strong><span>Phiên học hoàn thành</span></div><div><strong>86%</strong><span>Học viên tiến bộ</span></div><div><strong>4.9/5</strong><span>Mức độ hài lòng</span></div></div>
        </div>
        <div className="orb orb-one" /><div className="orb orb-two" />
      </section>
      <section className="login-panel">
        <div className="login-card">
          <span className="eyebrow">CHÀO MỪNG TRỞ LẠI</span>
          <h2>Bắt đầu phiên học của bạn</h2>
          <p>{allowDemo ? "Chọn tài khoản phát triển để kiểm tra hai vai trò." : "Đăng nhập an toàn để tiếp tục vào không gian học tập của bạn."}</p>
          {loading ? <div className="auth-loading">Đang chuẩn bị dữ liệu cá nhân...</div> : allowDemo ? <>
            <button className="login-option learner-option" onClick={() => onLogin("learner")}><span className="avatar">MN</span><span><strong>Phiên phát triển Learner</strong><small>Học bài, ôn flashcard và làm quiz</small></span><b>→</b></button>
            <button className="login-option admin-option" onClick={() => onLogin("admin")}><span className="avatar">AD</span><span><strong>Phiên phát triển Admin</strong><small>Quản lý nội dung và theo dõi học viên</small></span><b>→</b></button>
          </> : <a className="siwc-button" href="/signin-with-chatgpt?return_to=/"><span className="brand-mark">S</span><span><strong>Đăng nhập để tiếp tục</strong><small>Sử dụng danh tính đã xác thực của bạn</small></span><b>→</b></a>}
          <div className="login-note"><span>⌁</span><p><strong>StudyFlow v1.1</strong><br />Tài khoản, vai trò và lịch sử học được lưu riêng cho từng người dùng.</p></div>
        </div>
      </section>
    </main>
  );
}

function PageHeading({ eyebrow, title, copy, action }: { eyebrow?: string; title: string; copy: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1><p>{copy}</p></div>{action}</div>;
}

function LearnerDashboard({ courses, history, onNavigate }: { courses: Course[]; history: QuizAttempt[]; onNavigate: (v: View) => void }) {
  return <>
    <PageHeading eyebrow="CHỦ NHẬT, 02 THÁNG 08" title="Chào buổi chiều, Minh Ngọc!" copy="Bạn đã học 4 ngày liên tiếp. Giữ nhịp thật tốt nhé." action={<div className="streak"><span>♨</span><div><strong>4 ngày</strong><small>Chuỗi học tập</small></div></div>} />
    <section className="hero-card">
      <div className="hero-copy"><span className="hero-label">BÀI HỌC TIẾP THEO</span><h2>Con lắc đơn</h2><p>Vật lý 12 · Chương 1: Dao động cơ</p><div className="lesson-meta"><span>◷ 20 phút</span><span>▤ 3 phần</span><span>◇ 8 flashcard</span></div><button className="primary" onClick={() => onNavigate("lesson")}>Tiếp tục học <span>→</span></button></div>
      <div className="hero-progress"><div className="progress-ring" style={{ "--value": "68%" } as React.CSSProperties}><div><strong>68%</strong><span>Hoàn thành</span></div></div><small>Vật lý 12</small></div>
    </section>
    <div className="two-column">
      <section><div className="section-title"><div><span className="eyebrow">LỘ TRÌNH CỦA BẠN</span><h2>Khóa học đang tham gia</h2></div><button className="text-button" onClick={() => onNavigate("courses")}>Xem tất cả →</button></div><div className="course-list">{courses.map((course) => <CourseRow key={course.id} course={course} onClick={() => onNavigate(course.id === 1 ? "lesson" : "courses")} />)}</div></section>
      <aside className="today-card"><div className="today-title"><span>HÔM NAY</span><strong>02</strong><small>THÁNG 08</small></div><div className="today-list"><div className="timeline-item done"><i /><span><strong>Ôn 12 flashcard</strong><small>Đã hoàn thành · 08:30</small></span><b>✓</b></div><div className="timeline-item active"><i /><span><strong>Học: Con lắc đơn</strong><small>20 phút · Tiếp theo</small></span><b>→</b></div><div className="timeline-item"><i /><span><strong>Quiz Dao động cơ</strong><small>10 câu · 15 phút</small></span></div></div><button className="full-button" onClick={() => onNavigate("flashcards")}>Mở kế hoạch hôm nay</button></aside>
    </div>
    <section className="insight-banner"><span className="insight-icon">↗</span><div><span className="eyebrow">GỢI Ý DÀNH RIÊNG CHO BẠN</span><h3>Bạn đang tiến bộ rõ rệt ở chủ đề Dao động điều hòa</h3><p>Độ chính xác đã tăng 18% trong 7 ngày qua. Hãy luyện thêm phần năng lượng để củng cố kiến thức.</p></div><button onClick={() => onNavigate("quiz")}>Luyện ngay →</button></section>
    <section className="panel attempt-panel"><div className="panel-title"><div><span className="eyebrow">LỊCH SỬ CÁ NHÂN</span><h2>Các lần làm quiz gần đây</h2></div><button className="text-button" onClick={() => onNavigate("quiz")}>Làm bài mới →</button></div>{history.length ? <div className="attempt-list">{history.slice(0, 4).map((attempt) => <div className="attempt-row" key={attempt.id}><span className="attempt-score">{attempt.score}/{attempt.total}</span><span><strong>{attempt.title}</strong><small>{new Date(attempt.submittedAt).toLocaleString("vi-VN")}</small></span><b>{Math.round(attempt.score / attempt.total * 100)}%</b></div>)}</div> : <div className="empty-state">Bạn chưa có lần làm quiz nào. Kết quả đầu tiên sẽ xuất hiện tại đây.</div>}</section>
  </>;
}

function CourseRow({ course, onClick }: { course: Course; onClick: () => void }) {
  return <button className="course-row" onClick={onClick}><span className="course-monogram" style={{ background: course.color }}>{course.code.slice(0, 2)}</span><span className="course-info"><strong>{course.title}</strong><small>{course.description}</small><span className="mini-progress"><i style={{ width: `${course.progress}%`, background: course.color }} /></span></span><span className="course-percent"><strong>{course.progress}%</strong><small>tiến độ</small></span><span className="arrow">→</span></button>;
}

function CoursesView({ courses, onLearn }: { courses: Course[]; onLearn: () => void }) {
  return <><PageHeading eyebrow="THƯ VIỆN HỌC TẬP" title="Khóa học của bạn" copy="Tiếp tục lộ trình hoặc khám phá nội dung trong từng môn học." /><div className="course-grid">{courses.map((course) => <article className="course-card" key={course.id}><div className="course-card-top" style={{ background: course.color }}><span>{course.code}</span><b>{course.progress}%</b></div><div className="course-card-body"><span className="eyebrow">{course.chapters.length} CHƯƠNG · {course.chapters.reduce((n, c) => n + c.lessons.length, 0)} BÀI HỌC</span><h2>{course.title}</h2><p>{course.description}</p><div className="mini-progress"><i style={{ width: `${course.progress}%`, background: course.color }} /></div><button className="primary" onClick={onLearn}>Vào học <span>→</span></button></div></article>)}</div></>;
}

function LessonView({ lesson, onComplete, onQuiz }: { lesson: Lesson; onComplete: (id: number) => void; onQuiz: () => void }) {
  return <><button className="back-link" onClick={() => history.back()}>← Vật lý 12 · Dao động cơ</button><article className="lesson-layout"><div className="lesson-article"><span className="eyebrow">BÀI 03 · 20 PHÚT</span><h1>{lesson.title}</h1><p className="lead">Hiểu cấu tạo, phương trình và chu kỳ của con lắc đơn để giải nhanh các dạng bài thi thường gặp.</p><div className="lesson-objectives"><strong>Sau bài học này, bạn có thể</strong><ul><li>Mô tả cấu tạo và điều kiện dao động nhỏ.</li><li>Vận dụng công thức chu kỳ vào bài toán thực tế.</li><li>Giải thích sự phụ thuộc của chu kỳ vào chiều dài và gia tốc trọng trường.</li></ul></div><h2>1. Cấu tạo và phương trình</h2><p>Con lắc đơn gồm một vật nhỏ khối lượng <em>m</em>, treo vào đầu một sợi dây nhẹ, không dãn có chiều dài <em>ℓ</em>. Khi góc lệch nhỏ, chuyển động của vật gần đúng là dao động điều hòa.</p><div className="formula">T = 2π √<span>ℓ / g</span></div><p>Chu kỳ không phụ thuộc vào khối lượng vật nặng. Nó tăng khi chiều dài dây tăng và giảm khi gia tốc trọng trường tăng.</p><div className="knowledge-box"><span>!</span><div><strong>Kiến thức cần nhớ</strong><p>Điều kiện áp dụng công thức trên là biên độ góc nhỏ, thường α₀ ≤ 10°.</p></div></div><h2>2. Ví dụ vận dụng</h2><p>Một con lắc dài 1 m dao động tại nơi có g = 9,8 m/s². Thay số vào công thức, chu kỳ xấp xỉ 2 giây.</p></div><aside className="lesson-aside"><div className="toc"><span className="eyebrow">TRONG BÀI NÀY</span><a className="active">1. Cấu tạo và phương trình</a><a>2. Ví dụ vận dụng</a><a>3. Tổng kết</a></div><div className="complete-card"><span>Tiến độ bài học</span><strong>{lesson.completed ? "Đã hoàn thành" : "2/3 phần"}</strong><div className="mini-progress"><i style={{ width: lesson.completed ? "100%" : "66%" }} /></div><button className="primary" onClick={() => onComplete(lesson.id)}>{lesson.completed ? "✓ Đã hoàn thành" : "Đánh dấu hoàn thành"}</button><button className="secondary" onClick={onQuiz}>Làm quiz bài học →</button></div></aside></article></>;
}

function FlashcardView({ cards, current, flipped, onFlip, onMove, onMaster }: { cards: Flashcard[]; current: number; flipped: boolean; onFlip: () => void; onMove: (n: number) => void; onMaster: (m: boolean) => void }) {
  const card = cards[current];
  return <><PageHeading eyebrow="ÔN TẬP NGẮT QUÃNG" title="Flashcard hôm nay" copy={`${cards.filter((c) => c.mastered).length}/${cards.length} thẻ đã ghi nhớ · Dao động cơ`} /><div className="flash-layout"><div className="flash-session"><div className="flash-progress"><span>Thẻ {current + 1} / {cards.length}</span><div className="mini-progress"><i style={{ width: `${((current + 1) / cards.length) * 100}%` }} /></div></div><button className={`flashcard ${flipped ? "flipped" : ""}`} onClick={onFlip}><span className="eyebrow">{flipped ? "ĐÁP ÁN" : "CÂU HỎI"}</span><strong>{flipped ? card.back : card.front}</strong><small>{flipped ? "Nhấn để xem lại câu hỏi" : "Nhấn vào thẻ để lật"}</small></button><div className="flash-actions"><button className="hard" onClick={() => { onMaster(false); onMove(1); }}>Chưa nhớ</button><button className="nav-card" onClick={() => onMove(-1)}>←</button><button className="nav-card" onClick={() => onMove(1)}>→</button><button className="easy" onClick={() => { onMaster(true); onMove(1); }}>Đã nhớ</button></div></div><aside className="memory-panel"><span className="eyebrow">PHIÊN HỌC</span><h3>Tiến độ ghi nhớ</h3><div className="memory-stat"><strong>{Math.round((cards.filter((c) => c.mastered).length / cards.length) * 100)}%</strong><span>đã thuộc</span></div><div className="legend"><span><i className="green" />Đã nhớ <b>{cards.filter((c) => c.mastered).length}</b></span><span><i className="orange" />Cần ôn lại <b>{cards.filter((c) => !c.mastered).length}</b></span></div><p>Những thẻ khó sẽ được đưa vào phiên ôn tiếp theo.</p></aside></div></>;
}

function QuizView({ questions, answers, submitted, score, onAnswer, onSubmit, onReset }: { questions: Question[]; answers: number[]; submitted: boolean; score: number; onAnswer: (i: number, a: number) => void; onSubmit: () => void; onReset: () => void }) {
  if (submitted) return <><PageHeading eyebrow="KẾT QUẢ BÀI LUYỆN" title={`${score}/${questions.length} câu chính xác`} copy={score === questions.length ? "Xuất sắc! Bạn đã nắm rất chắc chủ đề này." : "Hãy xem lời giải và ôn lại phần kiến thức còn nhầm lẫn."} /><div className="result-summary"><div className="score-ring"><strong>{Math.round((score / questions.length) * 100)}</strong><span>điểm</span></div><div><span className="eyebrow">PHÂN TÍCH NHANH</span><h2>{score >= 2 ? "Bạn đang đi đúng hướng" : "Cần củng cố nền tảng"}</h2><p>Chủ đề cần xem lại: cơ năng và các đại lượng tại vị trí cân bằng.</p><button className="primary" onClick={onReset}>Làm lại bài</button></div></div><div className="review-list">{questions.map((q, i) => { const correct = answers[i] === q.answer; return <article className={`review-card ${correct ? "correct" : "wrong"}`} key={q.id}><div className="review-status">{correct ? "✓" : "×"}</div><div><span className="eyebrow">CÂU {i + 1}</span><h3>{q.prompt}</h3><p>Bạn chọn: <strong>{q.options[answers[i]] ?? "Chưa trả lời"}</strong></p>{!correct && <p>Đáp án đúng: <strong>{q.options[q.answer]}</strong></p>}<div className="explanation"><strong>Giải thích</strong><p>{q.explanation}</p></div></div></article>; })}</div></>;
  return <><PageHeading eyebrow="BÀI LUYỆN NHANH" title="Quiz: Dao động điều hòa" copy={`${questions.length} câu · Không giới hạn thời gian · Có lời giải chi tiết`} /><div className="quiz-shell"><div className="quiz-questions">{questions.map((q, i) => <article className="question-card" key={q.id}><span className="eyebrow">CÂU {i + 1} / {questions.length}</span><h2>{q.prompt}</h2><div className="options">{q.options.map((option, j) => <label className={answers[i] === j ? "selected" : ""} key={option}><input type="radio" name={`q-${i}`} checked={answers[i] === j} onChange={() => onAnswer(i, j)} /><span>{String.fromCharCode(65 + j)}</span>{option}</label>)}</div></article>)}</div><aside className="quiz-sidebar"><span className="eyebrow">TIẾN ĐỘ</span><h3>{answers.filter((a) => a !== undefined).length}/{questions.length} đã trả lời</h3><div className="question-dots">{questions.map((_, i) => <i className={answers[i] !== undefined ? "answered" : ""} key={i}>{i + 1}</i>)}</div><button className="primary" disabled={answers.filter((a) => a !== undefined).length !== questions.length} onClick={onSubmit}>Nộp bài</button><small>Bạn cần trả lời tất cả câu hỏi trước khi nộp.</small></aside></div></>;
}

function AdminDashboard({ data, onOpen, onNavigate }: { data: AppData; onOpen: (m: ModalType) => void; onNavigate: (v: View) => void }) {
  const contentCount = data.documents.length + data.courses.reduce((sum, course) => sum + course.chapters.reduce((count, chapter) => count + chapter.lessons.length, 0), 0);
  const stats = [[String(data.users?.filter((user) => user.role === "learner").length ?? 0), "Học viên đang học", "Dữ liệu xác thực", "purple"], ["74%", "Tỷ lệ hoàn thành", "Theo tiến độ", "green"], ["8.1", "Điểm quiz trung bình", "Từ lịch sử bài làm", "orange"], [String(contentCount), "Tài liệu & bài học", "Đã lưu trong hệ thống", "blue"]];
  return <><PageHeading eyebrow="TRUNG TÂM QUẢN TRỊ" title="Tổng quan học tập" copy="Theo dõi hiệu quả nội dung và giúp học viên tiến bộ đúng lúc." action={<button className="primary" onClick={() => onOpen("lesson")}>＋ Tạo nội dung</button>} /><div className="stat-grid">{stats.map(([value, label, trend, tone]) => <article className="stat-card" key={label}><span className={`stat-icon ${tone}`}>{label === "Học viên đang học" ? "♙" : label === "Tỷ lệ hoàn thành" ? "✓" : label === "Điểm quiz trung bình" ? "↗" : "▤"}</span><div><strong>{value}</strong><span>{label}</span><small>{trend}</small></div></article>)}</div><div className="admin-grid"><section className="panel"><div className="panel-title"><div><span className="eyebrow">HIỆU SUẤT 7 NGÀY</span><h2>Hoạt động học tập</h2></div><button className="text-button" onClick={() => onNavigate("analytics")}>Xem báo cáo →</button></div><div className="chart"><div className="chart-y"><span>120</span><span>80</span><span>40</span><span>0</span></div>{[48, 65, 56, 84, 72, 96, 78].map((h, i) => <div className="bar-wrap" key={i}><div className="bar" style={{ height: `${h}%` }}><i /></div><span>{["T2", "T3", "T4", "T5", "T6", "T7", "CN"][i]}</span></div>)}</div></section><section className="panel quick-panel"><div className="panel-title"><div><span className="eyebrow">THAO TÁC NHANH</span><h2>Tạo mới</h2></div></div><div className="quick-grid"><button onClick={() => onOpen("lesson")}><i className="purple">＋</i><span><strong>Bài học</strong><small>Soạn nội dung mới</small></span></button><button onClick={() => onOpen("upload")}><i className="blue">⇧</i><span><strong>Tài liệu PDF</strong><small>Tải lên thư viện</small></span></button><button onClick={() => onOpen("quiz")}><i className="green">✓</i><span><strong>Quiz</strong><small>Tạo câu hỏi</small></span></button><button onClick={() => onOpen("flashcard")}><i className="orange">◇</i><span><strong>Flashcard</strong><small>Tạo thẻ ghi nhớ</small></span></button></div></section></div><section className="panel"><div className="panel-title"><div><span className="eyebrow">NỘI DUNG CẦN CHÚ Ý</span><h2>Hiệu quả theo khóa học</h2></div><button className="text-button" onClick={() => onNavigate("content")}>Quản lý nội dung →</button></div><div className="admin-course-table"><div className="table-head"><span>KHÓA HỌC</span><span>HỌC VIÊN</span><span>HOÀN THÀNH</span><span>ĐIỂM TB</span><span></span></div>{data.courses.map((course, i) => <div className="table-row" key={course.id}><span className="course-cell"><i style={{ background: course.color }}>{course.code.slice(0, 2)}</i><span><strong>{course.title}</strong><small>{course.chapters.length} chương</small></span></span><span>{course.students}</span><span><b>{[74, 61, 48][i]}%</b><small className="table-progress"><i style={{ width: `${[74, 61, 48][i]}%` }} /></small></span><span><strong>{[8.4, 7.8, 8.1][i]}</strong></span><button>•••</button></div>)}</div></section></>;
}

function ContentView({ data, onOpen, onAction }: { data: AppData; onOpen: (m: ModalType) => void; onAction: (method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>) => Promise<boolean> }) {
  const [editing, setEditing] = useState<{ entity: "course" | "chapter" | "lesson"; id: number; title: string } | null>(null);
  const [editTitle, setEditTitle] = useState("");
  function beginEdit(entity: "course" | "chapter" | "lesson", id: number | undefined, title: string) { if (!id) return; setEditing({ entity, id, title }); setEditTitle(title); }
  async function remove(entity: "course" | "chapter" | "lesson", id: number | undefined, title: string) { if (!id || !window.confirm(`Xóa “${title}” và toàn bộ nội dung bên trong?`)) return; await onAction("DELETE", { entity, id }); }
  return <>
    <PageHeading eyebrow="QUẢN LÝ HỌC LIỆU" title="Nội dung khóa học" copy="Chỉnh sửa, xuất bản và sắp xếp cấu trúc học tập ngay tại một nơi." action={<div className="heading-actions"><button className="secondary" onClick={() => onOpen("upload")}>⇧ Tải PDF</button><button className="primary" onClick={() => onOpen("course")}>＋ Khóa học</button></div>} />
    <div className="content-layout"><section className="panel content-manager"><div className="panel-title"><div><span className="eyebrow">CẤU TRÚC NỘI DUNG</span><h2>{data.courses.length} khóa học</h2></div><button className="text-button" onClick={() => onOpen("chapter")}>＋ Thêm chương</button></div>
      {data.courses.map((course, courseIndex) => <div className="managed-course" key={course.id}>
        <div className="managed-course-head"><span className="course-monogram" style={{ background: course.color }}>{course.code.slice(0, 2)}</span><div><strong>{course.title}</strong><small>{course.code} · {course.chapters.length} chương</small></div><b className={course.status === "published" ? "published" : "draft"}>{course.status === "published" ? "Đã xuất bản" : "Bản nháp"}</b><div className="row-actions"><button aria-label="Đưa khóa học lên" disabled={courseIndex === 0} onClick={() => void onAction("PATCH", { entity: "course", id: course.id, direction: "up" })}>↑</button><button aria-label="Đưa khóa học xuống" disabled={courseIndex === data.courses.length - 1} onClick={() => void onAction("PATCH", { entity: "course", id: course.id, direction: "down" })}>↓</button><button onClick={() => beginEdit("course", course.id, course.title)}>Sửa</button><button onClick={() => void onAction("PATCH", { entity: "course", id: course.id, status: course.status === "published" ? "draft" : "published" })}>{course.status === "published" ? "Ẩn" : "Xuất bản"}</button><button className="danger" onClick={() => void remove("course", course.id, course.title)}>Xóa</button></div></div>
        {course.chapters.map((chapter, chapterIndex) => <div className="managed-chapter" key={chapter.id ?? chapter.title}><div className="chapter-title"><span>{String(chapterIndex + 1).padStart(2, "0")}</span><strong>{chapter.title}</strong><small>{chapter.lessons.length} bài</small><div className="row-actions"><button disabled={chapterIndex === 0} onClick={() => void onAction("PATCH", { entity: "chapter", id: chapter.id, direction: "up" })}>↑</button><button disabled={chapterIndex === course.chapters.length - 1} onClick={() => void onAction("PATCH", { entity: "chapter", id: chapter.id, direction: "down" })}>↓</button><button onClick={() => beginEdit("chapter", chapter.id, chapter.title)}>Sửa</button><button className="danger" onClick={() => void remove("chapter", chapter.id, chapter.title)}>Xóa</button></div></div>
          {chapter.lessons.map((lesson, lessonIndex) => <div className="admin-lesson" key={lesson.id}><span>▤</span><div><strong>{lesson.title}</strong><small>{lesson.duration} · {lesson.summary}</small></div><b className={lesson.status === "published" ? "published" : "draft"}>{lesson.status === "published" ? "Đã xuất bản" : "Bản nháp"}</b><div className="row-actions"><button disabled={lessonIndex === 0} onClick={() => void onAction("PATCH", { entity: "lesson", id: lesson.id, direction: "up" })}>↑</button><button disabled={lessonIndex === chapter.lessons.length - 1} onClick={() => void onAction("PATCH", { entity: "lesson", id: lesson.id, direction: "down" })}>↓</button><button onClick={() => beginEdit("lesson", lesson.id, lesson.title)}>Sửa</button><button onClick={() => void onAction("PATCH", { entity: "lesson", id: lesson.id, status: lesson.status === "published" ? "draft" : "published" })}>{lesson.status === "published" ? "Ẩn" : "Xuất bản"}</button><button className="danger" onClick={() => void remove("lesson", lesson.id, lesson.title)}>Xóa</button></div></div>)}
        </div>)}
        <button className="add-row" onClick={() => onOpen("lesson")}>＋ Thêm bài học mới</button>
      </div>)}</section>
      <aside className="panel document-panel"><div className="panel-title"><div><span className="eyebrow">THƯ VIỆN</span><h2>Tài liệu PDF</h2></div></div>{data.documents.length ? data.documents.map((doc) => <div className="document-row" key={doc.id}><span>PDF</span><div><strong>{doc.name}</strong><small>{formatBytes(doc.size)} · {doc.createdAt}</small></div></div>) : <div className="empty-state">Chưa có tài liệu nào.</div>}<button className="full-button" onClick={() => onOpen("upload")}>Tải tài liệu mới</button></aside>
    </div>
    {editing && <div className="modal-backdrop"><form className="modal compact-modal" onSubmit={(event) => { event.preventDefault(); void onAction("PATCH", { entity: editing.entity, id: editing.id, title: editTitle }).then(() => setEditing(null)); }}><div className="modal-head"><div><span className="eyebrow">CHỈNH SỬA NỘI DUNG</span><h2>Đổi tiêu đề</h2></div><button type="button" onClick={() => setEditing(null)}>×</button></div><label>Tiêu đề<input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} required autoFocus /></label><div className="modal-actions"><button type="button" className="secondary" onClick={() => setEditing(null)}>Hủy</button><button className="primary">Lưu thay đổi</button></div></form></div>}
  </>;
}

function LearnersView({ users, onRoleChange }: { users: ManagedUser[]; onRoleChange: (id: string, role: Role) => void }) {
  return <><PageHeading eyebrow="QUẢN LÝ TÀI KHOẢN" title="Người dùng và vai trò" copy="Mỗi tài khoản có dữ liệu học tập riêng; quyền quản trị được kiểm tra tại máy chủ." /><section className="panel learner-table"><div className="table-toolbar"><div className="topbar-search"><span>⌕</span><input placeholder="Tìm theo tên hoặc email..." /></div><span className="user-count">{users.length} tài khoản</span></div><div className="table-head"><span>NGƯỜI DÙNG</span><span>VAI TRÒ</span><span>NGÀY THAM GIA</span><span>TRẠNG THÁI</span><span></span></div>{users.map((user) => <div className="table-row" key={user.id}><span className="course-cell"><i className="learner-avatar">{user.displayName.slice(0, 1).toUpperCase()}</i><span><strong>{user.displayName}</strong><small>{user.email}</small></span></span><span><select className="role-select" value={user.role} onChange={(event) => onRoleChange(user.id, event.target.value as Role)}><option value="learner">Learner</option><option value="admin">Admin</option></select></span><span>{new Date(user.createdAt).toLocaleDateString("vi-VN")}</span><span><b className="active-status">Đã xác thực</b></span><span></span></div>)}{!users.length && <div className="empty-state">Chưa có tài khoản nào được ghi nhận.</div>}</section></>;
}

function AdminModal({ type, data, onClose, onCreate, onUploaded, headers }: { type: Exclude<ModalType, null>; data: AppData; onClose: () => void; onCreate: (body: Record<string, unknown>) => Promise<boolean>; onUploaded: () => void; headers: Record<string, string> }) {
  const [uploading, setUploading] = useState(false);
  const labels = { course: "Tạo khóa học", chapter: "Thêm chương", lesson: "Tạo bài học", flashcard: "Tạo flashcard", quiz: "Tạo câu hỏi quiz", upload: "Tải tài liệu PDF" };
  const chapters = data.courses.flatMap((course) => course.chapters.map((chapter) => ({ ...chapter, courseTitle: course.title })));
  const lessons = chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ ...lesson, chapterTitle: chapter.title })));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (type === "upload") {
      const file = form.get("file") as File; if (!file?.name) return;
      setUploading(true); const uploadHeaders = { ...headers }; delete uploadHeaders["content-type"];
      const body = new FormData(); body.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", headers: uploadHeaders, body });
      setUploading(false); if (response.ok) onUploaded(); onClose(); return;
    }
    const title = String(form.get("title") || "Nội dung mới");
    const common = type === "course" ? { entity: "course", code: String(form.get("code")), title, description: String(form.get("description") || "") }
      : type === "chapter" ? { entity: "chapter", courseId: Number(form.get("courseId")), title }
      : type === "lesson" ? { entity: "lesson", chapterId: Number(form.get("chapterId")), title, summary: String(form.get("description") || ""), durationMinutes: Number(form.get("duration") || 15) }
      : type === "flashcard" ? { entity: "flashcard", lessonId: Number(form.get("lessonId")), front: title, back: String(form.get("answer")) }
      : { entity: "quiz", lessonId: Number(form.get("lessonId")), prompt: title, options: ["A", "B", "C", "D"].map((key) => String(form.get(`option${key}`))), answer: Number(form.get("correct")), explanation: String(form.get("explanation") || "") };
    if (await onCreate(common)) onClose();
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="modal" onSubmit={submit}><div className="modal-head"><div><span className="eyebrow">STUDYFLOW ADMIN · V1.1</span><h2>{labels[type]}</h2></div><button type="button" onClick={onClose}>×</button></div>{type === "upload" ? <label className="upload-zone"><input type="file" name="file" accept="application/pdf" required /><span>⇧</span><strong>Chọn hoặc kéo thả tệp PDF</strong><small>Tối đa 20 MB · Chỉ định dạng PDF</small></label> : <>
      {type === "course" && <label>Mã khóa học<input name="code" placeholder="Ví dụ: TOAN12" required /></label>}
      {type === "chapter" && <label>Thuộc khóa học<select name="courseId">{data.courses.map((course) => <option value={course.id} key={course.id}>{course.title}</option>)}</select></label>}
      {(type === "lesson") && <label>Thuộc chương<select name="chapterId">{chapters.map((chapter) => <option value={chapter.id} key={chapter.id}>{chapter.courseTitle} · {chapter.title}</option>)}</select></label>}
      {(type === "flashcard" || type === "quiz") && <label>Thuộc bài học<select name="lessonId">{lessons.map((lesson) => <option value={lesson.id} key={lesson.id}>{lesson.chapterTitle} · {lesson.title}</option>)}</select></label>}
      <label>{type === "flashcard" ? "Mặt trước / Câu hỏi" : type === "quiz" ? "Nội dung câu hỏi" : "Tiêu đề"}<input name="title" placeholder="Nhập nội dung..." required /></label>
      {type === "flashcard" && <label>Mặt sau / Đáp án<textarea name="answer" required /></label>}
      {type === "quiz" && <div className="option-fields">{["A", "B", "C", "D"].map((label) => <label key={label}>Đáp án {label}<input name={`option${label}`} required /></label>)}<label>Đáp án đúng<select name="correct"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label><label>Lời giải<textarea name="explanation" /></label></div>}
      {(type === "course" || type === "lesson") && <label>Mô tả ngắn<textarea name="description" placeholder="Mục tiêu hoặc nội dung chính..." /></label>}
      {type === "lesson" && <label>Thời lượng (phút)<input name="duration" type="number" min="1" defaultValue="20" /></label>}
    </>}<div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Hủy</button><button className="primary" disabled={uploading}>{uploading ? "Đang tải..." : "Lưu và hoàn tất"}</button></div></form></div>;
}

function LegacyContentView({ data, onOpen }: { data: AppData; onOpen: (m: ModalType) => void }) {
  return <><PageHeading eyebrow="QUẢN LÝ HỌC LIỆU" title="Nội dung khóa học" copy="Tổ chức môn học, chương, bài học và tài liệu trong một nơi." action={<div className="heading-actions"><button className="secondary" onClick={() => onOpen("upload")}>⇧ Tải PDF</button><button className="primary" onClick={() => onOpen("course")}>＋ Khóa học</button></div>} /><div className="content-layout"><section className="panel"><div className="panel-title"><div><span className="eyebrow">CẤU TRÚC KHÓA HỌC</span><h2>{data.courses[0].title}</h2></div><button className="text-button" onClick={() => onOpen("chapter")}>＋ Thêm chương</button></div><div className="chapter-list">{data.courses[0].chapters.map((chapter, ci) => <div className="chapter" key={chapter.title}><div className="chapter-title"><span>{String(ci + 1).padStart(2, "0")}</span><strong>{chapter.title}</strong><small>{chapter.lessons.length} bài</small></div>{chapter.lessons.map((lesson) => <div className="admin-lesson" key={lesson.id}><span>▤</span><div><strong>{lesson.title}</strong><small>{lesson.duration} · {lesson.summary}</small></div><b className={lesson.completed ? "published" : "draft"}>{lesson.completed ? "Đã xuất bản" : "Bản nháp"}</b><button>•••</button></div>)}</div>)}</div><button className="add-row" onClick={() => onOpen("lesson")}>＋ Thêm bài học mới</button></section><aside className="panel document-panel"><div className="panel-title"><div><span className="eyebrow">THƯ VIỆN</span><h2>Tài liệu PDF</h2></div></div>{data.documents.map((doc) => <div className="document-row" key={doc.id}><span>PDF</span><div><strong>{doc.name}</strong><small>{formatBytes(doc.size)} · {doc.createdAt}</small></div><button>•••</button></div>)}<button className="full-button" onClick={() => onOpen("upload")}>Tải tài liệu mới</button></aside></div></>;
}

function LegacyLearnersView() {
  const learners = [["Minh Ngọc", "ngoc@example.com", "82%", "8.7", "4 ngày"], ["Hoàng Nam", "nam@example.com", "74%", "8.1", "7 ngày"], ["Thu Hà", "ha@example.com", "61%", "7.6", "2 ngày"], ["Gia Huy", "huy@example.com", "43%", "6.8", "Hôm qua"], ["Bảo Anh", "anh@example.com", "88%", "9.2", "12 ngày"]];
  return <><PageHeading eyebrow="QUẢN LÝ HỌC VIÊN" title="Học viên" copy="Theo dõi tiến độ và nhận diện những người cần được hỗ trợ." action={<button className="primary">＋ Mời học viên</button>} /><section className="panel learner-table"><div className="table-toolbar"><div className="topbar-search"><span>⌕</span><input placeholder="Tìm học viên..." /></div><button className="secondary">Lọc theo tiến độ</button></div><div className="table-head"><span>HỌC VIÊN</span><span>TIẾN ĐỘ</span><span>ĐIỂM TB</span><span>CHUỖI HỌC</span><span>TRẠNG THÁI</span></div>{learners.map((l, i) => <div className="table-row" key={l[1]}><span className="course-cell"><i className="learner-avatar">{l[0].split(" ").slice(-1)[0][0]}</i><span><strong>{l[0]}</strong><small>{l[1]}</small></span></span><span><strong>{l[2]}</strong><small className="table-progress"><i style={{ width: l[2] }} /></small></span><span><strong>{l[3]}</strong></span><span>{l[4]}</span><span><b className={i === 3 ? "at-risk" : "active-status"}>{i === 3 ? "Cần hỗ trợ" : "Đang học"}</b></span></div>)}</section></>;
}

function AnalyticsView() {
  return <><PageHeading eyebrow="PHÂN TÍCH HỌC TẬP" title="Báo cáo hiệu quả" copy="Dữ liệu giúp bạn cải thiện nội dung và hỗ trợ đúng chủ đề học viên còn yếu." /><div className="analytics-grid"><section className="panel wide-chart"><span className="eyebrow">TỶ LỆ HOÀN THÀNH · 8 TUẦN</span><h2>Xu hướng tiến độ</h2><div className="line-chart"><i style={{ height: "38%" }} /><i style={{ height: "48%" }} /><i style={{ height: "45%" }} /><i style={{ height: "61%" }} /><i style={{ height: "68%" }} /><i style={{ height: "72%" }} /><i style={{ height: "79%" }} /><i style={{ height: "86%" }} /></div></section><section className="panel"><span className="eyebrow">CHỦ ĐỀ CẦN CỦNG CỐ</span><h2>Câu hỏi sai nhiều nhất</h2><div className="weak-topics"><div><span>Cơ năng dao động</span><strong>46% sai</strong></div><div><span>Giao thoa sóng</span><strong>39% sai</strong></div><div><span>Chu kỳ con lắc</span><strong>31% sai</strong></div></div></section></div><section className="insight-banner admin-insight"><span className="insight-icon">!</span><div><span className="eyebrow">ĐỀ XUẤT TỪ DỮ LIỆU</span><h3>Hãy bổ sung ví dụ cho bài “Cơ năng dao động”</h3><p>46% học viên trả lời sai nhóm câu hỏi này — cao hơn 17% so với mức trung bình khóa học.</p></div><button>Tạo nội dung bổ sung →</button></section></>;
}

function LegacyAdminModal({ type, data, onClose, onChange }: { type: Exclude<ModalType, null>; data: AppData; onClose: () => void; onChange: (d: AppData | ((d: AppData) => AppData)) => void }) {
  const [uploading, setUploading] = useState(false);
  const labels = { course: "Tạo khóa học", chapter: "Thêm chương", lesson: "Tạo bài học", flashcard: "Tạo flashcard", quiz: "Tạo câu hỏi quiz", upload: "Tải tài liệu PDF" };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (type === "upload") {
      const file = form.get("file") as File;
      if (!file?.name) return;
      setUploading(true);
      try {
        const body = new FormData(); body.append("file", file);
        const response = await fetch("/api/upload", { method: "POST", body });
        const result = response.ok ? await response.json() : { id: crypto.randomUUID(), name: file.name, size: file.size, createdAt: new Date().toLocaleDateString("vi-VN") };
        onChange((d) => ({ ...d, documents: [...d.documents, result] }));
      } finally { setUploading(false); onClose(); }
      return;
    }
    const title = String(form.get("title") || "Nội dung mới");
    if (type === "course") onChange((d) => ({ ...d, courses: [...d.courses, { id: Date.now(), code: String(form.get("code") || "NEW"), title, description: String(form.get("description") || "Khóa học mới"), color: "#4476d9", progress: 0, students: 0, chapters: [] }] }));
    if (type === "chapter") onChange((d) => ({ ...d, courses: d.courses.map((c, i) => i === 0 ? { ...c, chapters: [...c.chapters, { title, lessons: [] }] } : c) }));
    if (type === "lesson") onChange((d) => ({ ...d, courses: d.courses.map((c, i) => i === 0 ? { ...c, chapters: c.chapters.map((ch, j) => j === 0 ? { ...ch, lessons: [...ch.lessons, { id: Date.now(), title, duration: String(form.get("duration") || "15 phút"), completed: false, summary: String(form.get("description") || "Nội dung đang được biên soạn.") }] } : ch) } : c) }));
    if (type === "flashcard") onChange((d) => ({ ...d, flashcards: [...d.flashcards, { id: Date.now(), front: title, back: String(form.get("answer") || "Đáp án"), mastered: false }] }));
    if (type === "quiz") { const options = ["optionA", "optionB", "optionC", "optionD"].map((k) => String(form.get(k) || "")); onChange((d) => ({ ...d, questions: [...d.questions, { id: Date.now(), prompt: title, options, answer: Number(form.get("correct") || 0), explanation: String(form.get("explanation") || "Xem lại kiến thức liên quan trong bài học.") }] })); }
    onClose();
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><form className="modal" onSubmit={submit}><div className="modal-head"><div><span className="eyebrow">STUDYFLOW ADMIN</span><h2>{labels[type]}</h2></div><button type="button" onClick={onClose}>×</button></div>{type === "upload" ? <><label className="upload-zone"><input type="file" name="file" accept="application/pdf" required /><span>⇧</span><strong>Chọn hoặc kéo thả tệp PDF</strong><small>Tối đa 20 MB · Chỉ định dạng PDF</small></label><label>Thuộc khóa học<select name="course">{data.courses.map((c) => <option key={c.id}>{c.title}</option>)}</select></label></> : <>{type === "course" && <label>Mã khóa học<input name="code" placeholder="Ví dụ: TOAN12" required /></label>}<label>{type === "flashcard" ? "Mặt trước / Câu hỏi" : type === "quiz" ? "Nội dung câu hỏi" : "Tiêu đề"}<input name="title" placeholder="Nhập nội dung..." required /></label>{type === "flashcard" && <label>Mặt sau / Đáp án<textarea name="answer" required /></label>}{type === "quiz" && <div className="option-fields">{["A", "B", "C", "D"].map((l) => <label key={l}>Đáp án {l}<input name={`option${l}`} required /></label>)}<label>Đáp án đúng<select name="correct"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label><label>Lời giải<textarea name="explanation" /></label></div>}{(type === "course" || type === "lesson") && <label>Mô tả ngắn<textarea name="description" placeholder="Mục tiêu hoặc nội dung chính..." /></label>}{type === "lesson" && <label>Thời lượng<input name="duration" placeholder="20 phút" /></label>}</>}<div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Hủy</button><button className="primary" disabled={uploading}>{uploading ? "Đang tải..." : "Lưu và hoàn tất"}</button></div></form></div>;
}

function formatBytes(bytes: number) { return bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`; }
