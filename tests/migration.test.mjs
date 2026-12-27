import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [before, migration, local, remote] = await Promise.all([read("./fixtures/schema-before-0018.sql"), read("../drizzle/0018_ownership_sharing_signup.sql"), read("../scripts/local-schema.sql"), read("../scripts/remote-schema.sql")]);
function old(t) {
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec("PRAGMA foreign_keys = ON"); sqlite.exec(before);
  sqlite.exec(`INSERT INTO users (id, email, username, display_name, role, is_active, created_at, updated_at) VALUES ('chuweb', 'c@t', 'chuweb', 'Chủ', 'admin', 1, '1', ''), ('ban-a', 'a@t', 'ban-a', 'A', 'learner', 1, '2', ''), ('ban-b', 'b@t', 'ban-b', 'B', 'learner', 1, '3', '');
    INSERT INTO courses (id, code, title, status, created_by, created_at, updated_at) VALUES (1, 'C1', 'Đang mở', 'published', 'chuweb', '', ''), (2, 'C2', 'Nháp', 'draft', NULL, '', ''), (3, 'C3', 'Của bạn', 'published', 'ban-a', '', '');
    INSERT INTO enrollments (user_id, course_id, enrolled_at, expires_at) VALUES ('ban-a', 1, 'x', NULL), ('ban-b', 1, 'x', '2020-01-01T00:00:00Z');
    INSERT INTO course_quizzes (id, course_id, title, status, created_at, updated_at) VALUES (1, 1, 'Quiz', 'published', '', '');
    INSERT INTO course_questions (id, quiz_id, prompt, position) VALUES (1, 1, 'Câu', 0);
    INSERT INTO course_answer_options (id, question_id, content, is_correct, position) VALUES (1, 1, 'A', 1, 0), (2, 1, 'B', 0, 1);
    INSERT INTO course_quiz_attempts (id, user_id, quiz_id, score, total, submitted_at) VALUES ('att', 'ban-a', 1, 1, 1, '2026-01-01');
    INSERT INTO course_quiz_responses (attempt_id, question_id, selected_option_id, is_correct) VALUES ('att', 1, 1, 1);
    INSERT INTO course_quiz_drafts (user_id, quiz_id, answers_json, updated_at) VALUES ('ban-b', 1, '{"1":[0]}', '');`);
  return sqlite;
}
const all = (sqlite, sql) => sqlite.prepare(sql).all().map((row) => ({ ...row }));

test("0018 keeps every row, gives each course an owner and maps old access to the new sharing", (t) => {
  const sqlite = old(t), tables = ["users", "courses", "course_quizzes", "course_questions", "course_answer_options", "course_quiz_attempts", "course_quiz_responses", "course_quiz_drafts"];
  const counts = () => tables.map((table) => sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n), was = counts(), results = all(sqlite, "SELECT id, score, total FROM course_quiz_attempts");
  sqlite.exec(migration);
  assert.deepEqual(counts(), was); assert.deepEqual(all(sqlite, "SELECT id, score, total FROM course_quiz_attempts"), results);
  assert.deepEqual(all(sqlite, "SELECT id, sharing, created_by AS owner FROM courses ORDER BY id"), [{ id: 1, sharing: "selected", owner: "chuweb" }, { id: 2, sharing: "private", owner: "chuweb" }, { id: 3, sharing: "selected", owner: "chuweb" }]);
  assert.deepEqual([...new Set(all(sqlite, "SELECT approval FROM users").map((row) => row.approval))], ["approved"], "people already using the web keep access");
  assert.deepEqual(all(sqlite, "SELECT user_id AS id, expires_at AS e FROM enrollments"), [{ id: "ban-a", e: null }], "access that had already ended is not given back");
  assert.equal(sqlite.prepare("PRAGMA foreign_key_check").all().length, 0);
});

test("an upgraded database has the same columns and indexes as a new one, and the bootstrap file can run again", (t) => {
  const upgraded = old(t); upgraded.exec(migration);
  // Flashcards were removed on 2026-12-27. Older databases keep these two empty tables; nothing reads them.
  upgraded.exec("DROP TABLE course_flashcard_reviews; DROP TABLE course_flashcards"); upgraded.exec(local); upgraded.exec(local);
  for (const [name, sql] of [["local", local], ["remote", remote]]) {
    const fresh = new DatabaseSync(":memory:"); t.after(() => fresh.close()); fresh.exec(sql);
    const shape = (sqlite) => Object.fromEntries(all(sqlite, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(({ name: table }) => [table, all(sqlite, `SELECT name, type, "notnull" AS required, dflt_value AS value FROM pragma_table_info('${table}') ORDER BY name`)]));
    const indexes = (sqlite) => all(sqlite, "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((row) => row.name);
    assert.deepEqual(shape(upgraded), shape(fresh), name); assert.deepEqual(indexes(upgraded), indexes(fresh), name);
  }
});

test("0017 can be repeated without touching rows", async (t) => {
  const sqlite = old(t), sql = await read("../drizzle/0017_admin_workflows.sql"), users = all(sqlite, "SELECT * FROM users");
  sqlite.exec(sql); sqlite.exec(sql); assert.deepEqual(all(sqlite, "SELECT * FROM users"), users);
});
