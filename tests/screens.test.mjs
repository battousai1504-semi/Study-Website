import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { moduleLoader } from "./helpers/load-module.mjs";

const load = moduleLoader(null, { react: React, "react/jsx-runtime": jsxRuntime });
const render = (path, props) => renderToStaticMarkup(React.createElement(load(path).default, props));
const noop = () => {};
const quiz = (extra = {}) => ({ id: 5, courseId: 3, title: "Chương 1", status: "published", kind: "full", durationMinutes: 0, attemptCount: 0, userAttemptCount: 0, lastScore: null, lastTotal: null, importWarningCount: 2, hasDraft: false, hasStudyProgress: false, updatedAt: "2026-12-20T00:00:00Z", questions: [], ...extra });
const course = (extra = {}) => ({ id: 3, title: "Giải phẫu", description: "", color: "#8b5cf6", sharing: "private", isOwner: true, ownerName: "Lan", sharedCount: 0, isArchived: false, updatedAt: "2026-12-20T00:00:00Z", lastStudiedAt: null, documents: [{ id: "d", courseId: 3, name: "a.pdf", size: 10, createdAt: "2026-12-20T00:00:00Z", isVisibleToLearners: true }], chapters: [], quizzes: [quiz()], ...extra });
const actions = new Proxy({}, { get: () => noop });
const counted = (questionCount = 10, readyCount = 8) => ({ courseId: 3, bankQuestionCount: 10, quizzes: { 5: { questionCount, readyCount }, 6: { questionCount, readyCount } } });
const detail = (value, tab = "quizzes", wrongCount = 0, counts = counted()) => render("app/components/course/CourseDetail.tsx", { course: value, tab, wrongCount, counts, actions });

test("the owner sees study and editing actions; a friend sees only study actions", () => {
  const own = detail(course());
  for (const text of ["Ôn tập", "Làm bài", "Sửa", "Tạo quiz từ PDF", "Tự soạn quiz", "Chỉ mình tôi", "Ngân hàng câu hỏi", "2 câu cần xem lại", "8/10 câu dùng được"]) assert.ok(own.includes(text), text);
  const friend = detail(course({ isOwner: false, sharing: "everyone" }));
  for (const text of ["Ôn tập", "Làm bài", "Lan chia sẻ"]) assert.ok(friend.includes(text), text);
  for (const text of [">Sửa<", ">Xóa<", "Tạo quiz từ PDF", "Ngân hàng", "Lưu trữ", "cần xem lại"]) assert.ok(!friend.includes(text), text);
  assert.ok(!detail(course({ isOwner: false }), "documents").includes("Tải PDF lên"));
  assert.ok(detail(course({ isOwner: false }), "bank").includes("Chương 1"), "a typed bank address falls back to the quiz tab");
});

test("a quiz nobody can take yet leads the owner to the editor and offers no broken study button", () => {
  const none = { ...counted(0, 0), bankQuestionCount: 0 }, empty = { quizzes: [quiz({ importWarningCount: 0 })] };
  const own = detail(course(empty), "quizzes", 0, none);
  assert.ok(own.includes("Soạn câu hỏi")); assert.ok(!own.includes(">Ôn tập<")); assert.ok(!own.includes("Tạo đề luyện tập"));
  assert.ok(detail(course({ ...empty, isOwner: false }), "quizzes", 0, none).includes("Chưa có câu dùng được"));
  const waiting = detail(course(), "quizzes", 0, null);
  assert.ok(waiting.includes(">Ôn tập<")); assert.ok(!waiting.includes("0 câu"), "no wrong number while the counts are loading");
  assert.ok(detail(course(), "quizzes", 60).includes("Ôn lại 40 câu sai"));
});

test("hide/show controls appear only when the course is shared", () => {
  assert.ok(!detail(course()).includes(">Ẩn với bạn học<"));
  const shared = course({ sharing: "everyone", quizzes: [quiz(), quiz({ id: 6, status: "draft" })] });
  assert.ok(detail(shared).includes(">Ẩn với bạn học<")); assert.ok(detail(shared).includes(">Cho bạn học xem<")); assert.ok(detail(shared).includes("Đang ẩn với bạn học"));
});

test("home shows what is left to do and to study, and guides an empty account", () => {
  const props = { user: { id: "u", displayName: "Lan" }, progress: { unfinished: [{ quizId: 5, quizTitle: "Chương 1", courseId: 3, courseTitle: "Giải phẫu", mode: "exam", answeredCount: 3, questionCount: 10, updatedAt: "2026-12-24T00:00:00Z" }], wrongByCourse: [{ courseId: 3, count: 4 }] }, progressError: "", onRetryProgress: noop, onCourse: noop, onCourses: noop, onCreate: noop, onContinue: noop, onRetryWrong: noop, onEdit: noop, onReports: noop, onMembers: noop };
  const busy = render("app/components/home/Home.tsx", { ...props, data: { courses: [course()], questionReportCount: 1, pendingMemberCount: 2 } });
  const words = busy.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"');
  for (const text of ["2 người xin tạo tài khoản", "1 câu bị bạn học báo sai", "2 câu cần xem lại", "xong 3/10 câu", "Câu sai cần ôn lại", "Khóa học gần đây"]) assert.ok(words.includes(text), text);
  const empty = render("app/components/home/Home.tsx", { ...props, data: { courses: [], questionReportCount: 0, pendingMemberCount: 0 } });
  assert.ok(empty.includes("Tạo khóa học")); assert.ok(!empty.includes("Việc cần làm"));
});

test("an AI suggestion says how it differs and is only offered for the text it was asked about", () => {
  const form = { prompt: "1 + 1 = ?", options: ["", "2", "3"], answers: [2], explanation: "", chapterTitle: "" };
  const asked = JSON.stringify({ prompt: "1 + 1 = ?", options: ["2", "3"] }), reply = { correctIndices: [0], explanation: "Một cộng một bằng hai.", model: "m" };
  const show = (props) => render("app/ai-suggestion.tsx", { form, running: false, onAsk: noop, onStop: noop, onUse: noop, onDismiss: noop, ...props }).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const differs = show({ state: { status: "done", asked, reply } });
  assert.match(differs, /AI chọn B , khác đáp án đang chọn \(C\)/); assert.match(differs, /Dùng đáp án và giải thích/);
  const agrees = show({ form: { ...form, answers: [1] }, state: { status: "done", asked, reply } });
  assert.match(agrees, /AI chọn B , giống/); assert.doesNotMatch(agrees, /Dùng đáp án/); assert.match(agrees, /Chỉ lấy giải thích/);
  assert.match(show({ form: { ...form, answers: [] }, state: { status: "done", asked, reply } }), /chưa có đáp án/);
  const stale = show({ form: { ...form, prompt: "1 + 2 = ?" }, state: { status: "done", asked, reply } });
  assert.match(stale, /Nhờ AI lại/); assert.doesNotMatch(stale, /AI chọn/);
  assert.match(show({ state: { status: "error", asked, message: "AI đang quá tải." } }), /AI đang quá tải.*Thử lại/);
  assert.match(show({ state: { status: "solving", asked } }), /AI đang giải.*Dừng/);
});

test("each page has one main area, and icon-only buttons say what they do", async () => {
  const topbar = render("app/components/layout/Topbar.tsx", { theme: "dark", onTheme: noop, onSearch: noop });
  assert.match(topbar, /<button[^>]*search-button[^>]*aria-label="Tìm kiếm"/, "the word is hidden on phones");
  for (const file of ["QuizPlayer", "QuizStudyPlayer"]) assert.doesNotMatch(await readFile(new URL(`../app/components/quiz/${file}.tsx`, import.meta.url), "utf8"), /<main/, `${file} is shown inside the page's own <main>`);
});

test("the screens use one vocabulary: no Admin/Learner labels, and text sizes come from the shared scale", async () => {
  const files = (await readdir(new URL("../app/", import.meta.url), { recursive: true })).filter((file) => /\.(tsx|css)$/.test(file) && !file.includes("flashcard"));
  for (const file of files) {
    const source = await readFile(new URL(`../app/${file}`, import.meta.url), "utf8");
    if (file.endsWith(".css")) { for (const [, size] of source.matchAll(/font-size:\s*([^;}]+)/g)) assert.match(size, /^(var\(--fs-(note|body|item|title|page|number)\)|clamp\(2\.125rem)/, `${file}: ${size}`); }
    else assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\/|\/\/.*|import .*|"\/api[^"]*"/g, ""), />[^<{]*\b(Admin|Learner|Học viên|học viên)\b/, file);
  }
});
