// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "../local-experiment/App";
import ResearchLab from "../local-experiment/ResearchLab";
import { researchCatalog } from "../local-experiment/catalog";
vi.mock("../src/firebase", () => ({ auth: { currentUser: null }, db: null, functions: null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const catalog = researchCatalog();
const person = group => ({ uid: `fixture-${group}`, consent: true, enrolled: true, baseline: { correct: 5, total: 20 }, group, withdrawn: false, complete: false, accessRestricted: true,
  day: 2, now: Date.UTC(2026,11,5), topics: {}, reward: null, missingData: [], rewardEligibility: "incomplete", retention: [],
  schedule: [{ slot: 1, topicId: "2.1", encounter: 1, opensDay: 2, closesDay: 3, available: true, completed: false, missed: false }],
  recommendations: group === "A" ? [{ topicId: "2.1", result: { status: "recommended", recommendation: { methodId: "active-recall", objectiveLabel: "Define effective demand", explanation: "Curriculum task fit" } } }] : [] });
it("shows one assigned action, no method selector, and clears guidance across account switching", async () => {
  let session = "A";
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    let data, status = 200;
    if (url.endsWith("/logout")) { session = null; data = {}; }
    else if (url.endsWith("/login")) { session = "B"; data = {}; }
    else if (url.endsWith("/me")) { if (!session) { status = 401; data = { error: "Sign in" }; } else data = { role: "participant", participant: person(session) }; }
    else if (url.endsWith("/catalog")) data = { topics: catalog.topics.map(t => ({ id:t.id,title:t.title })) };
    else throw new Error(`Unexpected ${url}`);
    return { ok: status === 200, status, json: async () => data };
  }));
  render(React.createElement(App));
  await screen.findByText("Active Recall"); expect(screen.queryByRole("combobox")).toBeNull(); expect(screen.queryByRole("timer")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await screen.findByRole("heading", { name: "Sign in / create synthetic fixture" });
  fireEvent.change(screen.getByLabelText("Fixture alias"), { target: { value: "synth-02" } });
  fireEvent.change(screen.getByLabelText("Fixture password"), { target: { value: "local-rehearsal-only" } });
  fireEvent.click(screen.getByRole("button", { name: "Open private rehearsal" }));
  await screen.findByText(/fixture-B/);
  expect(screen.queryByText("Active Recall")).toBeNull(); expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.queryByText(/REMEMBER|six-pillar task priority/)).toBeNull();
});
it("Group B renders the same common diagrams/passages, optional notes and I'm Ready without any Method Lab", async () => {
  const p = person("B"), t = catalog.topics[0];
  p.topics[t.id] = { active: { id:"active-B",methodId:null,labCompleted:false,suggestion:null },encounters:[],immediate:null,delayed:null };
  const calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    calls.push([url, init?.body]);
    let data;
    if (url.endsWith("/me")) data = { role:"participant",participant:p };
    else if (url.endsWith("/catalog")) data = { topics: [{id:t.id,title:t.title}] };
    else if (url.endsWith("/material")) data = { passages:t.passages };
    else if (url.endsWith("/event")) { p.topics[t.id].active.labCompleted = true; data = {}; }
    else throw new Error(`Unexpected ${url}`);
    return { ok:true,json:async () => data };
  }));
  render(React.createElement(App));
  await screen.findByText(/fixture-B/); fireEvent.click(screen.getByRole("button", { name:"Training" }));
  await screen.findByText("Study this material as you normally would.");
  expect(document.querySelectorAll("[data-reading-objective]")).toHaveLength(t.passages.length);
  expect(screen.getByPlaceholderText("Your own study notes")).toBeTruthy();
  expect(screen.queryByRole("button", { name:"Start experiment" })).toBeNull();
  expect(screen.queryByRole("timer")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name:"I'm Ready" }));
  await screen.findByRole("button", { name:"Open common mini-questions" });
  expect(calls.find(([url, body]) => url.endsWith("/event") && JSON.parse(body).action === "reading-complete")).toBeTruthy();
});
it("uses the existing Active Recall lifecycle and answer identity scoring on held-out practice, without a countdown", async () => {
  const t = catalog.topics[0], complete = vi.fn();
  render(React.createElement(ResearchLab, { method:"active-recall",title:t.title,passages:t.passages,questions:t.practice,referenceSteps:t.referenceSteps,onComplete:complete }));
  fireEvent.click(screen.getByRole("button", { name:"Start experiment" }));
  expect(screen.queryByRole("timer")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name:/ready/i }));
  fireEvent.change(screen.getByRole("textbox"), { target: {value:"Demand changes when income, tastes and related prices change."} });
  fireEvent.click(screen.getByRole("button", { name:/continue/i }));
  for (const q of t.practice) {
    await screen.findByRole("button", { name:q.correct }); fireEvent.click(screen.getByRole("button", { name:q.correct }));
    fireEvent.click(screen.getByRole("button", { name:/Next question|Finish test/ }));
  }
  for (const b of screen.getAllByRole("button", { name:"4",exact:true })) fireEvent.click(b);
  fireEvent.click(screen.getByRole("button", { name:"Complete experiment" }));
  await waitFor(() => expect(complete).toHaveBeenCalledOnce());
  expect(complete.mock.calls[0][0]).toMatchObject({ method:"active-recall",correct:4,total:4,score:1 });
});
it.each([["feynman","2.4"],["one-sentence","2.2"],["divide-steps","2.2"],["capture-create","2.1"]])("completes the existing %s procedure on private topic %s without provider calls", async (method, topicId) => {
  const t = catalog.topics.find(t => t.id === topicId), complete = vi.fn(), network = vi.fn(() => { throw new Error("No external services allowed"); });
  vi.stubGlobal("fetch", network);
  render(React.createElement(ResearchLab, { method,title:t.title,passages:t.passages,questions:t.practice,referenceSteps:t.referenceSteps,onComplete:complete }));
  const click = name => fireEvent.click(screen.getByRole("button", { name, exact:true }));
  const write = value => fireEvent.change(screen.getByRole("textbox"), {target:{value}});
  click("Start experiment");
  if (method === "divide-steps") {
    click("Divide the process"); write("Calculate the percentage change in quantity first."); click("Organize the sequence"); write("Use consistent bases and then divide the percentage changes."); click("Reconstruct the process"); write("Interpret the sign and magnitude in the context of this question."); click("Continue to test");
  } else if (method === "capture-create") {
    click("Capture the knowledge"); write("Demand requires both willingness and ability to pay."); click("Create with it");
    for (const box of screen.getAllByRole("textbox")) fireEvent.change(box,{target:{value:"This connects the stated change to the economic situation."}});
    click("Continue to test");
  } else {
    click("I'm ready"); write("Explain the central relationship using the conditions stated."); click("Continue"); write("State the relationship clearly and check the conditions."); click("Continue to test");
  }
  for (const q of t.practice) { click(q.correct); click(q === t.practice.at(-1) ? "Finish test" : "Next question"); }
  for (const button of screen.getAllByRole("button",{name:"4",exact:true})) fireEvent.click(button);
  click("Complete experiment");
  await waitFor(() => expect(complete).toHaveBeenCalledOnce());
  expect(complete.mock.calls[0][0]).toMatchObject({method,correct:4,total:4,score:1});
  expect(network).not.toHaveBeenCalled();
});
