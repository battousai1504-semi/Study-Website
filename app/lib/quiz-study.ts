import type { StudyQuestion } from "@/app/types";

export type StudyResponse = { selected: number[]; checked: boolean; correct: boolean };
export type StudyState = {
  questionIds: number[];
  currentIndex: number;
  responses: Record<number, StudyResponse>;
  firstResponses: Record<number, StudyResponse>;
  round: number;
  finished: boolean;
};
export type StudyAction =
  | { type: "choose"; questionId: number; optionIndex: number }
  | { type: "check"; questionId: number }
  | { type: "move"; index: number }
  | { type: "finish" }
  | { type: "retry" }
  | { type: "restart" };

export function createStudyState(questions: StudyQuestion[]): StudyState {
  return { questionIds: questions.map((question) => question.id), currentIndex: 0, responses: {}, firstResponses: {}, round: 1, finished: false };
}

export function studyRoundStats(state: StudyState) {
  const checkedIds = state.questionIds.filter((id) => state.responses[id]?.checked);
  const wrongIds = checkedIds.filter((id) => !state.responses[id].correct);
  return { checked: checkedIds.length, correct: checkedIds.length - wrongIds.length, wrongIds };
}

// Study state lives only in this player. It never touches exam drafts or submits attempts.
export function reduceStudy(state: StudyState, action: StudyAction, questions: StudyQuestion[]): StudyState {
  if (action.type === "restart") return createStudyState(questions);
  if (action.type === "retry") {
    const { wrongIds } = studyRoundStats(state);
    if (!state.finished || !wrongIds.length) return state;
    return { ...state, questionIds: wrongIds, currentIndex: 0, responses: {}, round: state.round + 1, finished: false };
  }
  if (state.finished) return state;
  if (action.type === "finish") {
    return state.questionIds.length && studyRoundStats(state).checked === state.questionIds.length ? { ...state, finished: true } : state;
  }
  if (action.type === "move") {
    if (!Number.isInteger(action.index) || action.index < 0 || action.index >= state.questionIds.length) return state;
    return { ...state, currentIndex: action.index };
  }
  // Ignore stale events from a previously displayed or already checked question.
  if (state.questionIds[state.currentIndex] !== action.questionId) return state;
  const question = questions.find((item) => item.id === action.questionId);
  if (!question || state.responses[question.id]?.checked) return state;
  const previous = state.responses[question.id]?.selected ?? [];
  let selected = previous;
  if (action.type === "choose") {
    if (!Number.isInteger(action.optionIndex) || action.optionIndex < 0 || action.optionIndex >= question.options.length) return state;
    selected = question.answers.length > 1
      ? previous.includes(action.optionIndex) ? previous.filter((index) => index !== action.optionIndex) : [...previous, action.optionIndex]
      : [action.optionIndex];
  }
  const checked = action.type === "check" || question.answers.length === 1;
  if (checked && (!selected.length || !question.answers.length)) return state;
  const response: StudyResponse = {
    selected, checked,
    correct: checked && selected.length === question.answers.length && question.answers.every((index) => selected.includes(index)),
  };
  return {
    ...state,
    responses: { ...state.responses, [question.id]: response },
    firstResponses: checked && !state.firstResponses[question.id]
      ? { ...state.firstResponses, [question.id]: response } : state.firstResponses,
  };
}
