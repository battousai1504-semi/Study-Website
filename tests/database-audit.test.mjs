import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createRequire } from "node:module";
import { auditBootstrapSchemas, missingForeignKeyIndexes } from "../scripts/audit-database.mjs";
import { loadModule } from "./helpers/load-module.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const draftSave = await loadModule(new URL("../app/lib/draft-save.ts", import.meta.url));

test("every live-schema foreign key is indexed in bootstrap and the Drizzle declaration", async (t) => {
  const report = await auditBootstrapSchemas();
  assert.ok(report.every(row => row.missingForeignKeyIndexes.length === 0), JSON.stringify(report));
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec(await read("../scripts/local-schema.sql"));
  const sqliteCore = createRequire(import.meta.url)("drizzle-orm/sqlite-core");
  const declaration = await loadModule(new URL("../db/schema.ts", import.meta.url), {}, { "drizzle-orm/sqlite-core": sqliteCore });
  const liveTables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(t => t.name);
  // These historical exports do not exist in the current production/bootstrap DB.
  const historical = new Set(["app_state", "lessons", "quizzes", "questions", "answer_options", "lesson_progress", "quiz_attempts", "quiz_responses"]);
  const configs = Object.values(declaration).map(table => sqliteCore.getTableConfig(table)).filter(table => !historical.has(table.name));
  assert.deepEqual(configs.map(t => t.name).sort(), liveTables.toSorted(), "New active tables need bootstrap SQL as well as Drizzle declarations");
  for (const table of configs) {
    const indexes = [...table.indexes.map(i => i.config.columns.map(c => c.name)), ...table.primaryKeys.map(i => i.columns.map(c => c.name))];
    for (const fk of table.foreignKeys) {
      const columns = fk.reference().columns.map(c => c.name);
      assert.ok(indexes.some(index => columns.every((column, i) => index[i] === column)), `${table.name}.${columns}`);
    }
  }
  // Test every FK probe, including ones used internally by cascades/SET NULL.
  for (const name of liveTables) {
    for (const fk of sqlite.prepare(`PRAGMA foreign_key_list("${name}")`).all()) {
      const plan = sqlite.prepare(`EXPLAIN QUERY PLAN SELECT rowid FROM "${name}" WHERE "${fk.from}" = ?`).all("synthetic").map(r => r.detail).join("\n");
      assert.match(plan, /SEARCH/); assert.doesNotMatch(plan, /SCAN/);
    }
  }
});

test("index migration applies to the tables of its time, is repeatable and leaves stored rows unchanged", async (t) => {
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec(await read("./fixtures/schema-before-0018.sql")); // 0014 is from before flashcards were removed
  sqlite.exec("INSERT INTO users(id,email,username,display_name,created_at,updated_at) VALUES('synthetic','s@test.invalid','synthetic','Synthetic','','')");
  const migration = await read("../drizzle/0014_database_read_audit.sql");
  const names = [...migration.matchAll(/CREATE INDEX IF NOT EXISTS `([^`]+)`/g)].map(m => m[1]);
  for (const name of names) sqlite.exec(`DROP INDEX IF EXISTS "${name}"`);
  const before = sqlite.prepare("SELECT * FROM users").all();
  assert.ok(missingForeignKeyIndexes(sqlite).length > 0);
  sqlite.exec(migration); sqlite.exec(migration);
  assert.deepEqual(missingForeignKeyIndexes(sqlite), []);
  assert.deepEqual(sqlite.prepare("SELECT * FROM users").all(), before);
});

test("bootstrap setup and SQL files both include all indexes from the D1 audit", async (t) => {
  const source = await read("../db/setup.ts");
  const block = source.match(/const schemaStatements = \[([\s\S]*?)\];/)[1];
  const statements = [...block.matchAll(/`([^`]+)`/g)].map(m => m[1]);
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec(statements.join(";\n"));
  assert.deepEqual(missingForeignKeyIndexes(sqlite), []);
  const plan = sqlite.prepare("EXPLAIN QUERY PLAN DELETE FROM sessions WHERE expires_at <= ?").all("2026-11-11").map(r => r.detail).join("\n");
  assert.match(plan, /idx_sessions_expires_at/);
});

test("draft writes serialize, coalesce queued state, skip unchanged data and expose failed writes for retry", async () => {
  const writes = [];
  let release;
  let current = { answer: "A" };
  const queue = draftSave.createDraftSaveQueue(async snapshot => {
    writes.push(snapshot);
    if (writes.length === 1) await new Promise(resolve => { release = resolve; });
    if (snapshot.answer === "failed") throw new Error("synthetic write failure");
  });
  const first = queue.save(() => current);
  await Promise.resolve();
  current = { answer: "B" };
  const second = queue.save(() => current);
  current = { answer: "C" };
  const third = queue.save(() => current);
  release(); await Promise.all([first, second, third]);
  assert.deepEqual(writes.map(w => w.answer), ["A", "C"]);
  await queue.save(() => current); assert.equal(writes.length, 2);
  current = { answer: "failed" };
  await assert.rejects(queue.save(() => current));
  await assert.rejects(queue.save(() => current));
  current = { answer: "recovered" }; await queue.save(() => current); await queue.flush();
  assert.equal(writes.at(-1).answer, "recovered");
});

test("every API method reports database quota as 503 before any protected action", async () => {
  const quota = new Error("Your account has exceeded D1's free tier daily row read limit.");
  const deny = async () => { throw quota; };
  const auth = { requireAdmin: deny, requireReadyUser: deny, requireUser: deny, destroySession: deny, createSession: deny };
  const dependencies = {
    "@/db/runtime": { getDatabase() { throw quota; }, getGoogleCredentials: () => null },
    "./runtime": {}, "@/db/setup": {},
    "@google/genai": {}, "@/lib/ai-errors": {}, "@/lib/quiz-extraction": {},
    "@/app/lib/study-progress": {},
  };
  let checked = 0;
  for (const path of await readdir(new URL("../app/api/", import.meta.url), { recursive: true })) {
    // Google sign-in answers with a redirect to the sign-in screen, never with JSON.
    if (!path.endsWith("route.ts") || path.includes("google")) continue;
    const route = await loadModule(new URL(`../app/api/${path}`, import.meta.url), auth, dependencies);
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      if (!route[method] || path.includes("register") && method === "GET") continue;
      const response = await route[method](new Request("https://test/api", {
        method, ...(method === "GET" ? {} : { body: JSON.stringify({ username: "synthetic", displayName: "Synthetic", password: "Synthetic1" }) }),
      }));
      assert.equal(response.status, 503, `${path} ${method}`);
      assert.equal((await response.json()).code, "DATABASE_DAILY_LIMIT");
      checked++;
    }
  }
  assert.ok(checked > 30);
});

test("a failed D1 delete cannot remove a still-referenced PDF from R2", async () => {
  const deleted = [];
  const db = { prepare() { return { bind() { return this; }, async first() { return { id: "synthetic", name: "a.pdf", objectKey: "synthetic.pdf" }; }, async all() { return { results: [{ objectKey: "synthetic.pdf" }] }; }, async run() { throw new Error("Your account has exceeded D1's free tier daily row read limit."); } }; } };
  const dependencies = { "@/db/runtime": { getDocumentBucket: () => ({ delete: async key => { deleted.push(key); } }) } };
  const route = await loadModule(new URL("../app/api/upload/route.ts", import.meta.url), { requireReadyUser: async () => ({ db, user: { id: "owner" } }) }, dependencies);
  const response = await route.DELETE(new Request("https://test/delete", { method: "DELETE", body: JSON.stringify({ id: "synthetic" }) }));
  assert.equal(response.status, 503); assert.deepEqual(deleted, []);
});

test("portable D1 backups preserve embedded PDF NUL bytes, quotes and comment boundaries", async (t) => {
  const { portableBackupSql } = await import("../scripts/lib/sql-backup.mjs");
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  const source = "-- comment with ' quote\nCREATE TABLE sample(value TEXT);\n/* another ' quote */\nINSERT INTO sample VALUES ('a\0b'), ('it''s\0valid'), ('unchanged');";
  const result = portableBackupSql(source);
  assert.equal(result.encoded, 2); assert.ok(!result.sql.includes("\0"));
  sqlite.exec(result.sql);
  assert.deepEqual(sqlite.prepare("SELECT hex(value) AS value FROM sample").all().map(r => r.value), ["610062", "697427730076616C6964", "756E6368616E676564"]);
  assert.equal(portableBackupSql(result.sql).sql, result.sql);
  assert.throws(() => portableBackupSql("CREATE TABLE\0bad(value TEXT)"), /NUL outside/);
});


test("the rowid primary key covers an FK without a redundant explicit index", t => {
  const sqlite = new DatabaseSync(":memory:"); t.after(() => sqlite.close());
  sqlite.exec("CREATE TABLE parent(id INTEGER PRIMARY KEY); CREATE TABLE archive(parent_id INTEGER PRIMARY KEY REFERENCES parent(id))");
  assert.deepEqual(missingForeignKeyIndexes(sqlite), []);
  const plan = sqlite.prepare("EXPLAIN QUERY PLAN SELECT rowid FROM archive WHERE parent_id = ?").all(1).map(r => r.detail).join(" ");
  assert.match(plan, /INTEGER PRIMARY KEY/);
  sqlite.exec("CREATE TABLE unindexed(parent_id INTEGER REFERENCES parent(id))");
  assert.deepEqual(missingForeignKeyIndexes(sqlite), [{ table: "unindexed", columns: ["parent_id"] }]);
});
