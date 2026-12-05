// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import LatestProfileDashboard from "./LatestProfileDashboard";
import CumulativeProfileDashboard from "./CumulativeProfileDashboard";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import { savedProfileConsistencyFixture } from "../../test-support/savedProfileConsistencyFixture";
import { buildSavedLearningProfileView } from "../quiz/savedLearningProfileView";
import { savedProfileAssistantContext, questionContext } from "../services/profileAssistantContext";
import { cumulativeProfileAssistantContext } from "../services/profileAssistantContext";
import { syntheticProfileSnapshot } from "../services/syntheticProfilePreview";
import { compile } from "sass";
import { parse } from "postcss";
import type { ProfileAssistantContext, ProfileChatConnector } from "../services/profileAssistantContext";
vi.mock("../firebase", () => ({ auth: { currentUser: null }, db: {} }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); Reflect.deleteProperty(window, "matchMedia"); });
function fixture() {
  const f = savedProfileConsistencyFixture();
  const manual = { uid: "consistency-student", ownerUid: "consistency-student", records: f.records, assessments: f.page.assessments,
    loading: false, error: null, hasMore: false, loadMore: vi.fn(), refresh: vi.fn() };
  return { f, manual, view: buildSavedLearningProfileView(manual.uid, f.profile, manual) };
}
const context = (): ProfileAssistantContext => ({ ownerUid: "a", scope: "test", facts: [{ id: "score", label: "Active Recall Lab", value: .65, unit: "ratio", correct: 13, total: 20,
  source: "legacy individual practice", date: "2026-11-01T10:00:00.000Z", definition: "Recorded task score, not mastery." }], limitations: ["Outside study is unknown."] });
function open() { fireEvent.click(screen.getByRole("button", { name: "AI chat" })); }
async function ask(question: string) { fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: question } }); fireEvent.click(screen.getByRole("button", { name: "Send" })); }

it("replaces the actual profile's white rail with a collapsed chat tab and main-content section selector", () => {
  const { f, manual } = fixture();
  render(<MemoryRouter><LatestProfileDashboard ownerUid={manual.uid} profile={f.profile} manual={manual} cumulativeAvailable={false} /></MemoryRouter>);
  expect(document.querySelector(".profile-rail")).toBeNull();
  expect(document.querySelector(".profile-chat-panel")).toBeNull();
  const nav = screen.getByRole("navigation", { name: "Learning profile sections" });
  expect(nav.closest(".profile-content")).toBeTruthy();
  expect(within(nav).getAllByRole("link")).toHaveLength(4);
  fireEvent.click(within(nav).getByRole("link", { name: /History/ }));
  expect(within(nav).getByRole("link", { name: /History/ }).getAttribute("aria-current")).toBe("location");
  open();
  expect(screen.getByText(/AI chat is unavailable right now/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
  expect(screen.queryByRole("article", { name: "AI response" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Collapse profile chat" }));
  expect(document.querySelector(".profile-chat-panel")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "AI chat" }));
});

it("renders one connected checkpoint per real saved record, with original chronology and private details", () => {
  const { f, manual, view } = fixture();
  render(<MemoryRouter><LatestProfileDashboard ownerUid={manual.uid} profile={f.profile} manual={manual} cumulativeAvailable={false} /></MemoryRouter>);
  const path = screen.getByRole("list", { name: "Recorded learning journey" });
  expect([...path.querySelectorAll(".profile-journey-step")].map(n => n.getAttribute("data-history-key"))).toEqual(view.history.map(h => h.key));
  expect(path.querySelectorAll(".profile-checkpoint-node")).toHaveLength(3);
  expect(path.textContent).not.toMatch(/\bXP\b|level unlocked|mastered/i);
  expect(screen.queryByText(/PRIVATE consistency-student/)).toBeNull();
  const checkpoint = path.querySelector<HTMLDetailsElement>("details")!;
  expect(checkpoint.open).toBe(false); fireEvent.click(checkpoint.querySelector("summary")!); expect(checkpoint.open).toBe(true);
  const details = within(checkpoint);
  expect(details.getByText("100%")).toBeTruthy();
  fireEvent.click(details.getByRole("button", { name: "Show private reflection" }));
  expect(screen.getByText("PRIVATE consistency-student practice 2")).toBeTruthy();
  fireEvent.click(details.getByRole("button", { name: "Ask AI about this checkpoint" }));
  expect(document.querySelector(".profile-chat-panel")).toBeTruthy();
  expect(screen.getByLabelText("Ask about your profile").getAttribute("disabled")).not.toBeNull();
});

it("uses a mock connector for genuinely different questions, with bounded facts and no invented denominator", async () => {
  const source = context(), send = vi.fn<ProfileChatConnector["send"]>()
    .mockResolvedValueOnce({ text: "The recorded task result is 13 correct answers out of 20, or 65%.", factIds: ["score"] })
    .mockResolvedValueOnce({ text: "It does not demonstrate mastery or a causal method effect.", factIds: ["score"] });
  render(<div className="cumulative-profile"><ProfileAssistantLayout context={source} connector={{ send }}>Profile</ProfileAssistantLayout></div>); open();
  await ask("Why is my score 65%?"); await screen.findByText(/13 correct answers out of 20/);
  await ask("Does my Active Recall result demonstrate mastery?"); await screen.findByText(/does not demonstrate mastery/);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][0].context.facts[0]).toMatchObject({ value: .65, correct: 13, total: 20, source: "legacy individual practice" });
  expect(send.mock.calls[1][0].messages.length).toBeGreaterThan(1);
});

it("reports connector errors and rejects fabricated source references", async () => {
  const send = vi.fn<ProfileChatConnector["send"]>().mockResolvedValue({ text: "A claim with an unknown source", factIds: ["other-user"] });
  render(<ProfileAssistantLayout context={context()} connector={{ send }}>Profile</ProfileAssistantLayout>); open();
  await ask("Explain my score 65%"); await screen.findByRole("alert");
  expect(screen.queryByText("A claim with an unknown source")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry last question" }));
  expect((screen.getByLabelText("Ask about your profile") as HTMLTextAreaElement).value).toBe("Explain my score 65%");
});

it("fences pending responses and clears conversation on account/profile changes", async () => {
  let resolve!: (value: { text: string; factIds: string[] }) => void;
  const send = vi.fn<ProfileChatConnector["send"]>().mockReturnValue(new Promise(done => { resolve = done; })), connector = { send };
  const page = render(<ProfileAssistantLayout context={context()} connector={connector}>A</ProfileAssistantLayout>); open(); await ask("Explain my score 65%");
  expect(screen.getByText("Thinking…")).toBeTruthy();
  page.rerender(<ProfileAssistantLayout context={{ ownerUid: "b", scope: "new", facts: [], limitations: [] }} connector={connector}>B</ProfileAssistantLayout>);
  expect(screen.queryByText("Explain my score 65%")).toBeNull();
  expect(send.mock.calls[0][1].aborted).toBe(true);
  await act(async () => resolve({ text: "Private A reply", factIds: ["score"] }));
  expect(screen.queryByText("Private A reply")).toBeNull();
});

it("shows a dismissible mobile dialog and restores keyboard focus and page scrolling", () => {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
  render(<ProfileAssistantLayout context={context()}>Profile</ProfileAssistantLayout>); open();
  const dialog = screen.getByRole("dialog", { name: "Ask about your learning profile" });
  expect(dialog.getAttribute("aria-modal")).toBe("true"); expect(document.body.style.overflow).toBe("hidden");
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull(); expect(document.body.style.overflow).toBe("");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "AI chat" }));
});

it("excludes reflection, raw payloads and other owners from assistant facts", () => {
  const { view, f, manual } = fixture(), facts = savedProfileAssistantContext(view);
  expect(JSON.stringify(questionContext(facts, "Explain my Active Recall result"))).not.toMatch(/PRIVATE|payloadJSON|reflectionText/);
  const other = savedProfileAssistantContext(buildSavedLearningProfileView("other", null, manual));
  expect(other.facts).toEqual([]);
  const unknown = savedProfileAssistantContext(buildSavedLearningProfileView(manual.uid, { ...f.profile, baseline: { memoryScore: .65, understandingScore: .5 } }, manual));
  expect(questionContext(unknown, "Why 65%?").facts.find(x => x.id === "baseline-memory")).toMatchObject({ value: .65, correct: null, total: null, date: null });
});

it("keeps cumulative fixture/accepted/published counts and owner boundaries explicit", () => {
  const data = { ...syntheticProfileSnapshot("student-a"), publication: { kind: "synthetic-emulator-publication" as const, authority: "NOT VERIFIED" as const, publication: "published" as const, generationId: "e".repeat(64), acceptedSessions: 16, publishedSessions: 14, pendingSessions: 2, publishedAt: "2026-11-01T10:00:00Z" } };
  const own = cumulativeProfileAssistantContext("stage4f-synthetic-student-a", data);
  expect(own.scope).toContain("production authority NOT VERIFIED");
  expect(own.facts.find(f => f.id === "accepted")?.value).toBe(16);
  expect(own.facts.find(f => f.id === "published")?.value).toBe(14);
  expect(own.facts.find(f => f.id === "pending")?.value).toBe(2);
  expect(own.facts.find(f => f.id === "sessions")?.source).toContain("synthetic fixture");
  expect(cumulativeProfileAssistantContext("student-b", data).facts).toEqual([]);
  expect(JSON.stringify(questionContext(own, "Explain my results"))).not.toMatch(/reflectionText|PRIVATE|payloadJSON/);
});

it("requires a fresh deliberate Reflection reveal after the same owner's profile refresh", () => {
  const page = render(<MemoryRouter><CumulativeProfileDashboard ownerUid="stage4f-synthetic-student-a" data={syntheticProfileSnapshot("student-a")} refresh={() => {}} /></MemoryRouter>);
  const first = screen.getAllByRole("button", { name: "Show private reflection", hidden: true })[0].closest("details")!;
  fireEvent.click(first.querySelector("summary")!);
  fireEvent.click(within(first).getByRole("button", { name: "Show private reflection" }));
  expect(screen.getByText(/Synthetic private reflection for student-a/)).toBeTruthy();
  page.rerender(<MemoryRouter><CumulativeProfileDashboard ownerUid="stage4f-synthetic-student-a" data={syntheticProfileSnapshot("student-a")} refresh={() => {}} /></MemoryRouter>);
  expect(screen.queryByText(/Synthetic private reflection for student-a/)).toBeNull();
});

it("keeps pane/drawer and checkpoint styling scoped and readable without the former timeline border", () => {
  const css = compile("src/components/ProfileExperience.scss").css, sheet = parse(css);
  const declarations: Record<string, Record<string, string>> = {};
  sheet.walkRules(rule => { const values: Record<string, string> = {}; rule.walkDecls(d => { values[d.prop] = d.value; }); declarations[rule.selector] = { ...declarations[rule.selector], ...values }; });
  expect(declarations[".cumulative-profile .cumulative-history.profile-journey"]).toMatchObject({ padding: "0", "border-left": "0" });
  expect(css).toContain("grid-template-columns: 3rem minmax(0, 1fr)");
  expect(css).toContain("grid-template-columns: clamp(280px, var(--profile-chat-width, 23%), 40vw) minmax(0, 1fr)");
  expect(css).toContain("width: min(92vw, 28rem)");
  expect(css).toContain("prefers-reduced-motion: reduce");
  expect(css).toContain("background: var(--energetic--yellow)"); expect(css).toContain("background: var(--darker-black)");
});
