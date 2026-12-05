// @vitest-environment jsdom
// Fixtures only: this does not register drafts in any live Training pool.
import React, { useState } from "react";
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MultipleChoiceRunner from "../engines/shared/MultipleChoiceRunner";
import { scoreMultipleChoice } from "../engines/shared/scoring";
import type { MultipleChoiceQuestion } from "../methodEngineTypes";

type Draft = { questionId: string; question: string; options: string[]; correctAnswer: string };
const packet = JSON.parse(readFileSync("review/LOCAL_ACADEMIC_QUESTION_DRAFTS.json", "utf8"));
const drafts: Draft[] = [...packet.replacements, ...packet.newContent];
function Harness({ question, done }: { question: MultipleChoiceQuestion; done: (result: ReturnType<typeof scoreMultipleChoice>) => void }) {
  const [selectedAnswer, onSelect] = useState<string>();
  return <MultipleChoiceRunner question={question} selectedAnswer={selectedAnswer} onSelect={onSelect}
    onBack={() => {}} backDisabled random={() => 0} nextLabel="Record answer"
    onNext={() => { if (selectedAnswer) done(scoreMultipleChoice([question], { [question.id]: selectedAnswer })); }} />;
}
afterEach(cleanup);
for (const draft of drafts) {
  it.each([true, false])(`renders inactive ${draft.questionId} and scores answer identity (correct=%s)`, correct => {
    const question = { id: draft.questionId, question: draft.question, options: draft.options, correct: draft.correctAnswer };
    const done = vi.fn(); render(<Harness question={question} done={done} />);
    expect(screen.getByRole("heading", { name: draft.question })).toBeTruthy();
    const displayed = [...document.querySelectorAll(".option-grid button")].map(b => b.textContent);
    expect(displayed).toHaveLength(4); expect([...displayed].sort()).toEqual([...draft.options].sort());
    expect(displayed).not.toEqual(draft.options);
    const answer = correct ? draft.correctAnswer : draft.options.find(o => o !== draft.correctAnswer)!;
    fireEvent.click(screen.getByRole("button", { name: answer }));
    fireEvent.click(screen.getByRole("button", { name: "Record answer" }));
    expect(done).toHaveBeenCalledWith({ correct: correct ? 1 : 0, total: 1, score: correct ? 1 : 0 });
  });
}
