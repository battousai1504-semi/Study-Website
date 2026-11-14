import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { loadModule } from "./helpers/load-module.mjs";

const study = await loadModule(new URL("../app/lib/quiz-study.ts", import.meta.url));
const { createStudyState, reduceStudy, studyRoundStats } = study;
const reportComponent = await loadModule(new URL("../app/components/quiz/QuestionReportButton.tsx", import.meta.url), {}, {
  react: React, "react/jsx-runtime": jsx, "@/app/lib/api-client": {},
});
const questions = [
  { id: 10, prompt: "Single answer", options: ["Incorrect", "Correct"], answers: [1], explanation: "Because it is correct." },
  { id: 20, prompt: "Multiple answers", options: ["One", "Two", "Three"], answers: [0, 2], explanation: "Both are required." },
  { id: 30, prompt: "No explanation", options: ["Yes", "No"], answers: [0], explanation: "" },
];
const choose = (id, index) => ({ type: "choose", questionId: id, optionIndex: index });
const move = (index) => ({ type: "move", index });
const apply = (state, ...actions) => actions.reduce((current, action) => reduceStudy(current, action, questions), state);

test("single-answer study checks immediately, locks the first choice and preserves feedback across navigation", () => {
  const initial = createStudyState(questions);
  const checked = apply(initial, choose(10, 0));
  assert.deepEqual(checked.responses[10], { selected: [0], checked: true, correct: false });
  assert.equal(checked.currentIndex, 0, "No automatic advance");
  assert.equal(apply(checked, choose(10, 1)), checked, "Cannot change a checked answer or inflate score");
  assert.deepEqual(studyRoundStats(checked), { checked: 1, correct: 0, wrongIds: [10] });
  const returned = apply(checked, move(1), choose(20, 2), move(0));
  assert.equal(returned.responses[10], checked.responses[10]);
  assert.deepEqual(initial.responses, {}, "Transitions are immutable");
});

test("multiple-answer study waits for explicit check and requires an exact set, in either order", () => {
  let state = apply(createStudyState(questions), move(1), choose(20, 2), choose(20, 0));
  assert.deepEqual(state.responses[20], { selected: [2, 0], checked: false, correct: false });
  assert.equal(studyRoundStats(state).checked, 0);
  state = apply(state, { type: "check", questionId: 20 });
  assert.equal(state.responses[20].correct, true);
  assert.equal(apply(state, choose(20, 1)), state);
  for (const options of [[0], [0, 1, 2], [1]]) {
    const result = apply(createStudyState(questions), move(1), ...options.map((index) => choose(20, index)), { type: "check", questionId: 20 });
    assert.equal(result.responses[20].correct, false);
  }
  state = apply(createStudyState(questions), move(1), choose(20, 0), choose(20, 0));
  assert.deepEqual(state.responses[20].selected, []);
  assert.equal(apply(state, { type: "check", questionId: 20 }), state, "An empty selection cannot be checked");
});

test("study cannot finish with skipped questions, and rejects stale or invalid events", () => {
  const initial = createStudyState(questions);
  for (const action of [choose(20, 0), choose(10, -1), choose(10, 2), choose(10, 0.5), move(-1), move(3), move(NaN), { type: "finish" }, { type: "retry" }]) {
    assert.equal(apply(initial, action), initial);
  }
  assert.equal(apply(createStudyState([]), { type: "finish" }).finished, false);
  const partial = apply(initial, choose(10, 1), move(2), choose(30, 0));
  assert.equal(apply(partial, { type: "finish" }), partial, "Skipping the middle question cannot finish the round");
});

test("wrong-answer rounds shrink independently while first-round correctness remains unchanged", () => {
  const first = apply(createStudyState(questions),
    choose(10, 0), move(1), choose(20, 0), { type: "check", questionId: 20 },
    move(2), choose(30, 0), { type: "finish" });
  assert.equal(first.finished, true);
  assert.deepEqual(studyRoundStats(first), { checked: 3, correct: 1, wrongIds: [10, 20] });
  let retry = apply(first, { type: "retry" });
  assert.deepEqual(retry.questionIds, [10, 20]);
  assert.deepEqual(retry.responses, {});
  assert.equal(retry.round, 2);
  retry = apply(retry, choose(10, 1), move(1), choose(20, 1), { type: "check", questionId: 20 }, { type: "finish" });
  assert.deepEqual(studyRoundStats(retry), { checked: 2, correct: 1, wrongIds: [20] });
  const last = apply(retry, { type: "retry" }, choose(20, 2), choose(20, 0), { type: "check", questionId: 20 }, { type: "finish" });
  assert.deepEqual(last.questionIds, [20]);
  assert.equal(studyRoundStats(last).correct, 1);
  assert.equal(apply(last, { type: "retry" }), last, "No empty retry after all correct");
  assert.equal(last.firstResponses, first.firstResponses);
  assert.equal(Object.values(last.firstResponses).filter((item) => item.correct).length, 1);
  assert.deepEqual(apply(last, { type: "restart" }), createStudyState(questions));
});

async function renderState(state) {
  const { default: Player } = await loadModule(new URL("../app/components/quiz/QuizStudyPlayer.tsx", import.meta.url), {}, {
    react: React,
    "react/jsx-runtime": jsx,
    "@/app/lib/quiz-study": study,
    "@/app/lib/use-study-progress": { useStudyProgress: () => ({ state, dispatch() {}, save: async () => true, status: "saved", error: "", localError: "", contentChanged: false, retry() {} }) },
    "./QuestionReportButton": reportComponent,
  });
  return renderToStaticMarkup(React.createElement(Player, { quiz: { id: 1, title: "Study quiz", questions }, onBack() {} }));
}

test("study renders accessible feedback and explanation only after checking, without revealing before selection", async () => {
  const initial = createStudyState(questions);
  const html = await renderState(initial);
  assert.doesNotMatch(html, /Because it is correct|Đáp án đúng:|study-feedback/);
  const wrong = await renderState(apply(initial, choose(10, 0)));
  assert.match(wrong, /study-wrong/);
  assert.match(wrong, /study-correct/);
  assert.match(wrong, /aria-disabled="true"/);
  assert.match(wrong, /aria-live="polite"/);
  assert.match(wrong, /Because it is correct/);
  assert.match(wrong, /Đáp án đúng: B\. Correct/);
  const multi = await renderState(apply(initial, move(1), choose(20, 0)));
  assert.match(multi, /Kiểm tra đáp án/);
  assert.doesNotMatch(multi, /Both are required/);
  const missingExplanation = await renderState(apply(initial, move(2), choose(30, 0)));
  assert.match(missingExplanation, /Câu này chưa có giải thích/);
});

test("completed study renders wrong-answer retry and retains the first-round score", async () => {
  const finished = apply(createStudyState(questions), choose(10, 0), move(1), choose(20, 0), choose(20, 2),
    { type: "check", questionId: 20 }, move(2), choose(30, 0), { type: "finish" });
  const html = await renderState(finished);
  assert.match(html, /Ôn lại 1 câu sai/);
  assert.match(html, /Lượt đầu: 2\/3/);
  assert.match(html, /không ghi vào lịch sử điểm quiz/);
});
