import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const study = await loadModule(new URL("../app/lib/quiz-study.ts", import.meta.url));
const persistence = await loadModule(new URL("../app/lib/study-progress.ts", import.meta.url), {}, { "./quiz-study": study });
const { createStudyState, reduceStudy } = study;
const { studyVersions, studySnapshot, readStudySnapshot, restoreStudy } = persistence;
const draftSave = await loadModule(new URL("../app/lib/draft-save.ts", import.meta.url));
const { createStudySession } = await loadModule(new URL("../app/lib/study-session.ts", import.meta.url), {}, {
  "./draft-save": draftSave, "./quiz-study": study, "./study-progress": persistence,
});
const questions = [
  { id: 1, prompt: "First", options: ["Yes", "No"], answers: [0], explanation: "Source" },
  { id: 2, prompt: "Multiple", options: ["A", "B", "C"], answers: [0, 2], explanation: "Source" },
  { id: 3, prompt: "Last", options: ["Yes", "No"], answers: [1], explanation: "Source" },
];
const choose = (questionId, optionIndex) => ({ type: "choose", questionId, optionIndex });
const move = (index) => ({ type: "move", index });
const apply = (state, ...actions) => actions.reduce((current, action) => reduceStudy(current, action, questions), state);
const snapshot = (state) => studySnapshot(state, studyVersions(questions));

test("study roundtrip preserves checked feedback, unconfirmed multiple selections, navigation and first choices", () => {
  const state = apply(createStudyState(questions), choose(1, 1), move(1), choose(2, 2));
  const serialized = JSON.parse(JSON.stringify(snapshot(state)));
  assert.deepEqual(restoreStudy(readStudySnapshot(serialized), questions), { state, changed: false });
  serialized.responses[0].push("unexpected correctness");
  assert.equal(readStudySnapshot(serialized), null);
});

test("study retry and completed rounds survive reopening without inflating first-round correctness", () => {
  const first = apply(createStudyState(questions), choose(1, 1), move(1), choose(2, 0), choose(2, 2), { type: "check", questionId: 2 }, move(2), choose(3, 1), { type: "finish" });
  assert.deepEqual(restoreStudy(snapshot(first), questions).state, first);
  const retry = apply(first, { type: "retry" }, choose(1, 0));
  const restored = restoreStudy(snapshot(retry), questions).state;
  assert.deepEqual(restored, retry);
  assert.equal(restored.responses[1].correct, true);
  assert.equal(restored.firstResponses[1].correct, false);
  assert.equal(restored.round, 2);
});

test("content revisions invalidate only changed questions, discard foreign IDs and regrade rather than trust saved scores", () => {
  const state = apply(createStudyState(questions), choose(1, 0), move(1), choose(2, 2), choose(2, 0), { type: "check", questionId: 2 });
  const saved = snapshot(state);
  const changed = [{ ...questions[0], answers: [1] }, questions[1], questions[2]];
  const restored = restoreStudy(saved, changed);
  assert.equal(restored.changed, true);
  assert.equal(restored.state.responses[1], undefined);
  assert.equal(restored.state.firstResponses[1], undefined);
  assert.deepEqual(restored.state.responses[2], state.responses[2]);
  assert.equal(restoreStudy(saved, questions.map((q) => ({ ...q, explanation: "Reworded explanation" }))).changed, false);
  const foreign = restoreStudy(saved, [questions[1]]);
  assert.deepEqual(foreign.state.questionIds, [2]);
  assert.equal(foreign.state.responses[1], undefined);
  assert.equal(foreign.state.firstResponses[1], undefined);
});

test("study wire validation rejects invalid tuples, excessive payloads, duplicate IDs and invalid navigation", () => {
  const valid = snapshot(apply(createStudyState(questions), choose(1, 0)));
  for (const value of [null, {}, { ...valid, version: 2 }, { ...valid, currentIndex: -1 }, { ...valid, round: 0 },
    { ...valid, responses: [[1, [0, 0], true]] }, { ...valid, responses: [[1, [8], true]] },
    { ...valid, responses: [[1, [], true]] }, { ...valid, questionIds: [1, 1] },
    { ...valid, responses: [[99, [0], true]] }, { ...valid, questionIds: Array(1501).fill(1) }]) assert.equal(readStudySnapshot(value), null);
});

function deviceStorage() {
  const items = new Map();
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}

test("study session checkpoints immediately, serializes saves with current revisions and skips unchanged writes", async () => {
  const storage = deviceStorage();
  const writes = [];
  let release;
  const session = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage,
    write: async (next, base) => { writes.push({ next, base }); if (writes.length === 1) await new Promise((resolve) => { release = resolve; }); return { revision: base + 1 }; },
  });
  await session.save(); assert.equal(writes.length, 0);
  session.dispatch(choose(1, 0));
  assert.equal(JSON.parse(storage.getItem("studyflow:study:v1:a:1")).snapshot.responses.length, 1, "Cache is written before waiting for a network/effect");
  const first = session.save(); await Promise.resolve();
  session.dispatch(move(1)); session.dispatch(choose(2, 2));
  const second = session.save(); release(); await Promise.all([first, second]);
  assert.deepEqual(writes.map((item) => item.base), [0, 1]);
  assert.equal(writes[1].next.currentIndex, 1);
  assert.equal(session.getSnapshot().status, "saved");
  await session.save(); assert.equal(writes.length, 2);
  session.dispatch(move(2)); session.dispatch(move(1));
  await session.save(); assert.equal(writes.length, 2, "Navigating away and back to a saved snapshot costs no request");
  assert.equal(session.getSnapshot().status, "saved");
  const cache = JSON.parse(storage.getItem("studyflow:study:v1:a:1"));
  assert.equal(cache.baseRevision, 2); assert.equal(cache.dirty, false);
});

test("offline progress recovers on the same account/device; conflicts and quota failures pause background retries", async () => {
  const storage = deviceStorage();
  const failed = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage, write: async () => { throw Error("Offline"); } });
  failed.dispatch(choose(1, 1)); assert.equal(await failed.save(), false);
  const recovered = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage, write: async () => ({ revision: 1 }) });
  assert.equal(recovered.getSnapshot().state.responses[1].correct, false);
  assert.equal(await recovered.save(), true);
  const other = createStudySession({ quiz: { id: 1, questions }, learnerId: "b", saved: null, storage, write: async () => ({ revision: 1 }) });
  assert.deepEqual(other.getSnapshot().state.responses, {});
  for (const code of ["DATABASE_DAILY_LIMIT", "STUDY_PROGRESS_CONFLICT"]) {
    let calls = 0;
    const session = createStudySession({ quiz: { id: 9, questions }, learnerId: "a", saved: null, storage,
      write: async () => { calls++; throw Object.assign(Error("Unavailable"), { code }); } });
    session.dispatch(choose(1, 0)); await session.save();
    session.dispatch(move(1)); await session.save(); await session.save();
    assert.equal(calls, 1);
    await session.retry(); assert.equal(calls, 2);
  }
});

test("a newer server version cannot silently discard an unsynced local checkpoint from a reload during a save", async () => {
  const storage = deviceStorage();
  const old = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null, storage, write: async () => ({ revision: 1 }) });
  old.dispatch(choose(1, 0));
  const server = snapshot(old.getSnapshot().state);
  old.dispatch(move(1)); old.dispatch(choose(2, 2));
  const writes = [];
  const next = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: { snapshot: server, revision: 1, updatedAt: "now" }, storage,
    write: async (saved, base) => { writes.push({ saved, base }); return { revision: 2 }; } });
  assert.equal(next.getSnapshot().recoveryAvailable, true);
  assert.equal(await next.save(), false);
  assert.equal(writes.length, 0);
  next.chooseRecovery(true);
  assert.equal(next.getSnapshot().state.currentIndex, 1);
  assert.deepEqual(next.getSnapshot().state.responses[2].selected, [2]);
  await next.save(); assert.equal(writes[0].base, 1);
  assert.equal(next.getSnapshot().status, "saved");
});

test("blocked local storage remains visible while server progress can still save", async () => {
  const session = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: null,
    storage: { getItem: () => null, setItem() { throw Error("Storage quota"); } }, write: async () => ({ revision: 1 }) });
  session.dispatch(choose(1, 0));
  assert.match(session.getSnapshot().localError, /không lưu được/);
  assert.equal(await session.save(), true);
  assert.equal(session.getSnapshot().status, "saved");
});

test("a server-normalized snapshot reopens without a redundant write or false conflict", async () => {
  const source = snapshot(apply(createStudyState(questions), choose(1, 0), move(1), choose(2, 2)));
  const normalized = readStudySnapshot(JSON.parse(JSON.stringify(source)));
  assert.equal(JSON.stringify(normalized), JSON.stringify(source), "Wire normalization preserves stable checkpoint serialization");
  let writes = 0;
  const session = createStudySession({ quiz: { id: 1, questions }, learnerId: "a", saved: { snapshot: normalized, revision: 1, updatedAt: "now" },
    storage: deviceStorage(), write: async () => { writes++; return { revision: 2 }; } });
  assert.equal(session.getSnapshot().status, "saved");
  await session.save();
  assert.equal(writes, 0);
});

