// @vitest-environment jsdom
import React, { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { compile } from "sass";
import { economicsPacks } from "../economics9708/packs";
import { mapTopicLearningContent } from "../economics9708/objectives";
import { economicsPalaceObjectives, palaceForRuntime } from "../economics9708/memoryPalaceContent";
import { emptyPalaceRoute, isPalaceRouteDraft } from "../economics9708/memoryPalaceDraft";
import EconomicsMemoryPalace from "../economics9708/EconomicsMemoryPalace";
import { economicsAssignments } from "../economics9708/allocation";
import { getTrainingContentSet } from "../economics9708/adapter";
import { economicsMethodGap } from "../economics9708/methodContentMapping";
import { getMethodDefinition } from "../methodRegistry";
import { trainingLabContentSets, trainingMatchContentSets } from "../trainingContent";
import { createTrainingDraft, validateTrainingDraft } from "../trainingProgress";
import type { TrainingInternalState } from "../trainingProgress";
import { TrainingProgressStateProvider, TrainingStateScope } from "../trainingProgressState";
import { encodeFirestoreTrainingDraft, decodeFirestoreTrainingDraft } from "../../services/trainingDraftFirestoreCodec";
import type { SpatialMemoryEngineData } from "../methodEngineTypes";
import type { MethodExperimentResult } from "../type";
vi.mock("../../firebase", () => ({ auth: { currentUser: null }, db: {} }));
afterEach(cleanup);
const objectives = economicsPacks.flatMap(p => mapTopicLearningContent(p).objectives.map(o => ({ ...o, topicId: p.topicId })));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it.each(objectives)("provides a concept-specific ordered worked route and both choices for $id", objective => {
  const [group] = economicsPalaceObjectives(objective.topicId, [objective.id]);
  expect(group.source).toBe(objective.material);
  expect(group.concepts.length).toBeGreaterThanOrEqual(2);
  expect(new Set(group.concepts.map(c => c.id)).size).toBe(group.concepts.length);
  const page = render(<EconomicsMemoryPalace objectives={[group]} onReady={vi.fn()} />);
  click("Use this example");
  expect(page.container.querySelectorAll(".palace-station")).toHaveLength(group.concepts.length);
  for (const c of group.concepts) {
    expect(c.scene).not.toContain(objective.material);
    expect(c.scene.split(/\s+/).length).toBeLessThan(38);
    expect(c.connection.split(/\s+/).length).toBeLessThan(25);
    expect(screen.getByText(c.scene)).toBeTruthy();
    expect(screen.getByText(c.connection)).toBeTruthy();
    expect(c.id.startsWith(objective.id + ":")).toBe(true);
  }
  expect(page.container.textContent).not.toContain(objective.material);
  const order = [...page.container.querySelectorAll("[data-palace-concept]")].map(n => n.getAttribute("data-palace-concept"));
  click("Create my own");
  expect([...page.container.querySelectorAll("[data-palace-concept]")].map(n => n.getAttribute("data-palace-concept"))).toEqual(order);
  expect(screen.getByRole("button", { name: "Review my route" }).hasAttribute("disabled")).toBe(true);
});

it("uses different scenes and justified variable counts across every compatible objective", () => {
  const all = objectives.flatMap(o => economicsPalaceObjectives(o.topicId, [o.id])[0].concepts);
  expect(new Set(all.map(c => c.scene)).size).toBe(all.length);
  expect(new Set(objectives.map(o => economicsPalaceObjectives(o.topicId, [o.id])[0].concepts.length)).size).toBeGreaterThan(2);
  expect(objectives).toHaveLength(43);
  for (const p of economicsPacks) expect(economicsMethodGap("memory-palace", p.topicId)).toBeFalsy();
  expect(economicsPalaceObjectives("unknown", [objectives[0].id])).toEqual([]);
});

it("covers every eligible objective through real allocated Lab/Match forms without changing any question or material", () => {
  const covered = new Set<string>();
  for (const pack of economicsPacks) for (const phase of ["lab", "match"] as const) {
    const pool = phase === "lab" ? pack.lab : pack.verification;
    const sets = phase === "lab" ? trainingLabContentSets["memory-palace"] : trainingMatchContentSets["memory-palace"];
    const base = economicsAssignments(["memory-palace"], phase, pack.topicId, "mapped-1")[0];
    for (let offset = 0; offset <= pool.length - 5; offset++) {
      const data = getTrainingContentSet<SpatialMemoryEngineData>(sets, base + (offset ? `-q${offset}` : "")).data;
      const before = JSON.stringify(data);
      const groups = palaceForRuntime(data.runtime);
      expect(groups.length).toBeGreaterThan(0);
      expect(groups.flatMap(g => g.concepts).every(c => Boolean(c.location))).toBe(true);
      groups.forEach(g => covered.add(g.objectiveId));
      expect(JSON.stringify(data)).toBe(before);
    }
  }
  expect([...covered].sort()).toEqual(objectives.map(o => o.id).sort());
});

function draft(topic = "1.5") {
  const d = createTrainingDraft({ owner: { kind: "user", uid: "palace-owner-a" }, mode: "manual", selectedMethods: ["memory-palace"], economicsTopicId: topic, economicsActivityVersion: "mapped-1" });
  d.labContentSetIds = economicsAssignments(["memory-palace"], "lab", topic, "mapped-1");
  d.section = 4; d.phase = "lab";
  d.completed.methodIntroduction = { methods: ["memory-palace"], correct: 1, total: 1, score: 1 };
  return d;
}
function Lab({ initial = draft().internalState, capture, done = () => {} }: { initial?: TrainingInternalState; capture: (s: TrainingInternalState) => void; done?: (result: MethodExperimentResult) => void }) {
  const [state, setState] = useState(initial);
  const id = draft().labContentSetIds[0];
  return <TrainingProgressStateProvider state={state} onChange={s => { setState(s); capture(s); }}>{getMethodDefinition("memory-palace").renderLab(id, done)}</TrainingProgressStateProvider>;
}

it("completes lesson -> example -> unaided recall -> unchanged questions and result", () => {
  const id = draft().labContentSetIds[0], data = getTrainingContentSet(trainingLabContentSets["memory-palace"], id).data;
  const done = vi.fn(); let snapshot: TrainingInternalState = {};
  render(<Lab capture={s => { snapshot = s; }} done={done} />);
  click("Start experiment");
  expect(document.querySelector(".economics-reading-objective")).toBeTruthy();
  click("Continue"); click("Use this example");
  expect(document.querySelector(".economics-study-layout, .memory-pair")).toBeNull();
  click("I've pictured them");
  expect(document.querySelector(".palace-station")).toBeNull();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Unaided economic recall." } });
  click("Continue to test");
  expect(screen.queryByRole("button", { name: "Check source" })).toBeNull();
  for (const [i, q] of data.questions.entries()) { click(q.correct); click(i === data.questions.length - 1 ? "Finish test" : "Next question"); }
  for (const button of screen.getAllByRole("button", { name: "3" })) fireEvent.click(button);
  click("Complete experiment");
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ method: "memory-palace", correct: 5, total: 5, score: 1 }));
  const d = draft(); d.internalState = snapshot;
  expect(validateTrainingDraft(d), JSON.stringify(validateTrainingDraft(d))).toMatchObject({ valid: true });
});

it("persists custom setting, locations, scenes and review without shifting existing slots", async () => {
  const d = draft(), id = d.labContentSetIds[0], scope = `lab:memory-palace:${id}`;
  let snapshot: TrainingInternalState = { ...d.internalState, [scope]: { slots: ["encode"], named: {} } };
  const page = render(<Lab initial={snapshot} capture={s => { snapshot = s; }} />);
  click("Create my own");
  fireEvent.change(screen.getByLabelText(/Familiar setting/), { target: { value: "Imagined school" } });
  for (const input of screen.getAllByLabelText(/^Station \d+ location$/)) fireEvent.change(input, { target: { value: "School room " + input.id } });
  for (const input of screen.getAllByLabelText(/^Station \d+ unusual mental scene$/)) fireEvent.change(input, { target: { value: "My enormous imaginary object moves here." } });
  click("Review my route");
  await Promise.resolve();
  d.internalState = snapshot;
  expect(validateTrainingDraft(d), JSON.stringify(validateTrainingDraft(d))).toMatchObject({ valid: true });
  const restored = decodeFirestoreTrainingDraft(encodeFirestoreTrainingDraft(d));
  expect(restored).toEqual(d);
  page.unmount();
  render(<Lab initial={d.internalState} capture={() => {}} />);
  expect(screen.getByText("Your route: Imagined school")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Review my route" })).toBeNull();
  click("I've pictured them");
  expect(screen.queryByText("My enormous imaginary object moves here.")).toBeNull();
  expect(snapshot[scope].slots[0]).toBe("encode");
  expect(snapshot[scope].slots.length).toBeLessThanOrEqual(8);
});

it("rejects forged facts, unknown concepts, unbounded routes and keys on other methods", () => {
  const o = objectives[0], group = economicsPalaceObjectives(o.topicId, [o.id])[0], ids = group.concepts.map(c => c.id);
  const base = emptyPalaceRoute();
  expect(isPalaceRouteDraft(base, ids)).toBe(true);
  expect(isPalaceRouteDraft({ ...base, facts: ["wrong"] }, ids)).toBe(false);
  expect(isPalaceRouteDraft({ ...base, locations: { stranger: "Desk" } }, ids)).toBe(false);
  expect(isPalaceRouteDraft({ ...base, setting: "x".repeat(81) }, ids)).toBe(false);
  expect(isPalaceRouteDraft({ ...base, choice: "custom", reviewed: true }, ids)).toBe(false);
  const d = draft(), scope = `lab:memory-palace:${d.labContentSetIds[0]}`;
  d.internalState[scope] = { slots: ["encode"], named: { "memory-palace-route": { route: { ...base, locations: { stranger: "Desk" } } } } };
  expect(validateTrainingDraft(d).valid).toBe(false);
  const other = createTrainingDraft({ owner: { kind: "guest" }, mode: "manual", selectedMethods: ["active-recall"], economicsTopicId: "1.5", economicsActivityVersion: "mapped-1" });
  other.section = 4; other.phase = "lab";
  other.completed.methodIntroduction = { methods: ["active-recall"], correct: 1, total: 1, score: 1 };
  other.labContentSetIds = economicsAssignments(["active-recall"], "lab", "1.5", "mapped-1");
  other.internalState[`lab:active-recall:${other.labContentSetIds[0]}`] = { slots: ["study"], named: { "memory-palace-route": { route: base } } };
  expect(validateTrainingDraft(other).valid).toBe(false);
});

it("keeps the Match lesson, route and unaided verification separate", () => {
  const id = economicsAssignments(["memory-palace"], "match", "1.4", "mapped-1")[0];
  const data = getTrainingContentSet<SpatialMemoryEngineData>(trainingMatchContentSets["memory-palace"], id).data;
  const done = vi.fn();
  function Match() {
    const [state, setState] = useState<TrainingInternalState>({});
    return <TrainingProgressStateProvider state={state} onChange={setState}>{getMethodDefinition("memory-palace").renderMatch(id, .6, done)}</TrainingProgressStateProvider>;
  }
  render(<Match />);
  expect(document.querySelector(".economics-reading-objective")).toBeTruthy();
  click("Build my route"); click("Use this example");
  expect(document.querySelector(".economics-study-layout")).toBeNull();
  expect(screen.getByText(/Hundreds of miniature shoppers/)).toBeTruthy();
  click("I've pictured them");
  expect(document.querySelector(".palace-station, .economics-study-layout")).toBeNull();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Recall without the route." } }); click("Continue to test");
  for (const [i, q] of data.questions.entries()) { click(q.correct); click(i === data.questions.length - 1 ? "Finish test" : "Next question"); }
  click("3"); click("Complete verification");
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ method: "memory-palace", firstScore: .6, verificationScore: 1 }));
});

it("clears custom route state when the existing owner boundary remounts Training", async () => {
  const group = economicsPalaceObjectives("1.4", ["ec9708-objective-1.4.1"]);
  function Owner({ owner }: { owner: string }) {
    const [state, setState] = useState<TrainingInternalState>({});
    return <TrainingProgressStateProvider state={state} onChange={setState}><TrainingStateScope name={owner}><EconomicsMemoryPalace objectives={group} onReady={() => {}} /></TrainingStateScope></TrainingProgressStateProvider>;
  }
  const page = render(<Owner key="a" owner="a" />); click("Create my own");
  fireEvent.change(screen.getByLabelText(/Familiar setting/), { target: { value: "Private route A" } });
  await Promise.resolve();
  page.rerender(<Owner key="b" owner="b" />);
  expect(screen.queryByDisplayValue("Private route A")).toBeNull();
  expect(screen.getByRole("button", { name: "Create my own" }).getAttribute("aria-pressed")).toBe("false");
});

it("keeps the full-width route CSS independent of the old narrow pairing grid", () => {
  const css = compile("src/quiz/economics9708/EconomicsMemoryPalace.scss").css;
  expect(css).toContain("grid-template-columns: minmax(0, 1fr)");
  expect(css).not.toMatch(/grid-template-columns:.*(?:auto auto|repeat\(2)/);
  expect(css).toContain("var(--lightblue)"); expect(css).toContain("var(--energetic--yellow)");
});
