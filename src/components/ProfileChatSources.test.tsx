// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import ProfileChatAnswer from "./ProfileChatAnswer";
import HistoryCheckpoint from "./HistoryCheckpoint";
import { profileSourceCitations } from "../services/profileChatSources";
import type { ProfileFact, ProfileAssistantContext } from "../services/profileAssistantContext";
vi.mock("../firebase", () => ({ auth: { currentUser: null } }));
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); vi.restoreAllMocks(); });
const fact = (session: string, phase: "Lab" | "Verification", date: string | null = "2026-11-02T12:00:00.000Z"): ProfileFact => ({
  id: `${session}:${phase}`, checkpoint: `manual:${session}`, label: `ABBREVIATION! ${phase}`, value: 1, unit: "ratio", correct: phase === "Lab" ? 4 : null, total: phase === "Lab" ? 4 : null,
  date, source: "individual practice; legacy, not verified V2", definition: "Recorded task accuracy",
  provenance: { kind: "individual-training", recordId: session, sessionId: session, methodId: "abbreviation", methodName: "ABBREVIATION!", phase, subject: "Economics 9708 AS", topic: "PPC" }
});
it("groups citations by real session and method, retains metadata and links distinct saved records", () => {
  const citations = profileSourceCitations([fact("one", "Lab"), fact("one", "Verification"), fact("two", "Lab", null)]);
  expect(citations).toHaveLength(2);
  expect(citations[0]).toMatchObject({ label: "Individual Training · ABBREVIATION! · Economics 9708 AS · PPC · 2 Nov 2026 · Lab + Verification", href: "#/training/profile?session=manual%3Aone" });
  expect(citations[1].href).toBe("#/training/profile?session=manual%3Atwo"); expect(citations[1].label).toContain("Date not recorded");
  expect(profileSourceCitations([{ ...fact("one", "Lab"), checkpoint: undefined, href: "https://evil.example" }])[0].href).toBeUndefined();
});
it("renders concise result tables and bullets as accessible HTML, never provider HTML or executable links", () => {
  render(<ProfileChatAnswer text={"**Individual Training**\n| Method | Lab | Verification |\n| --- | --- | --- |\n| ABBREVIATION! | 100% (4/4) | 100% (counts unavailable) |\n\n- Task results only.\n- <img src=x onerror=alert(1)>"} />);
  expect(screen.getByRole("table")).toBeTruthy(); expect(screen.getAllByRole("columnheader")).toHaveLength(3);
  expect(screen.getByRole("cell", { name: "ABBREVIATION!" })).toBeTruthy(); expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(document.querySelector("img")).toBeNull(); expect(screen.getByText(/<img src=x/)).toBeTruthy();
});
it("shows explicit source links beneath the answer without the concatenated generic evidence label", async () => {
  const facts = [fact("one", "Lab"), fact("one", "Verification")];
  const context: ProfileAssistantContext = { ownerUid: "owner", scope: "test", facts: [], limitations: [] };
  const send = vi.fn(async () => ({ text: "- ABBREVIATION! · Individual Training.\n- Lab: 100% (4/4).\n- Verification: 100%; question counts not recorded.", facts, factIds: facts.map(f => f.id), answerKind: "profile-evidence" as const }));
  render(<ProfileAssistantLayout context={context} connector={{ send }}><HistoryCheckpoint historyKey="manual:one" title="Saved Abbreviation" source="Individual Training" context="PPC" methods="Abbreviation" detailLabel="View result">Saved result</HistoryCheckpoint></ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" }));
  fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: "My latest Individual Training?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  const sources = await screen.findByLabelText("Sources");
  expect(within(sources).getAllByRole("link")).toHaveLength(1);
  expect(within(sources).getByRole("link", { name: /Individual Training.*ABBREVIATION!/ }).getAttribute("href")).toBe("#/training/profile?session=manual%3Aone");
  const record = document.querySelector<HTMLDetailsElement>(".profile-checkpoint")!;
  fireEvent.click(within(sources).getByRole("link")); expect(record.open).toBe(true);
  record.open = false; fireEvent.click(within(sources).getByRole("link")); expect(record.open).toBe(true);
  expect(screen.queryByText("Saved Profile evidence")).toBeNull(); expect(document.body.textContent).not.toContain("evidenceBased on");
  expect(send).toHaveBeenCalledTimes(1); // mocked connector only
});
it("opens only the saved session referenced by a source link; ordinary history remains collapsed", async () => {
  render(<><HistoryCheckpoint historyKey="manual:one" title="One" source="Individual Training" context="PPC" methods="Abbreviation" detailLabel="View one">One result</HistoryCheckpoint>
    <HistoryCheckpoint historyKey="manual:two" title="Two" source="Individual Training" context="PPC" methods="Abbreviation" detailLabel="View two">Two result</HistoryCheckpoint></>);
  const details = document.querySelectorAll("details"); expect([...details].every(d => !d.open)).toBe(true);
  await act(async () => { window.location.hash = "#/training/profile?session=manual%3Atwo"; window.dispatchEvent(new Event("hashchange")); });
  expect(details[0].open).toBe(false); expect(details[1].open).toBe(true);
});
