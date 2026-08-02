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

test("MVP includes persistence and PDF upload routes", async () => {
  const [stateRoute, uploadRoute, hosting] = await Promise.all([
    readFile(new URL("../app/api/state/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/upload/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../.openai/hosting.json", import.meta.url), "utf8"),
  ]);
  assert.match(stateRoute, /app_state/);
  assert.match(uploadRoute, /application\/pdf/);
  assert.match(uploadRoute, /20 \* 1024 \* 1024/);
  assert.match(hosting, /"d1": "DB"/);
  assert.match(hosting, /"r2": "DOCUMENTS"/);
});
