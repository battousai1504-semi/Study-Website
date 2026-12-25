import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("unsaved-guard only asks when edits exist and keeps them when the person declines", async () => {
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
  const [editor, app] = await Promise.all([read("../app/quiz-editor.tsx"), read("../app/studyflow-app.tsx")]);
  assert.match(editor, /addEventListener\("beforeunload"/, "Reload and tab close warn");
  assert.match(editor, /setUnsavedChanges\(anyDirty\)/);
  assert.match(editor, /if \(confirmDiscardUnsaved\(\)\) onBack\(\)/, "Back button asks first");
  assert.equal(app.match(/if \(track && !confirmDiscardUnsaved\(\)\) return;/g)?.length, 3, "Menu, course and quiz navigation ask first");
  assert.match(app, /hasUnsavedChanges\(\) && !confirmDiscardUnsaved\(\)\) \{ window\.history\.pushState\(\{\}, "", getLastRouteHash\(\)/, "Back/Forward restores the address when declined");
});
