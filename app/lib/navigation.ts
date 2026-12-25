import type { CourseTab, View } from "@/app/types";
export type AppRoute = { view: View; courseId?: number; quizId?: number; mode?: "edit" | "play" | "study"; tab?: CourseTab; questionId?: number };
const pages = ["home", "courses", "members", "progress", "reports", "settings"];
const tabs = ["quizzes", "documents", "bank"];
const id = (value: string | undefined) => /^\d+$/.test(value ?? "") && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined;

/**
 * #/courses/3, #/courses/3/documents, #/courses/3/quizzes/5/play and
 * #/courses/3/quizzes/5/edit/42 (opens question 42 in the editor).
 */
export function parseRoute(hash: string): AppRoute {
  const parts = hash.replace(/^#\/?/, "").split("/"), courseId = id(parts[1]);
  if (parts[0] === "courses" && courseId) {
    if (parts.length === 2) return { view: "course", courseId };
    if (parts.length === 3 && tabs.includes(parts[2])) return { view: "course", courseId, tab: parts[2] as CourseTab };
    const quizId = id(parts[3]);
    if (parts[2] === "quizzes" && quizId && ["edit", "play", "study"].includes(parts[4])) {
      const questionId = parts[4] === "edit" ? id(parts[5]) : undefined;
      return { view: "course", courseId, quizId, mode: parts[4] as AppRoute["mode"], ...(questionId ? { questionId } : {}) };
    }
  }
  // Links saved before the "bạn học" screen was renamed.
  if (parts[0] === "learners") return { view: "members" };
  return { view: pages.includes(parts[0]) ? parts[0] as View : "home" };
}
export function routeHash(route: AppRoute) {
  if (!route.courseId) return `#/${route.view}`;
  const course = `#/courses/${route.courseId}`;
  if (route.quizId) return `${course}/quizzes/${route.quizId}/${route.mode ?? "play"}${route.mode === "edit" && route.questionId ? `/${route.questionId}` : ""}`;
  return route.tab && route.tab !== "quizzes" ? `${course}/${route.tab}` : course;
}
// Last route the app itself showed, so a refused Back/Forward can put the URL back.
let lastRouteHash = "";
export function getLastRouteHash() { return lastRouteHash; }
export function rememberRouteHash(hash = typeof window === "undefined" ? "" : window.location.hash) { lastRouteHash = hash; }
export function writeRoute(route: AppRoute, replace = false) {
  const hash = routeHash(route); lastRouteHash = hash; if (window.location.hash === hash) return;
  window.history[replace ? "replaceState" : "pushState"]({}, "", hash);
}
