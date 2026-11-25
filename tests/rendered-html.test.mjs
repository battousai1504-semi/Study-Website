import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

async function readApp() {
  const files = [
    "../app/studyflow-app.tsx",
    "../app/quiz-editor.tsx",
    "../app/flashcard-manager.tsx",
    "../app/flashcard-player.tsx",
    "../app/components/auth/LoginScreen.tsx",
    "../app/components/auth/ChangePasswordScreen.tsx",
    "../app/components/auth/LoadingScreen.tsx",
    "../app/components/admin/AdminHome.tsx",
    "../app/components/admin/AdminCourses.tsx",
    "../app/components/admin/LearnerManager.tsx",
    "../app/components/admin/AdminSettings.tsx",
    "../app/components/course/CourseCard.tsx",
    "../app/components/course/CourseDetail.tsx",
    "../app/components/course/CourseRow.tsx",
    "../app/components/learner/LearnerHome.tsx",
    "../app/components/learner/LearnerCourses.tsx",
    "../app/components/quiz/QuizPlayer.tsx",
    "../app/components/modals/EditorModal.tsx",
    "../app/components/progress/ProgressDashboard.tsx",
    "../app/components/layout/Sidebar.tsx",
    "../app/components/layout/Topbar.tsx",
    "../app/components/ui/Empty.tsx",
  ];
  const contents = await Promise.all(files.map((f) => readFile(new URL(f, import.meta.url), "utf8").catch(() => "")));
  return contents.join("\n");
}

async function readStyles() {
  const files = [
    "../app/globals.css",
    "../app/styles/vars.css",
    "../app/styles/layout.css",
    "../app/styles/components.css",
    "../app/styles/auth.css",
    "../app/styles/admin.css",
    "../app/styles/course.css",
    "../app/styles/quiz.css",
    "../app/styles/dashboard.css",
    "../app/styles/modals.css",
  ];
  const contents = await Promise.all(files.map((f) => readFile(new URL(f, import.meta.url), "utf8").catch(() => "")));
  return contents.join("\n");
}

test("authentication screens preserve React hook order", async () => {
  const { ESLint } = await import("eslint");
  const eslint = new ESLint();
  const results = await eslint.lintFiles([
    fileURLToPath(new URL("../app/studyflow-app.tsx", import.meta.url)),
    fileURLToPath(new URL("../app/components/layout/NavigationShell.tsx", import.meta.url)),
  ]);
  const hookErrors = results.flatMap((result) => result.messages)
    .filter((message) => message.ruleId === "react-hooks/rules-of-hooks");
  assert.deepEqual(hookErrors, [], "All hooks must run before authentication screen returns.");
});

test("StudyFlow exposes the focused Admin and Learner experience", async () => {
  const [page, app, layout, styles] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readApp(),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readStyles(),
  ]);
  assert.match(page, /StudyFlowApp/);
  assert.match(app, /tự mở đúng không gian/);
  assert.match(app, /Liên hệ người quản lý khóa học/);
  assert.match(app, /Tài liệu khóa học/);
  assert.match(app, /QuizPlayer/);
  assert.match(app, /Danh sách câu hỏi/);
  assert.match(app, /Đánh dấu xem lại/);
  assert.match(app, /Bạn vẫn muốn nộp bài/);
  assert.match(app, /Tạo học viên/);
  assert.match(app, /Mật khẩu ngẫu nhiên/);
  assert.match(app, /name="displayName"/);
  assert.doesNotMatch(app, /defaultValue=\{role === "admin"|Username: minhthu|Tài khoản quản trị mặc định/);
  assert.doesNotMatch(app, /FlashcardView|LegacyContentView|role-switch/);
  assert.match(layout, /data-theme="dark"/);
  assert.match(styles, /data-theme="dark"/);
  assert.match(styles, /\.quiz-workspace/);
  assert.match(styles, /\.quiz-question-grid/);
  assert.match(styles, /\.quiz-choice\.selected/);
});

test("authentication and Admin-owned account lifecycle are server protected", async () => {
  const [login, changePassword, passwordCrypto, users, authz, setup, schema] = await Promise.all([
    readFile(new URL("../app/api/auth/login/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/auth/change-password/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/password.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/users/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/authz.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/setup.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
  ]);
  assert.match(authz, /requireAdmin/);
  assert.match(login, /verifyPassword/);
  assert.match(changePassword, /must_change_password = 0/);
  assert.match(passwordCrypto, /const ITERATIONS = 100_000/);
  assert.doesNotMatch(passwordCrypto, /const ITERATIONS = 120_000/);
  assert.match(users, /role, password_hash, password_salt/);
  assert.doesNotMatch(users, /DEFAULT_LEARNER_PASSWORD/);
  assert.match(users, /temporaryPassword/);
  assert.match(users, /validName/);
  assert.match(users, /created_at, updated_at/);
  assert.doesNotMatch(users, /body\.password/);
  assert.match(passwordCrypto, /difference |=/);
  assert.match(setup, /CREATE TABLE IF NOT EXISTS users/);
  assert.match(setup, /password_hash TEXT/);
  assert.match(schema, /mustChangePassword/);
});

test("course documents, question bank and quizzes use D1 and R2 through real routes", async () => {
  const [
    bootstrap, content, upload, documents, attempts, imports,
    quizzes, practice, access, schema, accessMigration, dedupeMigration, hosting,
  ] = await Promise.all([
    readFile(new URL("../app/api/bootstrap/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/content/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/upload/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/documents/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/quiz-attempts/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/quiz-imports/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/quizzes/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/learner/practice-quizzes/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/course-access/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/0006_stormy_katie_power.sql", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/0007_daily_stone_men.sql", import.meta.url), "utf8"),
    readFile(new URL("../.openai/hosting.json", import.meta.url), "utf8"),
  ]);
  const editor = await readFile(new URL("../app/quiz-editor.tsx", import.meta.url), "utf8");
  assert.match(content, /courses/);
  assert.match(content, /course_quizzes/);
  assert.match(content, /question_bank_items/);
  assert.match(upload, /getDocumentBucket/);
  assert.match(upload, /isVisibleToLearners/);
  assert.match(documents, /isVisibleToLearners/);
  assert.match(documents, /getDocumentBucket/);
  assert.match(documents, /cache-control/);
  assert.match(attempts, /course_quiz_attempts/);
  assert.match(attempts, /course_quiz_responses/);
  assert.match(imports, /quiz_import_jobs/);
  assert.match(quizzes, /course_questions/);
  assert.match(quizzes, /course_answer_options/);
  assert.match(practice, /RANDOM\(\)/);
  assert.match(practice, /kind.*practice/);
  assert.match(access, /enrollments/);
  assert.match(access, /expires_at/);
  assert.match(bootstrap, /accessExpiresAt/);
  assert.match(bootstrap, /q\.is_archived = 0/);
  assert.match(bootstrap, /creator\.username AS creatorUsername/);
  assert.match(schema, /questionBankItems/);
  assert.match(schema, /chapterId/);
  assert.match(schema, /isVisibleToLearners/);
  assert.match(schema, /expiresAt/);
  assert.match(schema, /isArchived/);
  assert.match(accessMigration, /INSERT OR IGNORE INTO `enrollments`/);
  assert.match(dedupeMigration, /DELETE FROM `question_bank_items`/);
  assert.match(dedupeMigration, /SET `bank_question_id` = NULL/);
  assert.match(dedupeMigration, /SET `is_archived` = 1/);
  assert.match(editor, /Quiz đã có bài làm/);
  assert.match(editor, /status === "published"/);
  assert.match(hosting, /"d1": "DB"/);
  assert.match(hosting, /"r2": "DOCUMENTS"/);
});

test("learner quiz list identifies Admin and learner creators", async () => {
  const [app, importer] = await Promise.all([
    readApp(),
    readFile(new URL("../app/quiz-import-modal.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(app, /Quiz tạo bởi Admin/);
  assert.match(app, /Quiz tạo bởi @\$\{quiz\.creatorUsername/);
  assert.match(importer, /Phân tích PDF/);
  assert.match(importer, /Tạo quiz nháp & duyệt câu hỏi/);
});

test("quiz review supports dynamic answer choices without ineffective move controls", async () => {
  const editor = await readFile(new URL("../app/quiz-editor.tsx", import.meta.url), "utf8");
  assert.match(editor, /Thêm câu trả lời/);
  assert.match(editor, /Math\.min\(8, optionCount \+ 1\)/);
  assert.doesNotMatch(editor, /↑ Lên|↓ Xuống/);
});

test("document visibility uses a persistent switch and learner question navigation preserves scroll", async () => {
  const [app, learnerPlayers] = await Promise.all([
    readApp(),
    Promise.all(["QuizPlayer", "QuizStudyPlayer"].map((name) => readFile(new URL(`../app/components/quiz/${name}.tsx`, import.meta.url), "utf8"))),
  ]);
  assert.match(app, /document-visibility-check|document-visibility-switch/);
  // Opening an Admin editor may reset the page; moving between learner
  // questions must not force the reading position back to the top.
  for (const player of learnerPlayers) assert.doesNotMatch(player, /window\.scrollTo/);
});

test("learners archive their practice quizzes and failed empty quizzes are cleaned safely", async () => {
  const [app, practice] = await Promise.all([
    readApp(),
    readFile(new URL("../app/api/learner/practice-quizzes/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(app, /onDeletePracticeQuiz/);
  assert.match(app, /quiz\.kind === "practice"/);
  assert.match(app, /quiz-delete-button/);
  assert.match(practice, /export async function DELETE/);
  assert.match(practice, /kind = 'practice' AND created_by = \?/);
  assert.match(practice, /UPDATE course_quizzes SET is_archived = 1/);
  assert.match(practice, /DELETE FROM course_quizzes WHERE id = \? AND kind = 'practice' AND created_by = \?/);
});

test("performance hotfix keeps schema work out of requests and loads quiz details lazily", async () => {
  const [authz, login, bootstrap, quizDetails, app, practice, attempts, importModal] = await Promise.all([
    readFile(new URL("../db/authz.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/auth/login/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/bootstrap/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/quizzes/route.ts", import.meta.url), "utf8"),
    readApp(),
    readFile(new URL("../app/api/learner/practice-quizzes/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/quiz-attempts/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/quiz-import-modal.tsx", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(authz, /prepareDatabase/);
  assert.doesNotMatch(login, /prepareDatabase/);
  assert.doesNotMatch(login, /ensureDefaultAdmin/);
  assert.match(bootstrap, /section === "courses"/);
  assert.match(bootstrap, /questionCount/);
  assert.doesNotMatch(bootstrap, /LEFT JOIN course_answer_options/);
  assert.match(quizDetails, /LEFT JOIN course_answer_options/);
  assert.match(quizDetails, /requireReadyUser/);
  assert.match(app, /\/api\/quizzes\?quizId=/);
  assert.match(app, /refresh\("courses"\)/);
  assert.match(practice, /QUESTION_INSERT_BATCH_SIZE = 40/);
  assert.match(practice, /await db\.batch\(questionBatch\.map/);
  assert.doesNotMatch(practice, /positionCases|idPlaceholders|selectedIds\.flatMap/);
  assert.match(attempts, /await db\.batch\(\[/);
  assert.doesNotMatch(attempts, /SELECT id FROM course_answer_options WHERE question_id/);
  assert.match(importModal, /const batchSize = 40/);
});

test("v1.5 tracks progress, resumes drafts and creates focused wrong-answer quizzes", async () => {
  const [app, styles, schema, setup, migration, drafts, progress, wrongQuestions, attempts, packageJson, localSetup, localSchema] = await Promise.all([
    readApp(),
    readStyles(),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/setup.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/0009_gray_mach_iv.sql", import.meta.url), "utf8"),
    readFile(new URL("../app/api/quiz-drafts/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/progress/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/learner/wrong-questions/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/quiz-attempts/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../scripts/prepare-local-db.mjs", import.meta.url), "utf8"),
    readFile(new URL("../scripts/local-schema.sql", import.meta.url), "utf8"),
  ]);
  assert.match(app, /ProgressDashboard/);
  assert.match(app, /\/api\/progress/);
  assert.match(app, /\/api\/quiz-drafts/);
  assert.match(app, /\/api\/learner\/wrong-questions/);
  assert.match(app, /clientUpdatedAt/);
  assert.match(styles, /\.progress-stat-grid/);
  assert.match(styles, /\.wrong-question-preview/);
  assert.match(schema, /courseQuizDrafts/);
  assert.match(setup, /CREATE TABLE IF NOT EXISTS course_quiz_drafts/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS `course_quiz_drafts`/);
  assert.match(drafts, /ON CONFLICT\(user_id, quiz_id\) DO UPDATE/);
  assert.match(drafts, /submitted_at >= \?/);
  assert.match(progress, /ROW_NUMBER\(\) OVER/);
  assert.match(progress, /wrongQuestionCount/);
  assert.match(wrongQuestions, /Ôn câu sai/);
  assert.match(wrongQuestions, /QUESTION_BATCH_SIZE = 40/);
  assert.match(attempts, /DELETE FROM course_quiz_drafts/);
  assert.ok(attempts.indexOf("DELETE FROM course_quiz_drafts") > attempts.indexOf("await db.batch(["));
  assert.match(packageJson, /"predev": "npm run prepare:local-db"/);
  assert.match(packageJson, /"prestart": "npm run prepare:local-db"/);
  assert.match(localSetup, /d1[\s\S]*execute[\s\S]*--local/);
  assert.match(localSchema, /CREATE TABLE IF NOT EXISTS course_quiz_drafts/);
});

test("no administrator password or default credential is stored in source", async () => {
  const [setup, reset, pkg] = await Promise.all([
    readFile(new URL("../db/setup.ts", import.meta.url), "utf8"),
    readFile(new URL("../scripts/reset-admin.mjs", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(setup, /DEFAULT_ADMIN_PASSWORD|Thu@\d/);
  assert.doesNotMatch(reset, /hashPassword\("/);
  assert.match(setup, /must_change_password,[\s\S]*?VALUES \(\?, \?, \?, \?, 'admin', \?, \?, 1, 1/);
  assert.match(setup, /validatePassword/);
  assert.match(reset, /STUDYFLOW_ADMIN_PASSWORD/);
  const parsed = JSON.parse(pkg);
  assert.equal(parsed.name, "studyflow");
  assert.equal(parsed.dependencies["@cloudflare/workerd-linux-64"], undefined);
  assert.ok(parsed.optionalDependencies["@cloudflare/workerd-linux-64"]);
});

test("local admin reset script hashes passwords compatibly with login verification", async () => {
  const { hashPassword: scriptHash, validatePassword: scriptPolicy } = await import("../scripts/reset-admin.mjs");
  const { verifyPassword, validatePassword } = await loadModule(new URL("../db/password.ts", import.meta.url));
  const { hash, salt } = scriptHash("Sf9!ExamplePass1");
  assert.equal(await verifyPassword("Sf9!ExamplePass1", salt, hash), true);
  assert.equal(await verifyPassword("Sf9!ExamplePass2", salt, hash), false);
  for (const candidate of ["short1A", "alllowercase1", "ALLUPPERCASE1", "NoDigitsHere", "Valid-Passw0rd"]) {
    assert.equal(scriptPolicy(candidate), validatePassword(candidate), candidate);
  }
});
