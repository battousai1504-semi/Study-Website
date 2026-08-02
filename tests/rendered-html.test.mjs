import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("StudyFlow replaces the starter and exposes both product roles", async () => {
  const [page, app, layout, packageJson] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/studyflow-app.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);
  assert.match(page, /StudyFlowApp/);
  assert.match(layout, /StudyFlow/);
  assert.match(app, /Learner/);
  assert.match(app, /Admin/);
  assert.match(app, /Flashcard/);
  assert.match(app, /Quiz/);
  assert.doesNotMatch(`${page}${app}${layout}${packageJson}`, /codex-preview|SkeletonPreview|react-loading-skeleton/i);
});

test("v1.1 includes normalized persistence and protected write routes", async () => {
  const [bootstrapRoute, uploadRoute, contentRoute, progressRoute, quizRoute, authz, schema, hosting] = await Promise.all([
    readFile(new URL("../app/api/bootstrap/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/upload/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/content/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/progress/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/quiz-attempts/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/authz.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../.openai/hosting.json", import.meta.url), "utf8"),
  ]);
  assert.match(bootstrapRoute, /quizHistory/);
  assert.match(contentRoute, /requireAdmin/);
  assert.match(progressRoute, /lesson_progress/);
  assert.match(quizRoute, /quiz_attempts/);
  assert.match(authz, /oai-authenticated-user-email/);
  assert.match(schema, /quizAttempts/);
  assert.match(schema, /lessonProgress/);
  assert.match(uploadRoute, /application\/pdf/);
  assert.match(uploadRoute, /requireAdmin/);
  assert.match(uploadRoute, /20 \* 1024 \* 1024/);
  assert.match(hosting, /"d1": "DB"/);
  assert.match(hosting, /"r2": "DOCUMENTS"/);
});
