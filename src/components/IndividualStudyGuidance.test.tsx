// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { economicsStrategyFixture } from "../../test-support/economicsStrategyUIFixtures";
import { recommendEconomicsStudy } from "../quiz/economics9708/studyRecommendations";
import { individualStudyLink, readIndividualStudyHandoff, rememberIndividualStudyHandoff } from "../services/individualStudyHandoff";
import ChooseMethods from "../quiz/ChooseMethods";
const mocks = vi.hoisted(() => ({ auth: { currentUser: null as User | null }, access: { user: null as User | null, loading: false, error: null, unlimited: false,
  manualMethodsRemaining: 3, refreshAccess: vi.fn() }, evidence: { visible: true, local: true, loading: false, error: false, data: null as ReturnType<typeof economicsStrategyFixture>["snapshot"] | null }, start: vi.fn() }));
vi.mock("../firebase", () => ({ auth: mocks.auth }));
vi.mock("../HEADER/header", () => ({ default: () => <nav>Navigation</nav> }));
vi.mock("../hooks/useTrainingAccess", () => ({ useTrainingAccess: () => mocks.access }));
vi.mock("../hooks/useStudyStrategyEvidence", () => ({ useStudyStrategyEvidence: () => mocks.evidence }));
vi.mock("../services/startTrainingSession", () => ({ startTrainingSession: mocks.start }));
function recommendation(topic = "1.5") {
  const result = recommendEconomicsStudy("strategy-student-a", topic, mocks.evidence.data!.strategyEvidence!.rows);
  if (result.status !== "recommended") throw new Error("Fixture recommendation missing"); return result.recommendation;
}
function mount(link: string) { return render(<MemoryRouter initialEntries={[link]}><Routes><Route path="/training/choose" element={<ChooseMethods />} />
  <Route path="/training/assessment" element={<p>Existing normal assessment</p>} /></Routes></MemoryRouter>); }
beforeEach(() => {
  vi.stubEnv("DEV", true); mocks.auth.currentUser = { uid: "strategy-student-a" } as User; mocks.access.user = mocks.auth.currentUser;
  mocks.access.manualMethodsRemaining = 3; mocks.start.mockReset().mockResolvedValue({ sessionId: "normal-session" });
  mocks.evidence.data = economicsStrategyFixture().snapshot; mocks.evidence.local = true; mocks.evidence.loading = false; mocks.evidence.error = false;
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
it.each(["1.5", "2.2"])("revalidates %s and confirms topic/method before the normal authenticated reservation", async topic => {
  mocks.evidence.data = economicsStrategyFixture("strategy-student-a", topic).snapshot;
  const r = recommendation(topic), frozen = JSON.stringify(mocks.evidence.data);
  rememberIndividualStudyHandoff(mocks.auth.currentUser, "strategy-student-a", r); mount(individualStudyLink(r));
  expect(screen.getByText("0 / 3 selected")).toBeTruthy(); expect(mocks.start).not.toHaveBeenCalled();
  expect(screen.getByText(/focus is advisory/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use suggested topic and method" }));
  expect(screen.getByText("1 / 3 selected")).toBeTruthy(); expect(mocks.start).not.toHaveBeenCalled();
  expect((screen.getByLabelText("Economics topic") as HTMLSelectElement).value).toBe(topic);
  fireEvent.click(screen.getByRole("button", { name: "Start training" })); await screen.findByText("Existing normal assessment");
  expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ user: mocks.auth.currentUser, owner: { kind: "user", uid: "strategy-student-a" }, mode: "manual", economicsTopicId: topic, methodIds: [r.methodId] }));
  expect(JSON.stringify(mocks.evidence.data)).toBe(frozen);
});
it("rejects expired, tampered, unsupported and other-account context without using allowances", () => {
  const r = recommendation(), a = mocks.auth.currentUser!; rememberIndividualStudyHandoff(a, a.uid, r, 1000);
  expect(readIndividualStudyHandoff(a, individualStudyLink(r).split("?")[1], 601001)).toBeNull();
  rememberIndividualStudyHandoff(a, a.uid, r);
  expect(readIndividualStudyHandoff(a, "economics=1.5&studyMethod=not-a-method&studyObjective=x")).toBeNull();
  expect(readIndividualStudyHandoff(a, "economics=1.5&studyMethod=derive-basics&studyObjective=x")).toBeNull();
  mocks.auth.currentUser = { uid: "b" } as User; mocks.access.user = mocks.auth.currentUser; mount(individualStudyLink(r));
  expect(screen.getByText(/earlier suggestion could not be confirmed/)).toBeTruthy(); expect(screen.queryByRole("button", { name: "Use suggested topic and method" })).toBeNull();
  expect(mocks.start).not.toHaveBeenCalled();
});
it("does not reuse an old suggestion after evidence changes or a failed reader", () => {
  const r = recommendation(); rememberIndividualStudyHandoff(mocks.auth.currentUser, "strategy-student-a", r);
  mocks.evidence.data = economicsStrategyFixture("strategy-student-a", "1.5", false).snapshot; const page = mount(individualStudyLink(r));
  expect(screen.getByText(/earlier suggestion could not be confirmed/)).toBeTruthy();
  mocks.evidence.data = economicsStrategyFixture().snapshot; mocks.evidence.error = true; page.rerender(<MemoryRouter><ChooseMethods /></MemoryRouter>);
  expect(mocks.start).not.toHaveBeenCalled();
});
it("allows an explicitly confirmed curriculum-only suggestion without inventing accepted evidence", () => {
  const result = recommendEconomicsStudy("strategy-student-a", "1.5", []); if (result.status !== "recommended") throw new Error("No curriculum suggestion");
  mocks.evidence.local = false; mocks.evidence.data = null; rememberIndividualStudyHandoff(mocks.auth.currentUser, "strategy-student-a", result.recommendation);
  mount(individualStudyLink(result.recommendation)); expect(screen.getByRole("button", { name: "Use suggested topic and method" })).toBeTruthy();
  expect(mocks.start).not.toHaveBeenCalled();
});
it("keeps refreshed URLs advisory only and does not confirm after an account switch before the click", async () => {
  const r = recommendation(); rememberIndividualStudyHandoff(mocks.auth.currentUser, "strategy-student-a", r); mount(individualStudyLink(r));
  mocks.auth.currentUser = { uid: "b" } as User;
  fireEvent.click(screen.getByRole("button", { name: "Use suggested topic and method" }));
  expect(screen.getByText("0 / 3 selected")).toBeTruthy(); expect(mocks.start).not.toHaveBeenCalled();
  await waitFor(() => expect(readIndividualStudyHandoff(mocks.auth.currentUser, individualStudyLink(r).split("?")[1])).toBeNull());
});
