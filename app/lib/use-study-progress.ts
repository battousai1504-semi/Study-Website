"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { StudyQuiz } from "@/app/types";
import type { SavedStudyProgress } from "./study-progress";
import { api } from "./api-client";
import { createStudySession } from "./study-session";

export function useStudyProgress(quiz: StudyQuiz, learnerId: string, saved: SavedStudyProgress | null) {
  const [session] = useState(() => {
    let storage: Storage | undefined;
    try { storage = typeof window === "undefined" ? undefined : window.localStorage; } catch { /* Storage may be blocked. */ }
    return createStudySession({ quiz, learnerId, saved, storage,
      write: async (snapshot, baseRevision) => {
        const body = JSON.stringify({ quizId: quiz.id, snapshot, baseRevision });
        return api<{ revision: number }>("/api/study-progress", {
          method: "PUT", headers: { "content-type": "application/json" }, body,
          keepalive: new TextEncoder().encode(body).byteLength < 60_000,
          signal: AbortSignal.timeout(15_000),
        });
      },
    });
  });
  const view = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);

  useEffect(() => {
    const timer = window.setTimeout(() => { void session.save(); }, 2000);
    return () => window.clearTimeout(timer);
  }, [session, view.state]);

  useEffect(() => {
    const checkpoint = () => { void session.save(); };
    const hidden = () => { if (document.visibilityState === "hidden") checkpoint(); };
    window.addEventListener("pagehide", checkpoint);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", checkpoint);
      document.removeEventListener("visibilitychange", hidden);
      checkpoint();
    };
  }, [session]);

  return { ...view, dispatch: session.dispatch, save: session.save, chooseRecovery: session.chooseRecovery, retry: () => { void session.retry(); } };
}
