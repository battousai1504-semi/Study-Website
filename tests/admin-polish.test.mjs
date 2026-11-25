import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { d1Fixture } from "./helpers/d1-fixture.mjs";
import { loadModule } from "./helpers/load-module.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("unsaved-guard only asks when edits exist and keeps them when the Admin declines", async () => {
  const guard = await loadModule(new URL("../app/lib/unsaved-guard.ts", import.meta.url));
  const asked = [];
  let answer = false;
  globalThis.window = { confirm: (message) => { asked.push(message); return answer; } };
  try {
    guard.setUnsavedChanges(false);
    assert.equal(guard.confirmDiscardUnsaved(), true);
    assert.equal(asked.length, 0, "No prompt when nothing is unsaved");

    guard.setUnsavedChanges(true);
    assert.equal(guard.confirmDiscardUnsaved(), false);
    assert.equal(guard.hasUnsavedChanges(), true, "Declining keeps the unsaved state");
    assert.equal(asked.length, 1);
    assert.match(asked[0], /chưa lưu/);

    answer = true;
    assert.equal(guard.confirmDiscardUnsaved(), true);
    assert.equal(guard.hasUnsavedChanges(), false, "Accepting clears it so the next navigation is not blocked");
    assert.equal(guard.confirmDiscardUnsaved(), true);
    assert.equal(asked.length, 2);
  } finally { delete globalThis.window; guard.setUnsavedChanges(false); }
});

test("every way out of the quiz editor goes through the unsaved-edit guard", async () => {
  const [editor, app, nav] = await Promise.all([read("../app/quiz-editor.tsx"), read("../app/studyflow-app.tsx"), read("../app/lib/navigation.ts")]);
  assert.match(editor, /addEventListener\("beforeunload"/, "Reload and tab close warn");
  assert.match(editor, /removeEventListener\("beforeunload"/);
  assert.match(editor, /setUnsavedChanges\(dirtyQuestionIds\.size > 0\)/);
  assert.match(editor, /onClick=\{\(\) => \{ if \(confirmDiscardUnsaved\(\)\) onBack\(\); \}\}/, "In-editor Back button asks first");
  assert.match(editor, /useEffect\(\(\) => \(\) => setUnsavedChanges\(false\), \[\]\)/, "Unmount clears the flag");
  assert.match(app, /if \(track && !confirmDiscardUnsaved\(\)\) return;\n    quizRequests\.cancel\(\);/, "navigate() guards sidebar/menu moves");
  assert.match(app, /function openCourse\(course: Course\) \{\n    if \(!confirmDiscardUnsaved\(\)\) return;/);
  assert.match(app, /openQuiz = useCallback\(async \(quizId: number, mode: "play" \| "edit" \| "study", track = true\) => \{\n    if \(track && !confirmDiscardUnsaved\(\)\) return;/);
  assert.match(app, /hasUnsavedChanges\(\) && !confirmDiscardUnsaved\(\)\) \{ window\.history\.pushState\(\{\}, "", getLastRouteHash\(\)/, "Back/Forward restores the URL when declined");
  assert.match(nav, /lastRouteHash = hash/);
});

async function documentFixture(t, user = { id: "admin", role: "admin" }) {
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec(await read("../scripts/local-schema.sql"));
  sqlite.exec(`
    INSERT INTO users(id,email,username,display_name,role,created_at,updated_at) VALUES
      ('admin','a@test.invalid','admin','Admin','admin','',''),('learner','l@test.invalid','learner','Learner','learner','','');
    INSERT INTO courses(id,code,title,created_at,updated_at) VALUES (1,'C1','Course','','');
    INSERT INTO documents(id,course_id,object_key,name,size,content_type,created_at) VALUES
      ('doc-used',1,'k1','Used.pdf',1,'application/pdf',''),('doc-free',1,'k2','Free.pdf',1,'application/pdf','');
    INSERT INTO course_quizzes(id,course_id,title,kind,source_document_id,created_at,updated_at) VALUES
      (1,1,'Imported','full','doc-used','',''),(2,1,'Imported 2','full','doc-used','',''),(3,1,'Practice copy','practice','doc-used','','');
    INSERT INTO course_quiz_attempts(id,user_id,quiz_id,score,total,submitted_at) VALUES ('att','learner',1,1,1,'');
    INSERT INTO question_bank_items(id,course_id,prompt,source_document_id,created_at,updated_at) VALUES (1,1,'Q1','doc-used','',''),(2,1,'Q2','doc-used','',''),(3,1,'Q3',NULL,'','');
  `);
  const { db } = d1Fixture(sqlite);
  const deleted = [];
  const route = await loadModule(new URL("../app/api/upload/route.ts", import.meta.url), {
    requireAdmin: async () => { if (user.role !== "admin") throw new Response(null, { status: 403 }); return { db, user }; },
  }, { "@/db/runtime": { getDocumentBucket: () => ({ delete: async (key) => { deleted.push(key); } }) } });
  const get = (id) => route.GET(new Request(`http://studyflow.test/api/upload${id === undefined ? "" : `?id=${id}`}`));
  return { sqlite, route, get, deleted };
}

test("document impact counts only real quizzes and bank sources that cite the PDF", async (t) => {
  const f = await documentFixture(t);
  const used = await f.get("doc-used");
  assert.equal(used.status, 200);
  assert.deepEqual(await used.json(), { name: "Used.pdf", quizCount: 2, attemptedQuizCount: 1, bankCount: 2 }, "Practice copies are not counted; attempted quizzes are called out");
  assert.deepEqual(await (await f.get("doc-free")).json(), { name: "Free.pdf", quizCount: 0, attemptedQuizCount: 0, bankCount: 0 });
  assert.equal((await f.get("missing")).status, 404);
  assert.equal((await f.get()).status, 400);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM documents").get().n, 2, "Checking impact never deletes");
});

test("document impact is Admin-only and deleting keeps quizzes, bank sources and results", async (t) => {
  const learner = await documentFixture(t, { id: "learner", role: "learner" });
  assert.equal((await learner.get("doc-used")).status, 403, "Learners cannot probe document usage");

  const f = await documentFixture(t);
  const response = await f.route.DELETE(new Request("http://studyflow.test/api/upload", { method: "DELETE", body: JSON.stringify({ id: "doc-used" }) }));
  assert.equal(response.status, 200);
  assert.deepEqual(f.deleted, ["k1"]);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM course_quizzes").get().n, 3, "Quizzes survive");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM course_quiz_attempts").get().n, 1, "Results survive");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM question_bank_items").get().n, 3, "Bank sources survive");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM question_bank_items WHERE source_document_id IS NOT NULL").get().n, 0, "Only the PDF link is cleared, as the dialog warns");
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(), []);
});

test("the delete dialog replaces the bare confirm and warns before the destructive call", async () => {
  const app = await read("../app/studyflow-app.tsx");
  assert.doesNotMatch(app, /confirm\("Xóa tài liệu này\?"\)/);
  const block = app.slice(app.indexOf("onDeleteDocument={async (id) => {"), app.indexOf("onDeleteDocument={async (id) => {") + 2200);
  assert.match(block, /\/api\/upload\?id=/);
  assert.match(block, /hãy ẩn tài liệu thay vì xóa/);
  assert.ok(block.indexOf("setAction") < block.indexOf('mutate("/api/upload", "DELETE"'), "Deletion only runs inside the confirm callback");
});

test("practice builder offers scored or study mode and states the real question count", async () => {
  const [modal, app, detail, css] = await Promise.all([read("../app/practice-quiz-modal.tsx"), read("../app/studyflow-app.tsx"), read("../app/components/course/CourseDetail.tsx"), read("../app/styles/modals.css")]);
  assert.match(modal, /type PracticeMode = "scored" \| "study"/);
  assert.match(modal, /Làm bài có điểm/);
  assert.match(modal, /Ôn tập ngay/);
  assert.match(modal, /durationMinutes: mode === "study" \? 0 :/, "Study mode never sends a timer");
  assert.match(modal, /Math\.min\(Math\.max\(1, requested \|\| 1\), 200, available\)/, "The requested size is clamped to eligible questions");
  assert.match(modal, /chapters\.filter\(\(chapter\) => selectedChapters\.has\(chapter\.id\)\)\.reduce/, "Availability follows the chosen chapters");
  assert.doesNotMatch(modal, /đã phân chương/, "Old wording said chaptered-only, but unchaptered eligible questions count too");
  assert.match(app, /if \(mode === "study"\) \{[\s\S]*?await openQuiz\(quizId, "study"\)/);
  assert.match(detail, /Làm bài có điểm/);
  assert.match(detail, /Ôn tập \(không tính điểm\)/);
  assert.match(css, /\.practice-summary\.limited/);
});
