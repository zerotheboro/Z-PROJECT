// @vitest-environment jsdom
import { readingText } from "./readingText";
import React, { useState } from "react";
import { readFileSync, readdirSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { compile } from "sass";
import EconomicsPassageImages from "../economics9708/EconomicsPassageImages";
import { economicsLearningPassages } from "../economics9708/learningPassages";
import { economicsPacks } from "../economics9708/packs";
import { mapTopicLearningContent } from "../economics9708/objectives";
import { economicsAssignments } from "../economics9708/allocation";
import { getTrainingContentSet } from "../economics9708/adapter";
import type { EconomicsTemplate } from "../economics9708/adapter";
import { getMethodDefinition } from "../methodRegistry";
import { trainingLabContentSets, trainingMatchContentSets } from "../trainingContent";
import { TrainingProgressStateProvider, TrainingStateScope } from "../trainingProgressState";
import type { TrainingInternalState } from "../trainingProgress";
import type { TrainingMethodId } from "../type";
import MappedActivity, { renderedMaterialText } from "../economics9708/MappedActivity";
import { EconomicsPassageLayout, EconomicsStudyPanels } from "../economics9708/EconomicsStudyLayout";
import StudyPanel from "../engines/shared/StudyPanel";

vi.mock("../../firebase", () => ({ auth: { currentUser: null }, db: {} }));
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const objectives = economicsPacks.flatMap(pack => mapTopicLearningContent(pack).objectives);
const passages = economicsPacks.flatMap(pack => economicsLearningPassages(pack.topicId, mapTopicLearningContent(pack).objectives.map(o => o.id)));
const stages: Partial<Record<TrainingMethodId, string>> = {
  "active-recall": "study", feynman: "study", cornell: "notes", interleaving: "learn",
  "memory-palace": "learn", "active-blurting": "study", "one-sentence": "study",
  "note-taking-4x4": "organize", "leitner-system": "study", "story-telling": "study",
  "capture-create": "study", abbreviation: "study", "header-first": "read", "prime-question": "study",
  "doodle-effect": "study", "divide-steps": "inspect", "kidlin-rule": "intro",
  "premack-principle": "study", "ten-minute-wall-stare": "study", "strooper-effect": "study"
};
const occurrences = (text: string, part: string) => text.split(part).length - 1;

it("reviews exactly the existing 43 IDs/titles, retains every complete original, and uses no generated text-card assets", () => {
  expect(objectives).toHaveLength(43); expect(passages).toHaveLength(43);
  expect(passages.map(p => [p.objectiveId, p.title])).toEqual(objectives.map(o => [o.id, o.label]));
  for (const passage of passages) {
    expect(passage.source).toBe(objectives.find(o => o.id === passage.objectiveId)!.material);
    expect(occurrences(passage.text, passage.source)).toBe(1);
    expect(passage.text.length).toBeGreaterThan(passage.source.length);
    expect(passage.text).not.toMatch(/topic reference|picture explanation|original notes|visual reference/i);
    if (passage.diagram) expect(passage.diagram).toMatch(/\.(png|svg)$/);
  }
  expect(passages.filter(p => p.diagram)).toHaveLength(41);
  expect(passages.filter(p => !p.diagram)).toHaveLength(2);
  expect(readdirSync("src/image/economics9708").filter(name => name.endsWith("-learning.svg"))).toEqual([]);
});

it.each(passages)("renders complete, structured selectable content for $objectiveId", passage => {
  const before = JSON.stringify(economicsPacks);
  const page = render(<EconomicsPassageLayout image={<EconomicsPassageImages passages={[passage]} />} passages={[passage]}><p>{passage.source}</p></EconomicsPassageLayout>);
  expect(page.container.querySelectorAll(".economics-reading-objective p")).toHaveLength(passage.blocks.filter(b => b.kind === "paragraph").length);
  expect(page.container.querySelectorAll(".economics-reading-objective ul")).toHaveLength(passage.blocks.filter(b => b.kind === "list").length);
  expect(readingText(page.container)).toContain(passage.text);
  expect(page.container.querySelector("p > div, p > ul, p > p")).toBeNull();
  expect(occurrences(renderedMaterialText(page.container), passage.source)).toBe(1);
  expect(page.container.querySelectorAll("img")).toHaveLength(passage.diagram ? 1 : 0);
  if (passage.diagram) {
    const src = screen.getByRole("img").getAttribute("src")!;
    if (src.startsWith("data:image/svg+xml")) {
      const bytes = src.includes(";base64,") ? Buffer.from(src.split(",")[1], "base64").toString("utf8") : decodeURIComponent(src.split(",")[1]);
      expect(bytes).toBe(readFileSync(`src/image/economics9708/${passage.diagram}`, "utf8"));
    } else expect(src).toContain(passage.diagram);
    expect(screen.getByRole("img").compareDocumentPosition(page.container.querySelector("p")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  expect(page.container.querySelector("svg, aside, [data-supplemental-material]")).toBeNull();
  expect(JSON.stringify(economicsPacks)).toBe(before);
});

it.each(Object.entries(stages) as [TrainingMethodId, string][])("keeps all original source notes once in real %s reading panes across nine topics", (method, stage) => {
  for (const pack of economicsPacks) {
    const id = economicsAssignments([method], "lab", pack.topicId, "mapped-1")[0];
    const data = getTrainingContentSet<EconomicsTemplate>(trainingLabContentSets[method], id).data;
    const scope = `lab:${method}:${id}`;
    const expected = economicsLearningPassages(pack.topicId, data.runtime!.materials.filter(m => m.id.endsWith(":note")).flatMap(m => m.objectiveIds));
    function Lab() {
      const [state, setState] = useState<TrainingInternalState>({ [scope]: { slots: [stage], named: {} } });
      return <TrainingProgressStateProvider state={state} onChange={setState}>{getMethodDefinition(method).renderLab(id, vi.fn())}</TrainingProgressStateProvider>;
    }
    const page = render(<Lab />), text = renderedMaterialText(page.container);
    for (const passage of expected) {
      expect(occurrences(text, passage.source), `${method}/${pack.topicId}/${passage.objectiveId}`).toBe(1);
      expect(readingText(page.container)).toContain(passage.text);
    }
    expect(page.container.querySelectorAll("img")).toHaveLength(new Set(expected.flatMap(p => p.diagram ? [p.diagram] : [])).size);
    expect(page.container.textContent).not.toMatch(/topic reference|picture explanation|visual reference/i);
    expect(page.container.querySelector("[data-supplemental-material], .economics-visual-reading")).toBeNull();
    const pane = page.container.querySelector(".cornell-source, .four-by-four-source");
    if (pane) expect(pane.querySelector(".economics-study-passage")).toBeTruthy();
    if (method === "doodle-effect") expect(page.container.querySelector(".doodle-study-layout canvas")).toBeTruthy();
    cleanup();
  }
});

it("does not duplicate notes across multiple flashcards or manufacture a second reference block", () => {
  const selected = passages.filter(p => p.objectiveId.startsWith("ec9708-objective-1.3."));
  const page = render(<EconomicsStudyPanels enabled image={<EconomicsPassageImages passages={selected} />} passages={selected}>
    {selected.map(passage => <StudyPanel key={passage.objectiveId}><p>{passage.source}</p></StudyPanel>)}
  </EconomicsStudyPanels>);
  for (const passage of selected) expect(occurrences(renderedMaterialText(page.container), passage.source)).toBe(1);
  expect(page.container.querySelectorAll("img")).toHaveLength(new Set(selected.flatMap(p => p.diagram ? [p.diagram] : [])).size);
  expect(page.container.querySelectorAll("aside")).toHaveLength(0);
});

it.each(["cornell", "note-taking-4x4", "interleaving", "memory-palace", "abbreviation", "story-telling", "kidlin-rule"] as const)("preserves %s Match reading but keeps questions independent", method => {
  const stage = { cornell: "organize", "note-taking-4x4": "organize", interleaving: "review", "memory-palace": "encode", abbreviation: "study", "story-telling": "study", "kidlin-rule": "clarify" }[method];
  const id = economicsAssignments([method], "match", "1.5", "mapped-1")[0], scope = `match:${method}:${id}`;
  const data = getTrainingContentSet<EconomicsTemplate>(trainingMatchContentSets[method], id).data;
  function Match({ current }: { current: string }) {
    return <TrainingProgressStateProvider state={{ [scope]: { slots: [current], named: {} } }} onChange={() => {}}>{getMethodDefinition(method).renderMatch(id, .5, vi.fn())}</TrainingProgressStateProvider>;
  }
  const page = render(<Match current={stage} />);
  for (const m of data.runtime!.materials.filter(m => m.id.endsWith(":note"))) expect(occurrences(renderedMaterialText(page.container), m.text)).toBe(1);
  expect(page.container.querySelector("img")).toBeTruthy();
  page.rerender(<Match key="questions" current="test" />);
  expect(page.container.querySelector(".economics-study-layout, img")).toBeNull();
  expect(page.container.querySelector(".option-grid")).toBeTruthy();
});

it.each(["test", "practice", "retrieve", "recall", "wait", "reset", "confidence"])("never injects a passage into the %s stage", stage => {
  const id = economicsAssignments(["feynman"], "lab", "1.5", "mapped-1")[0];
  const runtime = getTrainingContentSet<EconomicsTemplate>(trainingLabContentSets.feynman, id).data.runtime!;
  render(<TrainingProgressStateProvider state={{ scope: { slots: [stage], named: {} } }} onChange={() => {}}><TrainingStateScope name="scope">
    <MappedActivity runtime={runtime}><StudyPanel>Existing stage</StudyPanel></MappedActivity>
  </TrainingStateScope></TrainingProgressStateProvider>);
  expect(document.querySelector(".economics-study-layout, img")).toBeNull();
  expect(document.body.textContent).not.toContain(runtime.materials[0].text);
});

it.each(["lab", "match"] as const)("keeps the actual %s 2x Video player free of textbook passages and images", phase => {
  const id = economicsAssignments(["two-x-video-speed"], phase, "1.5", "mapped-1")[0];
  const scope = `${phase}:two-x-video-speed:${id}`;
  render(<TrainingProgressStateProvider state={{ [scope]: { slots: ["watch"], named: {} } }} onChange={() => {}}>
    {phase === "lab" ? getMethodDefinition("two-x-video-speed").renderLab(id, vi.fn()) : getMethodDefinition("two-x-video-speed").renderMatch(id, .5, vi.fn())}
  </TrainingProgressStateProvider>);
  expect(document.querySelector(".economics-study-layout, img, svg")).toBeNull();
  for (const p of passages.filter(p => p.objectiveId.startsWith("ec9708-objective-1.5."))) expect(document.body.textContent).not.toContain(p.source);
  expect(screen.getByRole("button", { name: phase === "lab" ? /test comprehension/ : /Continue to comprehension test/ })).toBeTruthy();
});

it("uses text alone when no suitable diagram exists, and retains complete text after image failure", () => {
  const textOnly = passages.filter(p => !p.diagram);
  expect(textOnly.map(p => p.objectiveId)).toEqual(["ec9708-objective-2.2.8", "ec9708-objective-2.5.4"]);
  expect(economicsLearningPassages("unknown", [objectives[0].id])).toEqual([]);
  expect(economicsLearningPassages("1.3", ["ec9708-objective-2.3.1"])).toEqual([]);
  const passage = passages[0];
  const page = render(<EconomicsPassageLayout image={<EconomicsPassageImages passages={[passage]} />} passages={[passage]}><p>{passage.source}</p></EconomicsPassageLayout>);
  fireEvent.error(screen.getByRole("img")); expect(screen.queryByRole("img")).toBeNull();
  expect(readingText(page.container)).toContain(passage.text);
  expect(page.container.querySelectorAll(".economics-reading-objective")).toHaveLength(1);
});

it("retains the approved float/mobile and Doodling layout and contains no separate reference presentation logic", () => {
  const css = compile("src/quiz/TrainingExperience.scss").css;
  expect(css).toContain("float: right"); expect(css).toContain("width: 34%");
  expect(css).toContain(".economics-study-layout--left .economics-topic-image");
  expect(css).toContain("grid-template-columns: minmax(0, 2fr) minmax(0, 1fr)");
  expect(css).toContain("@media (max-width: 720px)"); expect(css).toContain("float: none");
  const wrapper = readFileSync("src/quiz/economics9708/MappedActivity.tsx", "utf8");
  expect(wrapper).not.toMatch(/Topic reference|data-supplemental-material|setVisible/);
});
