import type { View } from "@/app/types";
export type AppRoute = { view: View; courseId?: number; quizId?: number; mode?: "edit" | "play" | "study" };
const pages = ["home", "courses", "learners", "progress", "reports", "settings"];
export function parseRoute(hash: string): AppRoute {
  const parts = hash.replace(/^#\/?/, "").split("/");
  if (parts[0] === "courses" && /^\d+$/.test(parts[1] ?? "")) {
    const courseId = Number(parts[1]);
    if (Number.isSafeInteger(courseId) && courseId > 0) {
      if (parts.length === 2) return { view: "course", courseId };
      const quizId = Number(parts[3]);
      if (parts[2] === "quizzes" && Number.isSafeInteger(quizId) && quizId > 0 && ["edit", "play", "study"].includes(parts[4])) return { view: "course", courseId, quizId, mode: parts[4] as AppRoute["mode"] };
    }
  }
  return { view: pages.includes(parts[0]) ? parts[0] as View : "home" };
}
export function routeHash(r: AppRoute) { return r.courseId ? `#/courses/${r.courseId}${r.quizId ? `/quizzes/${r.quizId}/${r.mode ?? "play"}` : ""}` : `#/${r.view}`; }
export function writeRoute(route: AppRoute, replace = false) {
  const hash = routeHash(route); if (window.location.hash === hash) return;
  window.history[replace ? "replaceState" : "pushState"]({}, "", hash);
}
