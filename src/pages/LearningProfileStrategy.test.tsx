// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import type { CumulativeProfileSnapshot } from "../services/cumulativeProfileReader";
import { economicsStrategyFixture } from "../../test-support/economicsStrategyUIFixtures";

const mocks = vi.hoisted(() => ({ auth: { currentUser: null as User | null }, local: true, snapshot: null as CumulativeProfileSnapshot | null,
  read: vi.fn(), refresh: vi.fn(), legacyProfile: true }));
vi.mock("../firebase", () => ({ auth: mocks.auth, db: {} }));
vi.mock("../HEADER/header", () => ({ default: () => <nav aria-label="Main navigation" /> }));
vi.mock("../services/localCumulativeProfileConfig", () => ({ localCumulativeProfileConfig: () => mocks.local ? { acceptedPreview: true } : null }));
vi.mock("../services/localCumulativeProfile", () => ({ getLocalCumulativeProfileReader: () => (uid: string) => mocks.read(uid) }));
vi.mock("../hooks/useUserProfile", () => ({ useUserProfile: () => ({ user: mocks.auth.currentUser, loading: false,
  learningProfile: mocks.legacyProfile ? { strongestVerifiedMethod: null, preferredMethod: null, recommendedMethods: [], methodEvidence: [],
    baseline: { memoryScore: .5, understandingScore: .75 }, methodKnowledgeScore: 1, priority: "performance" } : null }) }));
vi.mock("../hooks/useManualTrainingHistory", () => ({ useManualTrainingHistory: () => ({ records: [], assessments: [], loading: false, error: null,
  hasMore: false, loadMore: () => {}, refresh: () => {} }) }));
vi.mock("../hooks/useCumulativeProfile", () => ({ useCumulativeProfile: () => ({ uid: mocks.auth.currentUser?.uid ?? null, data: mocks.snapshot,
  loading: false, signedOut: !mocks.auth.currentUser, error: null, refresh: mocks.refresh, publishSynthetic: vi.fn() }) }));
import LearningProfilePage from "./LearningProfilePage";
// Preload the real lazy panel outside individual tests' assertion timers.
// Route rendering still uses the actual lazy/Suspense production integration.
import "../components/YourStudyStrategy";

function Location() { const location = useLocation(); return <output data-testid="location">{JSON.stringify({ pathname: location.pathname, search: location.search, state: location.state })}</output>; }
function App({ latest = false, topic = "1.5" }: { latest?: boolean; topic?: string }) {
  const query = new URLSearchParams(latest ? { view: "latest" } : {}); if (topic) query.set("economics", topic);
  return <MemoryRouter initialEntries={[`/training/profile?${query}`]}><Routes>
    <Route path="/training/profile" element={<LearningProfilePage />} /><Route path="/training" element={<p>Normal Training entry</p>} />
    <Route path="/training/choose" element={<p>Individual Training setup</p>} />
  </Routes><Location /></MemoryRouter>;
}
const section = () => within(screen.getByRole("region", { name: "Your Study Strategy" }));
function signIn(uid = "strategy-student-a") { mocks.auth.currentUser = { uid } as User; }
function deferred() { let resolve!: (value: CumulativeProfileSnapshot) => void, reject!: (error: unknown) => void;
  const promise = new Promise<CumulativeProfileSnapshot>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
beforeEach(() => { vi.stubEnv("DEV", true); mocks.read.mockReset(); mocks.refresh.mockReset(); mocks.local = true; mocks.legacyProfile = true;
  signIn(); mocks.snapshot = economicsStrategyFixture().snapshot; mocks.read.mockResolvedValue(mocks.snapshot); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const ready = () => screen.findByRole("article", { name: "Suggested study method" });
const focus = () => section().getByLabelText("Learning focus");
const personal = () => section().getByText("Personal evidence").nextElementSibling!;
function details() { const summary = section().getByText("View assessment details"), node = summary.closest("details")!; if (!node.open) fireEvent.click(summary); return within(node); }

describe("actual Learning Profile study strategy integration", () => {
  it("waits for a whole-topic choice on the actual student-facing profile", async () => {
    render(<App topic="" />); await screen.findByRole("region", { name: "Your Study Strategy" });
    expect(section().getByLabelText("Economics topic")).toHaveProperty("value", "");
    expect(section().queryByRole("article")).toBeNull();
    fireEvent.change(section().getByLabelText("Economics topic"), { target: { value: "1.5" } }); await ready();
    expect(focus().textContent).toContain("Distinguish utilisation from capacity");
  });
  it("renders one prominent method above the unchanged profile sections and preserves original scores", async () => {
    render(<App />); await ready();
    expect(focus().textContent).toContain("Distinguish utilisation from capacity");
    expect(screen.getByRole("region", { name: "Your Study Strategy" }).getAttribute("data-strategy-state")).toBe("ready");
    expect(section().getByRole("heading", { name: "Feynman Technique" })).toBeTruthy();
    expect(section().getAllByRole("article")).toHaveLength(1);
    for (const name of ["Learning Overview", "Study Method Evidence", "Learning History"]) expect(screen.getByRole("region", { name })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Progress Over Time" })).toBeNull();
    expect([...document.querySelectorAll(".profile-content > section")][0].id).toBe("your-study-strategy");
    expect(screen.queryByText("PRIVATE SYNTHETIC REFLECTION")).toBeNull();
    expect(section().queryByText(/ec9708-objective|session-|acceptedRevision|profileRevision/)).toBeNull();
    expect(mocks.snapshot!.history[0].evidence.observations.find(o => o.phase === "lab")!.performance.score).toBe(.8);
    expect(section().getByText("View assessment details").closest("details")!.open).toBe(false);
    expect(details().getByText(/Recorded incorrect answer/)).toBeTruthy();
    expect(section().getByText(/Repeated attempts do not prove independent improvement/)).toBeTruthy();
  });
  it("changes whole topics and retains the engine's method/concept without an objective picker", async () => {
    mocks.snapshot = economicsStrategyFixture("strategy-student-a", "2.2").snapshot;
    render(<App />); await ready();
    fireEvent.change(section().getByLabelText("Economics topic"), { target: { value: "2.2" } });
    expect(focus().textContent).toContain("Relate PED to expenditure");
    expect(section().getByRole("heading", { name: "divide steps" })).toBeTruthy();
    expect(section().queryByRole("combobox", { name: /objective/i })).toBeNull();
    expect(section().queryByRole("heading", { name: "Feynman Technique" })).toBeNull();
  });
  it("honestly supports no-history accounts without inventing scores", async () => {
    mocks.legacyProfile = false;
    mocks.snapshot = { ...mocks.snapshot!, strategyEvidence: { ownerUid: "strategy-student-a", rows: [], scope: "accepted-history", pendingAcceptedSessions: 0, legacyReportsExcluded: true } };
    mocks.read.mockResolvedValue(mocks.snapshot);
    render(<App latest />); await ready();
    expect(personal().textContent).toBe("No qualified personal assessment evidence is available for this focus.");
    expect(screen.getByRole("heading", { name: "You don't have a learning profile yet." })).toBeTruthy();
    expect(screen.getByRole("button", { name: "AI chat" })).toBeTruthy();
    expect(screen.queryByText(/65%/)).toBeNull();
    expect(section().queryByText(/\d+ correct/)).toBeNull();
    expect(section().queryByRole("region", { name: "Recorded concept answers" })).toBeNull();
  });
  it("keeps recorded evidence distinct, deduplicated and free from mastery claims", async () => {
    const page = render(<App />); await ready();
    expect(personal().textContent).toContain("recorded assessment answers suggest reviewing");
    const before = details().getAllByRole("list")[0].textContent;
    const source = mocks.snapshot!.strategyEvidence!;
    mocks.snapshot = { ...mocks.snapshot!, strategyEvidence: { ...source, rows: [...source.rows, ...source.rows] } };
    page.rerender(<App />);
    expect(details().getAllByRole("list")[0].textContent).toBe(before);
    expect(section().queryByText(/you have mastered|this is your best method/i)).toBeNull();
    expect(section().getByText(/It cannot prove mastery, improvement, a method's effect or your best method/)).toBeTruthy();
    expect(mocks.snapshot!.history[0].evidence.observations.find(o => o.phase === "lab")!.performance.score).toBe(.8);
  });
  it("consolidates source/date/result traceability into one optional assessment disclosure", async () => {
    render(<App />); await ready();
    const s = section(), summary = s.getByText("View assessment details"), detail = summary.closest("details")!;
    expect(detail.open).toBe(false); fireEvent.click(summary); expect(detail.open).toBe(true); fireEvent.click(summary); expect(detail.open).toBe(false);
    const evidence = details();
    expect(evidence.getByText(/Accepted local demo records/)).toBeTruthy();
    expect(evidence.getByText(/Method Lab.*Memory Palace.*2026 UTC.*Recorded incorrect answer/)).toBeTruthy();
    expect(s.queryByText(/ec9708-objective|objective-session|acceptedRevision|profileRevision/)).toBeNull();
    expect(evidence.getByText(/Missing evidence does not mean you have never studied/)).toBeTruthy();
    for (const removed of [/Why was this suggested/, /Evidence and important limitations/, /How to use/, /Explore this part/]) expect(s.queryByText(removed)).toBeNull();
  });
  it("does not treat legacy browser results as accepted evidence or make database requests", async () => {
    const diagnostic = vi.spyOn(console, "info").mockImplementation(() => {});
    mocks.local = false; render(<App latest />); await ready();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(personal().textContent).toContain("No qualified personal assessment evidence");
    expect(screen.getByRole("region", { name: "Your Study Strategy" }).getAttribute("data-strategy-state")).toBe("unconfigured");
    expect(diagnostic).toHaveBeenCalledWith("Study strategy diagnostic: accepted_reader_unconfigured");
    expect(section().queryByRole("complementary", { name: "Recommendation follow-through" })).toBeNull();
    expect(screen.getByRole("region", { name: "Learning History" })).toBeTruthy();
    expect(details().getByText(/Legacy practice is not treated as verified V2 evidence/)).toBeTruthy();
  });
  it("treats historical records missing objective details as unknown personal evidence", async () => {
    mocks.snapshot = economicsStrategyFixture("strategy-student-a", "1.5", false).snapshot;
    render(<App />); await ready();
    expect(personal().textContent).toContain("No qualified personal assessment evidence");
    expect(details().getByText(/Some saved sessions have less answer detail/)).toBeTruthy();
  });
  it("retains labelled native controls and keyboard disclosure activation", async () => {
    render(<App />); await ready();
    const selector = section().getByLabelText("Economics topic"); selector.focus(); expect(document.activeElement).toBe(selector);
    const summary = section().getByText("View assessment details");
    expect(summary.tagName).toBe("SUMMARY"); summary.focus(); expect(document.activeElement).toBe(summary);
    fireEvent.keyDown(summary, { key: "Enter" }); fireEvent.click(summary, { detail: 0 });
    expect(summary.closest("details")!.open).toBe(true);
  });
  it("withholds malformed source advice while keeping history available", async () => {
    const source = mocks.snapshot!.strategyEvidence!;
    const row = source.rows[0].data as { objectiveEvidence: { activities: { contentSetId: string }[] } };
    row.objectiveEvidence.activities[0].contentSetId = row.objectiveEvidence.activities[0].contentSetId.replace("memory-palace", "derive-basics");
    render(<App />); await screen.findByText(/available evidence cannot support a safe recommendation/);
    expect(section().queryByRole("article")).toBeNull();
    expect(screen.getByRole("region", { name: "Learning History" })).toBeTruthy();
  });
  it("distinguishes synthetic publication and newer pending acceptance without overstating personal evidence", async () => {
    mocks.snapshot!.strategyEvidence!.scope = "published-generation"; mocks.snapshot!.strategyEvidence!.pendingAcceptedSessions = 2;
    const page = render(<App />); await ready();
    expect(personal().textContent).toBe("Synthetic preview only — not verified personal evidence.");
    expect(details().getByText(/not a verified real-student publication/)).toBeTruthy();
    expect(details().getByText(/Newer accepted sessions awaiting profile preparation/)).toBeTruthy();
    mocks.snapshot = { ...mocks.snapshot!, strategyEvidence: undefined, publication: { kind: "synthetic-emulator-publication", authority: "NOT VERIFIED", publication: "not-published", acceptedSessions: 2, publishedSessions: 0, pendingSessions: 2, generationId: null, publishedAt: null } };
    page.rerender(<App />); await ready();
    expect(personal().textContent).toContain("No qualified personal assessment evidence");
    expect(screen.getByRole("region", { name: "Your Study Strategy" }).getAttribute("data-strategy-state")).toBe("pending");
  });
  it("preserves Training handoff parameters and the frozen session", async () => {
    const f = economicsStrategyFixture(); mocks.snapshot = f.snapshot; const frozen = JSON.stringify(f.request);
    render(<App />); await ready();
    fireEvent.click(section().getByRole("link", { name: "Practise with Feynman Technique" }));
    expect(screen.getByText("Individual Training setup")).toBeTruthy();
    const location = JSON.parse(screen.getByTestId("location").textContent!);
    expect(location.pathname).toBe("/training/choose"); expect(location.state).toBeNull();
    expect(new URLSearchParams(location.search).get("economics")).toBe("1.5"); expect(new URLSearchParams(location.search).get("studyMethod")).toBe("feynman");
    expect(JSON.stringify(f.request)).toBe(frozen);
  });
  it("retries safe loading errors without exposing private payloads", async () => {
    mocks.read.mockRejectedValueOnce({ private: "PRIVATE FAILURE", code: "permission-denied" }).mockResolvedValue(mocks.snapshot);
    render(<App latest />); await screen.findByText(/Your study strategy could not be loaded safely/);
    expect(section().queryByRole("article")).toBeNull(); expect(screen.queryByText(/PRIVATE FAILURE/)).toBeNull();
    fireEvent.click(section().getByRole("button", { name: "Retry study strategy" })); await ready();
    expect(focus().textContent).toContain("Distinguish utilisation from capacity");
  });
  it("refreshes recommendations from the same owner's new source snapshot", async () => {
    mocks.read.mockResolvedValueOnce(mocks.snapshot).mockResolvedValueOnce(economicsStrategyFixture("strategy-student-a", "1.5", false).snapshot);
    render(<App latest />); await ready(); expect(focus().textContent).toContain("Distinguish utilisation from capacity");
    fireEvent.click(section().getByRole("button", { name: "Refresh study strategy" }));
    await waitFor(() => expect(focus().textContent).toContain("Define and interpret the PPC boundary"));
    expect(personal().textContent).toContain("No qualified personal assessment evidence");
  });
  it("fences late account A reads after account B loads", async () => {
    const a = deferred(), b = deferred(); mocks.read.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const page = render(<App latest />); await screen.findByText(/Loading accepted learning evidence/);
    signIn("strategy-student-b"); page.rerender(<App latest />);
    await act(async () => b.resolve(economicsStrategyFixture("strategy-student-b", "2.2").snapshot));
    fireEvent.change(section().getByLabelText("Economics topic"), { target: { value: "2.2" } });
    expect(focus().textContent).toContain("Relate PED to expenditure");
    await act(async () => a.resolve(economicsStrategyFixture().snapshot)); expect(focus().textContent).toContain("Relate PED to expenditure");
    expect(screen.queryByText("PRIVATE SYNTHETIC REFLECTION")).toBeNull();
  });
  it("rejects stale reads through rapid A to B to A switching", async () => {
    const oldA = deferred(), b = deferred(), newA = deferred(); mocks.read.mockReturnValueOnce(oldA.promise).mockReturnValueOnce(b.promise).mockReturnValueOnce(newA.promise);
    const page = render(<App latest />); await waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(1));
    signIn("strategy-student-b"); page.rerender(<App latest />); await waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(2));
    signIn(); page.rerender(<App latest />); await waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(3));
    await act(async () => newA.resolve(economicsStrategyFixture().snapshot)); details();
    await act(async () => { oldA.resolve(economicsStrategyFixture("strategy-student-a", "2.2").snapshot); b.resolve(economicsStrategyFixture("strategy-student-b", "2.2").snapshot); });
    expect(focus().textContent).toContain("Distinguish utilisation from capacity");
  });
  it("rejects provided snapshots for another owner", async () => {
    mocks.snapshot!.strategyEvidence = economicsStrategyFixture("another-student", "2.2").snapshot.strategyEvidence;
    render(<App />); await screen.findByText(/available evidence cannot support a safe recommendation/); expect(section().queryByRole("article")).toBeNull();
  });
  it("clears the component on logout and ignores late failures", async () => {
    const pending = deferred(); mocks.read.mockReturnValueOnce(pending.promise);
    const page = render(<App latest />); await screen.findByText(/Loading accepted learning evidence/);
    mocks.auth.currentUser = null; page.rerender(<App latest />); expect(screen.queryByRole("region", { name: "Your Study Strategy" })).toBeNull();
    await act(async () => pending.reject({ private: "PRIVATE LATE FAILURE" })); expect(screen.queryByText(/PRIVATE LATE FAILURE/)).toBeNull();
  });
  it("shows curriculum-based strategy in production without enabling local evidence or previews", async () => {
    vi.stubEnv("DEV", false); vi.stubEnv("PROD", true); mocks.local = false;
    render(<App latest />); await ready();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(section().getByLabelText("Economics topic")).toHaveProperty("value", "1.5");
    expect(personal().textContent).toContain("No qualified personal assessment evidence");
    expect(section().getByText("Why this method?")).toBeTruthy();
    expect(section().getByRole("link", { name: /Practise with/ }).getAttribute("href")).toMatch(/^\/training\/choose\?economics=1\.5&studyMethod=/);
    expect(screen.queryByRole("link", { name: /synthetic student preview/i })).toBeNull();
    fireEvent.click(section().getByRole("link", { name: /Practise with/ }));
    expect(screen.getByText("Individual Training setup")).toBeTruthy();
  });
});
