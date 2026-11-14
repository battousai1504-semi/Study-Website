import type { StudyQuiz } from "@/app/types";
import { createDraftSaveQueue } from "./draft-save";
import { reduceStudy, type StudyAction, type StudyState } from "./quiz-study";
import { readStudySnapshot, restoreStudy, studySnapshot, studyVersions, type SavedStudyProgress, type StudySnapshot } from "./study-progress";

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
type View = { state: StudyState; status: "saved" | "pending" | "saving" | "error"; error: string; localError: string; contentChanged: boolean; recoveryAvailable: boolean };

export function createStudySession({ quiz, learnerId, saved, storage, write }: {
  quiz: StudyQuiz; learnerId: string; saved: SavedStudyProgress | null; storage?: Storage;
  write: (snapshot: StudySnapshot, baseRevision: number) => Promise<{ revision: number }>;
}) {
  const storageKey = `studyflow:study:v1:${learnerId}:${quiz.id}`;
  const versions = studyVersions(quiz.questions);
  let local: StudySnapshot | null = null;
  let recovery: StudySnapshot | null = null;
  try {
    const item = JSON.parse(storage?.getItem(storageKey) ?? "null");
    const candidate = readStudySnapshot(item?.snapshot);
    if (item?.baseRevision === (saved?.revision ?? 0)) local = candidate;
    else if (candidate && item?.dirty === true && JSON.stringify(candidate) !== JSON.stringify(saved?.snapshot)) recovery = candidate;
  } catch { /* Unavailable/corrupt device storage never blocks server recovery. */ }
  const initial = restoreStudy(local ?? saved?.snapshot ?? null, quiz.questions);
  let revision = saved?.revision ?? 0;
  let savedKey = saved ? JSON.stringify(saved.snapshot) : local ? "" : JSON.stringify(studySnapshot(initial.state, versions));
  let paused = false;
  let view: View = { state: initial.state, status: "saved", error: "", localError: "", contentChanged: initial.changed, recoveryAvailable: !!recovery };
  const listeners = new Set<() => void>();
  const snapshot = () => studySnapshot(view.state, versions);
  if (JSON.stringify(snapshot()) !== savedKey) view.status = "pending";
  function publish(change: Partial<View>) {
    view = { ...view, ...change };
    listeners.forEach((listener) => listener());
  }
  function cache() {
    try {
      if (!storage) throw new Error("Device storage unavailable");
      const current = snapshot();
      storage.setItem(storageKey, JSON.stringify({ snapshot: current, baseRevision: revision, dirty: JSON.stringify(current) !== savedKey }));
      return "";
    } catch { return "Thiết bị không lưu được bản dự phòng. Hãy chờ đồng bộ trước khi đóng trang."; }
  }
  const queue = createDraftSaveQueue(async (next: StudySnapshot) => {
    const key = JSON.stringify(next);
    if (key === savedKey) return;
    publish({ status: "saving" });
    const result = await write(next, revision);
    revision = result.revision;
    savedKey = key;
    publish({ localError: cache(), error: "", status: JSON.stringify(snapshot()) === key ? "saved" : "pending" });
  });
  const save = async () => {
    if (paused || view.recoveryAvailable) return false;
    try {
      await queue.save(snapshot);
      if (JSON.stringify(snapshot()) === savedKey && (view.status !== "saved" || view.error)) publish({ status: "saved", error: "" });
      return true;
    }
    catch (caught) {
      const failure = caught as { code?: string; status?: number } | null;
      paused = failure?.code === "DATABASE_DAILY_LIMIT" || failure?.code === "STUDY_PROGRESS_CONFLICT" || failure?.status === 401 || failure?.status === 404;
      publish({ status: "error", error: caught instanceof Error ? caught.message : "Chưa đồng bộ được tiến độ. Vui lòng thử lại." });
      return false;
    }
  };
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => view,
    save,
    dispatch(action: StudyAction) {
      if (view.recoveryAvailable) return;
      const state = reduceStudy(view.state, action, quiz.questions);
      if (state === view.state) return;
      view = { ...view, state };
      const localError = cache(); // Checkpoint synchronously before navigation/unmount.
      publish({ localError, status: paused ? "error" : "pending" });
    },
    retry() { paused = false; return save(); },
    chooseRecovery(keepLocal: boolean) {
      if (!view.recoveryAvailable) return;
      const restored = keepLocal && recovery ? restoreStudy(recovery, quiz.questions) : { state: view.state, changed: view.contentChanged };
      view = { ...view, state: { ...restored.state }, recoveryAvailable: false, contentChanged: restored.changed };
      recovery = null;
      publish({ localError: cache(), status: JSON.stringify(snapshot()) === savedKey ? "saved" : "pending" });
    },
  };
}
