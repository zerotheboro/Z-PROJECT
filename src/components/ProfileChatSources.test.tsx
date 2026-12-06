// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import ProfileChatAnswer from "./ProfileChatAnswer";
import HistoryCheckpoint from "./HistoryCheckpoint";
import { profileSourceCitations, revealProfileSession } from "../services/profileChatSources";
import type { ProfileFact, ProfileAssistantContext } from "../services/profileAssistantContext";
const mocks = vi.hoisted(() => ({ auth: { currentUser: { uid: "owner", isAnonymous: false } } }));
vi.mock("../firebase", () => ({ auth: mocks.auth }));
beforeEach(() => { sessionStorage.clear(); vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_PROFILE_CHAT", "mock-local"); });
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });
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
it("reveals only the primary session once, restores its border, and preserves the open conversation and draft",async()=>{
  const facts=[fact("one","Lab"),fact("two","Lab")];
  const send=vi.fn(async()=>({text:"**Recorded results**\nYour Lab result is 100%.",facts,factIds:facts.map(f=>f.id)}));
  const ctx:ProfileAssistantContext={ownerUid:"owner",scope:"test",facts:[],limitations:[]};
  const records=<><HistoryCheckpoint historyKey="manual:one" title="One" source="Individual Training" context="PPC" methods="Abbreviation" detailLabel="View one">One result</HistoryCheckpoint>
    <HistoryCheckpoint historyKey="manual:two" title="Two" source="Individual Training" context="PPC" methods="Abbreviation" detailLabel="View two">Two result</HistoryCheckpoint></>;
  const scroll=vi.fn();vi.stubGlobal("matchMedia",vi.fn(()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
  Object.defineProperty(HTMLElement.prototype,"scrollIntoView",{configurable:true,writable:true,value:scroll});
  const page=render(<ProfileAssistantLayout context={ctx} connector={{send}}>{records}</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button",{name:"AI chat"}));fireEvent.change(screen.getByLabelText("Ask about your profile"),{target:{value:"Show my results"}});
  vi.useFakeTimers();await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Send"}));});
  const entries=document.querySelectorAll<HTMLElement>(".profile-journey-step");
  expect(entries[0].querySelector("details")!.open).toBe(true);expect(entries[1].querySelector("details")!.open).toBe(false);
  expect(entries[0].classList.contains("profile-source-highlight")).toBe(true);expect(scroll).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText("Ask about your profile"),{target:{value:"My follow-up draft"}});
  expect(screen.getByRole("region",{name:"Ask about your learning profile"})).toBeTruthy();expect(screen.getByText("Recorded results")).toBeTruthy();
  expect(scroll).toHaveBeenCalledTimes(1);expect(send).toHaveBeenCalledTimes(1);expect(window.location.hash).toBe("");
  act(()=>vi.advanceTimersByTime(2500));expect(entries[0].classList.contains("profile-source-highlight")).toBe(false);
  const links=within(screen.getByLabelText("Sources")).getAllByRole("link");fireEvent.click(links[1]);expect(entries[1].querySelector("details")!.open).toBe(true);
  expect((screen.getByLabelText("Ask about your profile")as HTMLTextAreaElement).value).toBe("My follow-up draft");expect(send).toHaveBeenCalledTimes(1);
  page.unmount();render(<ProfileAssistantLayout context={ctx} connector={{send}}>{records}</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));
  expect(screen.getByText("Recorded results")).toBeTruthy();expect(scroll).toHaveBeenCalledTimes(2);expect(document.querySelector(".profile-source-highlight")).toBeNull();expect(send).toHaveBeenCalledTimes(1);
});
it("keeps a missing source reply visible without navigating or using an arbitrary URL",async()=>{
  const facts=[fact("missing","Lab")];const send=vi.fn(async()=>({text:"Saved result.",facts,factIds:facts.map(f=>f.id)}));
  render(<ProfileAssistantLayout context={{ownerUid:"owner",scope:"test",facts:[],limitations:[]}} connector={{send}}>Profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button",{name:"AI chat"}));fireEvent.change(screen.getByLabelText("Ask about your profile"),{target:{value:"My record?"}});fireEvent.click(screen.getByRole("button",{name:"Send"}));
  await screen.findByText("Saved result.");expect(await screen.findByText("This source is not available in the loaded history.")).toBeTruthy();expect(window.location.hash).toBe("");expect(send).toHaveBeenCalledTimes(1);
  const untrusted={...facts[0],checkpoint:"manual:other",href:"https://evil.example"};expect(profileSourceCitations([untrusted])[0].sessionKey).toBeUndefined();
});
it("uses immediate scrolling for reduced motion and never reveals a record outside the current Profile",()=>{
  vi.stubGlobal("matchMedia",vi.fn(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
  render(<div data-testid="owned"><HistoryCheckpoint historyKey="manual:one" title="One" source="Individual Training" context="PPC" methods="Abbreviation" detailLabel="View">Result</HistoryCheckpoint></div>);
  const scroll=vi.fn();const target=document.querySelector<HTMLElement>(".profile-journey-step")!;
  target.scrollIntoView=scroll;
  expect(revealProfileSession(document.createElement("div"),"manual:one")).toBeNull();
  expect(revealProfileSession(screen.getByTestId("owned"),"https://evil.example")).toBeNull();
  expect(revealProfileSession(screen.getByTestId("owned"),"manual:one")).toBe(target);
  expect(scroll).toHaveBeenCalledWith({block:"nearest",behavior:"instant"});
});
