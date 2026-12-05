// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import YourStudyStrategy from "./YourStudyStrategy";
import { economicsEvidenceFixture } from "../../test-support/economicsEvidenceFixtures";
import { digest, validateCompletion } from "../../backend/trainingCompletionContract";
import { buildAcceptedProfilePreview } from "../services/acceptedProfilePreview";
import { strategyEvidenceSnapshot } from "../services/cumulativeProfileReader";
import { freezeLearningPolicy } from "../quiz/economics9708/learningIntelligencePolicy";
import { PILLAR_TAXONOMY_VERSION, LOCAL_ACADEMIC_TAXONOMY_VERSION } from "../quiz/economics9708/learningPillars";
import { recommendEconomicsStudy } from "../quiz/economics9708/studyRecommendations";
import { individualStudyLink } from "../services/individualStudyHandoff";
import { readFileSync } from "node:fs";
import { localLearningDecisionContext } from "../services/learningIntelligenceConfig";
const mock = vi.hoisted(() => ({ auth: { currentUser: { uid: "pillar-ui-owner" } as User | null }, objectiveId: undefined as string | undefined }));
vi.mock("../firebase", () => ({ auth: mock.auth }));
vi.mock("../services/localCumulativeProfileConfig", () => ({ localCumulativeProfileConfig: () => null }));
// Select internal task contexts for the explanation cases, keeping the real
// engine, canonical classifications and the whole-topic production UI intact.
vi.mock("../services/learningIntelligenceConfig", async importOriginal => {
  const actual = await importOriginal<typeof import("../services/learningIntelligenceConfig")>();
  return { ...actual, localLearningDecisionContext: (...args: Parameters<typeof actual.localLearningDecisionContext>) => {
    const context = actual.localLearningDecisionContext(...args);
    return context && mock.objectiveId ? { ...context, objectiveId: mock.objectiveId } : context;
  } };
});
function fixture(empty = false) {
  const request = economicsEvidenceFixture({ methods: ["one-sentence"] });
  request.economicsResponses!.taskClassificationVersion = PILLAR_TAXONOMY_VERSION;
  const v = validateCompletion("pillar-ui-owner", request, "2026-11-05T10:00:00.000Z"), id = "session-" + digest(request.sessionId);
  const rows = empty ? [] : [{ id, data: { schemaVersion: 1, evidence: v.evidence, objectiveEvidence: v.objectiveEvidence, requestHash: v.requestHash,
    receipt: { schemaVersion: 2, status: "accepted", sessionId: request.sessionId, mode: request.mode, evidenceId: id,
      requestHash: v.requestHash, recordedAt: "2026-11-05T10:00:00.000Z", lifecycleEpoch: 1, acceptedRevision: 1,
      legacyAssessmentId: null, legacyProfileUpdated: false } } }];
  const view = buildAcceptedProfilePreview("pillar-ui-owner", rows, []);
  const source = strategyEvidenceSnapshot("pillar-ui-owner", view, rows, "accepted-history");
  expect(source?.rows).toHaveLength(empty ? 0 : 1);
  return { ...view, pending: [], browserStorageVerified: true, strategyEvidence: source };
}
beforeEach(() => { vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_LEARNING_INTELLIGENCE", "six-pillars-local"); mock.auth.currentUser = { uid: "pillar-ui-owner" } as User; mock.objectiveId = undefined; });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });
it("shows v3 curriculum advice and pillar reasoning on normal localhost without a synthetic reader or login", () => {
  const env = Object.fromEntries(readFileSync(".env.development", "utf8").split(/\r?\n/)
    .filter(line => line.startsWith("VITE_LEARNING_INTELLIGENCE")).map(line => line.split("=", 2)));
  vi.stubEnv("VITE_LEARNING_INTELLIGENCE", env.VITE_LEARNING_INTELLIGENCE);
  vi.stubEnv("VITE_LEARNING_INTELLIGENCE_CLASSIFICATION", env.VITE_LEARNING_INTELLIGENCE_CLASSIFICATION);
  mock.objectiveId = "ec9708-objective-2.5.3";
  const context = localLearningDecisionContext(undefined)!;
  expect(context.policy.taxonomy).toBe(LOCAL_ACADEMIC_TAXONOMY_VERSION);
  const expected = recommendEconomicsStudy("pillar-ui-owner", "2.5", [], context);
  if (expected.status !== "recommended") throw new Error("Expected safe curriculum-only advice");
  render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Economics topic"), { target: { value: "2.5" } });
  const section = within(screen.getByRole("region", { name: "Your Study Strategy" }));
  expect(section.getByText("No qualified personal assessment evidence is available for this focus.")).toBeTruthy();
  const why = section.getByRole("heading", { name: "Why this method?" }).parentElement!;
  expect(section.getByLabelText("Learning focus").textContent).toContain(expected.recommendation.objectiveLabel);
  expect(why.textContent).toContain("understanding ideas");
  expect(section.getByText("No qualified personal assessment evidence is available for this focus.")).toBeTruthy();
  expect(section.getByRole("link", { name: /^Practise with/ }).getAttribute("href")).toBe(individualStudyLink(expected.recommendation));
  expect(section.queryByText(/Synthetic private reflection|Recorded assessment evidence/)).toBeNull();
});
it("keeps the candidate surplus-change reasoning and Training handoff in the existing disclosure", () => {
  mock.objectiveId = "ec9708-objective-2.5.3";
  vi.stubEnv("VITE_LEARNING_INTELLIGENCE_CLASSIFICATION", "academic-candidate-3");
  const data = fixture(true), policy = { ...freezeLearningPolicy(), taxonomy: LOCAL_ACADEMIC_TAXONOMY_VERSION };
  const result = recommendEconomicsStudy("pillar-ui-owner", "2.5", [], { policy, source: "authorized-local-accepted", objectiveId: mock.objectiveId });
  if (result.status !== "recommended") throw new Error("Expected safe qualitative advice");
  const r = result.recommendation;
  expect(r.intelligence!.task.primary).not.toBe("CALCULATE");
  render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={data} policyPin={policy} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Economics topic"), { target: { value: "2.5" } });
  const section = within(screen.getByRole("region", { name: "Your Study Strategy" }));
  const why = section.getByRole("heading", { name: "Why this method?" }).parentElement!;
  expect(section.getByLabelText("Learning focus").textContent).toContain(r.objectiveLabel);
  expect(why.textContent).toContain("understanding ideas");
  expect(section.getByText("No qualified personal assessment evidence is available for this focus.")).toBeTruthy();
  expect(section.getByRole("link", { name: /^Practise with/ }).getAttribute("href")).toBe(individualStudyLink(r));
  expect(section.queryByRole("combobox", { name: /objective/i })).toBeNull();
});
it("renders canonical tasks, qualified progress and cross-topic influence through the existing strategy and handoff", () => {
  render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={fixture()} policyPin={freezeLearningPolicy()} /></MemoryRouter>);
  const section = within(screen.getByRole("region", { name: "Your Study Strategy" }));
  expect(section.getByRole("article", { name: "Suggested study method" }).getAttribute("data-classification-version")).toBe(PILLAR_TAXONOMY_VERSION);
  fireEvent.change(section.getByLabelText("Economics topic"), { target: { value: "2.5" } });
  expect(section.getByText(/^This focus involves interpreting diagrams or results/)).toBeTruthy();
  expect(section.getByText(/A related recorded task helped suggest this method/)).toBeTruthy();
  const link = section.getByRole("link", { name: "Practise with 1 sentence" });
  expect(link.getAttribute("href")).toContain("/training/choose?"); expect(link.getAttribute("href")).toContain("economics=2.5");
  expect(section.queryByRole("combobox", { name: /objective/i })).toBeNull();
  expect(section.queryByText(/ec9708-objective|Synthetic private reflection/)).toBeNull();
  expect(section.getByText(/It cannot prove mastery, improvement, a method's effect or your best method/)).toBeTruthy();
  const why = section.getByRole("heading", { name: "Why this method?" }).parentElement!;
  expect(section.getByText(/^This focus involves interpreting diagrams or results and understanding ideas/)).toBeTruthy();
  expect(why.textContent).toContain("expressing the central idea in one accurate sentence");
  expect(section.getByText(/A related recorded task helped suggest this method/)).toBeTruthy();
  expect(section.queryByText("No qualified personal assessment evidence is available for this focus.")).toBeNull();
});
it.each([
  ["1.5", "ec9708-objective-1.5.1", "Remember", "active-recall", "retrieving the material without looking"],
  ["2.2", "ec9708-objective-2.2.2", "Calculate", "divide-steps", "breaking the process into smaller steps"],
  ["1.5", "ec9708-objective-1.5.4", "Interpret", "feynman", "explaining the concept in your own words"]
])("explains the real %s/%s task in the existing disclosure without changing its method or handoff", (topic, objectiveId, pillar, method, procedure) => {
  mock.objectiveId = objectiveId;
  const data = fixture(true), result = recommendEconomicsStudy("pillar-ui-owner", topic, [], {
    policy: freezeLearningPolicy(), source: "authorized-local-accepted", objectiveId
  });
  expect(result.status).toBe("recommended"); if (result.status !== "recommended") throw new Error("Expected canonical advice");
  expect(result.recommendation.methodId).toBe(method);
  render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={data} policyPin={freezeLearningPolicy()} /></MemoryRouter>);
  if (topic !== "1.5") fireEvent.change(screen.getByLabelText("Economics topic"), { target: { value: topic } });
  const section = within(screen.getByRole("region", { name: "Your Study Strategy" }));
  const why = section.getByRole("heading", { name: "Why this method?" }).parentElement!;
  expect(section.getByLabelText("Learning focus").textContent).toContain(result.recommendation.objectiveLabel);
  expect(why.textContent).toContain(({ Remember: "remembering key information", Calculate: "working through calculations", Interpret: "interpreting diagrams or results" })[pillar as "Remember" | "Calculate" | "Interpret"]);
  expect(why.textContent).toContain(procedure);
  expect(section.getByText("No qualified personal assessment evidence is available for this focus.")).toBeTruthy();
  expect(section.queryByText(/A related recorded task helped/)).toBeNull();
  if (objectiveId === "ec9708-objective-1.5.1") {
    expect(section.getByText(/This covers one task, not the whole topic/)).toBeTruthy();
    expect(why.textContent).not.toContain("with Interpret as supporting tasks"); // Objective coverage is not this question's secondary tag.
  }
  if (pillar === "Interpret") expect(section.getByText(/^This focus involves interpreting diagrams or results and understanding ideas/)).toBeTruthy();
  expect(section.getByRole("link", { name: /^Practise with/ }).getAttribute("href")).toBe(individualStudyLink(result.recommendation));
});
it("keeps the existing safe explanation when the result has no six-pillar classification", () => {
  vi.stubEnv("VITE_LEARNING_INTELLIGENCE", "");
  const data = fixture(true), result = recommendEconomicsStudy("pillar-ui-owner", "1.5", []);
  expect(result.status).toBe("recommended"); if (result.status !== "recommended") throw new Error("Expected fallback");
  expect(result.recommendation.intelligence).toBeUndefined();
  render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={data} /></MemoryRouter>);
  const why = screen.getByRole("heading", { name: "Why this method?" }).parentElement!;
  expect(why.textContent).toContain("suits this focus because");
  expect(why.textContent).not.toContain("mainly involves");
  expect(screen.getByRole("link", { name: /^Practise with/ }).getAttribute("href")).toBe(individualStudyLink(result.recommendation));
});
it("clears the advice immediately on account switching and keeps the feature off outside its local gate", () => {
  const data = fixture();
  const page = render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={data} /></MemoryRouter>);
  expect(screen.getByRole("article", { name: "Suggested study method" }).getAttribute("data-classification-version")).toBeTruthy();
  mock.auth.currentUser = { uid: "other-owner" } as User;
  page.rerender(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="other-owner" snapshot={data} /></MemoryRouter>);
  expect(screen.queryByRole("article", { name: "Suggested study method" })?.getAttribute("data-classification-version") ?? null).toBeNull();
  vi.stubEnv("VITE_LEARNING_INTELLIGENCE", ""); mock.auth.currentUser = { uid: "pillar-ui-owner" } as User;
  page.rerender(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={data} /></MemoryRouter>);
  expect(screen.queryByRole("article", { name: "Suggested study method" })?.getAttribute("data-classification-version") ?? null).toBeNull();
});

it("requires a whole-topic choice and can clear the recommendation without changing saved evidence", () => {
  const data = fixture(), before = structuredClone(data);
  render(<MemoryRouter initialEntries={["/training/profile"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={data} /></MemoryRouter>);
  const section = within(screen.getByRole("region", { name: "Your Study Strategy" }));
  expect(section.getByLabelText("Economics topic")).toHaveProperty("value", "");
  expect(section.queryByRole("article")).toBeNull(); expect(section.queryByRole("link")).toBeNull();
  fireEvent.change(section.getByLabelText("Economics topic"), { target: { value: "1.5" } });
  expect(section.getAllByRole("article")).toHaveLength(1);
  expect(section.getByRole("heading", { name: "Why this method?" })).toBeTruthy();
  for (const clutter of [/Learning task:/, /How to use/, /Explore this part/, /Why was this suggested/, /Recorded concept answers/]) expect(section.queryByText(clutter)).toBeNull();
  expect(section.getByText("Task-based evidence")).toBeTruthy(); expect(section.getByText("Personal evidence")).toBeTruthy();
  fireEvent.change(section.getByLabelText("Economics topic"), { target: { value: "" } });
  expect(section.queryByRole("article")).toBeNull(); expect(data).toEqual(before);
});
it.each(["economics=unknown", "economics=1.5&economics=2.2"])("ignores invalid or ambiguous navigation topics: %s", search => {
  render(<MemoryRouter initialEntries={[`/training/profile?${search}`]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={fixture(true)} /></MemoryRouter>);
  expect(screen.getByLabelText("Economics topic")).toHaveProperty("value", "");
  expect(screen.queryByRole("article", { name: "Suggested study method" })).toBeNull();
});
it("clears a manually chosen topic when the authenticated owner changes", () => {
  const page = render(<MemoryRouter initialEntries={["/training/profile"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={fixture(true)} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Economics topic"), { target: { value: "2.2" } });
  expect(screen.getByRole("article", { name: "Suggested study method" })).toBeTruthy();
  mock.auth.currentUser = { uid: "another-owner" } as User;
  page.rerender(<MemoryRouter initialEntries={["/training/profile"]}><YourStudyStrategy ownerUid="another-owner" /></MemoryRouter>);
  expect(screen.getByLabelText("Economics topic")).toHaveProperty("value", "");
  expect(screen.queryByRole("article", { name: "Suggested study method" })).toBeNull();
});
it("labels an empty synthetic source without inventing assessment results", () => {
  const data = fixture(true);
  data.strategyEvidence!.scope = "published-generation";
  render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={data} /></MemoryRouter>);
  expect(screen.getByText("Synthetic preview only — not verified personal evidence.")).toBeTruthy();
  expect(screen.queryByText(/synthetic test results|Your recorded assessment answers/)).toBeNull();
});

it("never renders a gift on the Profile, even when the AI Suggestion gift is enabled", () => {
  vi.stubEnv("VITE_AI_SUGGESTION_GIFT", "local-only");
  render(<MemoryRouter initialEntries={["/training/profile?economics=1.5"]}><YourStudyStrategy ownerUid="pillar-ui-owner" snapshot={fixture(true)} /></MemoryRouter>);
  expect(screen.queryByRole("button", { name: "Open your study suggestion" })).toBeNull();
  expect(screen.getByRole("link", { name: /^Practise with/ })).toBeTruthy();
});
