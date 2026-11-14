import type { StudyQuestion } from "@/app/types";
import { createStudyState, type StudyResponse, type StudyState } from "./quiz-study";

export type StudySnapshot = {
  version: 1;
  questionVersions: [number, string][];
  questionIds: number[];
  currentIndex: number;
  responses: [number, number[], boolean][];
  firstResponses: [number, number[]][];
  round: number;
  finished: boolean;
};
export type SavedStudyProgress = { snapshot: StudySnapshot; revision: number; updatedAt: string };

// A content fingerprint, not a security token. Review/report metadata and changes
// to explanations do not invalidate an answer; changes to the question/key do.
function questionVersion(question: StudyQuestion) {
  const value = JSON.stringify([question.prompt, question.options, question.answers]);
  let left = 2166136261, right = 5381;
  for (let i = 0; i < value.length; i++) {
    left = Math.imul(left ^ value.charCodeAt(i), 16777619);
    right = Math.imul(right, 33) ^ value.charCodeAt(i);
  }
  return `${(left >>> 0).toString(16).padStart(8, "0")}${(right >>> 0).toString(16).padStart(8, "0")}`;
}

export function studyVersions(questions: StudyQuestion[]): [number, string][] {
  return questions.map((question) => [question.id, questionVersion(question)]);
}

export function studySnapshot(state: StudyState, versions: [number, string][]): StudySnapshot {
  return {
    version: 1, questionVersions: versions, questionIds: state.questionIds,
    currentIndex: state.currentIndex, round: state.round, finished: state.finished,
    responses: Object.entries(state.responses).map(([id, item]) => [Number(id), item.selected, item.checked]),
    firstResponses: Object.entries(state.firstResponses).map(([id, item]) => [Number(id), item.selected]),
  };
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const id = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const choices = (v: unknown): v is number[] => Array.isArray(v) && v.length <= 8 && new Set(v).size === v.length && v.every((n) => Number.isInteger(n) && n >= 0 && n < 8);

export function readStudySnapshot(value: unknown): StudySnapshot | null {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.questionIds) || !value.questionIds.length || value.questionIds.length > 1500
    || !value.questionIds.every(id) || new Set(value.questionIds).size !== value.questionIds.length
    || !Number.isSafeInteger(value.currentIndex) || Number(value.currentIndex) < 0 || Number(value.currentIndex) >= value.questionIds.length
    || !Number.isSafeInteger(value.round) || Number(value.round) < 1 || Number(value.round) > 1_000_000 || typeof value.finished !== "boolean"
    || !Array.isArray(value.questionVersions) || value.questionVersions.length > 1500 || !value.questionVersions.length
    || !value.questionVersions.every((entry) => Array.isArray(entry) && entry.length === 2 && id(entry[0]) && typeof entry[1] === "string" && /^[a-f0-9]{16}$/.test(entry[1]))
    || !Array.isArray(value.responses) || value.responses.length > 1500
    || !value.responses.every((entry) => Array.isArray(entry) && entry.length === 3 && id(entry[0]) && choices(entry[1]) && typeof entry[2] === "boolean" && (!entry[2] || entry[1].length > 0))
    || !Array.isArray(value.firstResponses) || value.firstResponses.length > 1500
    || !value.firstResponses.every((entry) => Array.isArray(entry) && entry.length === 2 && id(entry[0]) && choices(entry[1]) && entry[1].length > 0)) return null;
  for (const list of [value.questionVersions, value.responses, value.firstResponses]) {
    if (new Set(list.map((entry) => entry[0])).size !== list.length) return null;
  }
  const knownIds = new Set(value.questionVersions.map((entry) => entry[0]));
  if (value.questionIds.some((n) => !knownIds.has(n)) || [...value.responses, ...value.firstResponses].some((entry) => !knownIds.has(entry[0]))) return null;
  // Copy only supported fields; client-provided correctness never becomes a score.
  return {
    version: 1, questionVersions: value.questionVersions as StudySnapshot["questionVersions"], questionIds: value.questionIds,
    currentIndex: Number(value.currentIndex), round: Number(value.round), finished: value.finished,
    responses: value.responses as StudySnapshot["responses"], firstResponses: value.firstResponses as StudySnapshot["firstResponses"],
  };
}

export function restoreStudy(snapshot: StudySnapshot | null, questions: StudyQuestion[]) {
  const initial = createStudyState(questions);
  if (!snapshot) return { state: initial, changed: false };
  const versions = new Map(studyVersions(questions));
  const previousVersions = new Map(snapshot.questionVersions);
  const usable = new Map(questions.filter((q) => previousVersions.get(q.id) === versions.get(q.id)).map((q) => [q.id, q]));
  const changed = snapshot.questionVersions.length !== questions.length || usable.size !== questions.length;
  function response(questionId: number, selected: number[], checked: boolean): StudyResponse | null {
    const q = usable.get(questionId);
    if (!q || selected.some((index) => index >= q.options.length) || q.answers.length === 1 && selected.length > 1) return null;
    return { selected, checked, correct: checked && selected.length === q.answers.length && q.answers.every((index) => selected.includes(index)) };
  }
  const firstResponses: StudyState["firstResponses"] = {};
  for (const [questionId, selected] of snapshot.firstResponses) {
    const item = response(questionId, selected, true);
    if (item) firstResponses[questionId] = item;
  }
  const responses: StudyState["responses"] = changed ? { ...firstResponses } : {};
  if (!changed || snapshot.round === 1) for (const [questionId, selected, checked] of snapshot.responses) {
    const item = response(questionId, selected, checked);
    if (item) responses[questionId] = snapshot.round === 1 && firstResponses[questionId] ? firstResponses[questionId] : item;
  }
  const questionIds = changed || snapshot.round === 1 ? initial.questionIds : snapshot.questionIds.filter((questionId) => versions.has(questionId));
  if (!questionIds.length) return { state: initial, changed: true };
  const oldCurrentId = snapshot.questionIds[snapshot.currentIndex];
  const currentIndex = Math.max(0, questionIds.indexOf(oldCurrentId));
  return {
    changed,
    state: {
      questionIds, currentIndex, responses, firstResponses, round: changed ? 1 : snapshot.round,
      finished: !changed && snapshot.finished && questionIds.every((questionId) => responses[questionId]?.checked),
    } satisfies StudyState,
  };
}
