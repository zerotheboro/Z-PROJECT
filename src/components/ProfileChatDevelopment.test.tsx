// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import type { ProfileAssistantContext, ProfileFact } from "../services/profileAssistantContext";
import { loadAIRecommendationAccess } from "../services/aiRecommendationAccess";
import { setProfileChatConsent } from "../services/profileChatConsent";
const mocks = vi.hoisted(() => ({ auth: { currentUser: null as User | null }, fetch: vi.fn() }));
vi.mock("../firebase", () => ({ auth: mocks.auth }));
vi.mock("../services/localTrainingCompletionConfig", () => ({ localCompletionConfig: () => null }));
const context: ProfileAssistantContext = { ownerUid: "owner-a", scope: "Profile", facts: [], limitations: [] };
const balance = (remaining = 3) => ({ limit:3,used:3-remaining,reserved:0,remaining,plan:"free",deep:{limit:0,used:0,reserved:0,remaining:0,available:false},dayKey:"2026-12-04",timezone:"UTC" });
const access = (extra = {}) => ({ available:true,scope:"legacy-profile-only",acceptedEvidence:"not-enabled",conversationMode:"educational",profileState:{status:"withheld"},transportMode:"mock",paidInference:"disabled",sharedCredits:balance(),localSession:{reason:"active",expiresAt:null},...extra });
const live = { transportMode:"live",paidInference:"owner-approved-bounded",trialPolicy:"authenticated-owner-records-1" };
const approved = (extra = {}) => access({...live,localSession:{reason:"active",expiresAt:null,wallClockExpiration:"owner-removed",turnsRemaining:6},...extra});
const ok = (body: unknown) => ({ok:true,json:async()=>body});
const summary = (facts: ProfileFact[] = [], extra = {}) => ({recordsPolicy:"student-opt-in-local-preview",transportMode:"mock",paidInference:"disabled",facts,limitations:[],state:{suggestions:[]},...extra});
const reply = (text="Offline preview reply.", extra={}) => ({text,answerKind:"general-explanation",factIds:[],facts:[],scope:"legacy-profile-only",transportMode:"mock",paidInference:"disabled",recordsPolicy:"student-opt-in-local-preview",sharedCredits:balance(),...extra});
const fact: ProfileFact = {id:"loaded-history-observations",label:"Task observations in loaded history",value:10,unit:"count",date:null,source:"Historical records",definition:"Loaded-history count, not qualified evidence"};
const requests = (tail:string) => mocks.fetch.mock.calls.filter(([url])=>url.endsWith(tail));
function setup({status=()=>access(),read=async()=>ok(summary()),send=async()=>ok(reply())}={}) {
  mocks.fetch.mockImplementation(async (url,init) => url.endsWith("/context") ? read() : url.endsWith("/api/recommend/access") ? ok(status().sharedCredits) : init.method==="GET" ? ok(status()) : send());
}
async function open(){fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByText("AI credits remaining: 3");await waitFor(()=>expect(requests("/context")).toHaveLength(1));}
async function ask(text="Explain opportunity cost"){fireEvent.change(screen.getByLabelText("Ask about your profile"),{target:{value:text}});await waitFor(()=>expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(false));fireEvent.click(screen.getByRole("button",{name:"Send"}));}
beforeEach(()=>{
  sessionStorage.clear();localStorage.clear();vi.stubEnv("DEV",true);vi.stubEnv("PROD",false);vi.stubEnv("VITE_PROFILE_CHAT","mock-local");vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL","http://127.0.0.1:18086");
  mocks.auth.currentUser={uid:"owner-a",getIdToken:async()=>"token-a"} as User;mocks.fetch.mockReset();vi.stubGlobal("fetch",mocks.fetch);
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("automatically retrieves owner context without displaying snapshots, suggestions, raw records or redundant permission controls",async()=>{
  setup({read:async()=>ok(summary([fact],{state:{suggestions:[{name:"PRIVATE_SUGGESTION"}]}}))});render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();
  expect(requests("/context")[0][1].headers).toMatchObject({Authorization:"Bearer token-a","X-Edulience-Profile-Context":"own-records"});
  expect(screen.queryByRole("checkbox")).toBeNull();expect(screen.queryByRole("heading",{name:"Your Learning Snapshot"})).toBeNull();
  expect(screen.queryByText(/PRIVATE_SUGGESTION|View Learning Data|Refresh Profile context|Task observations in loaded history: 10/)).toBeNull();
  expect(mocks.fetch.mock.calls.every(([,init])=>init.method==="GET")).toBe(true);
});
it("retrieves locally before consent but requires external-sharing permission for genuine messages and allows withdrawal",async()=>{
  setup({status:()=>approved(),read:async()=>ok(summary([fact],{...live,recordsPolicy:"owner-consented-provider-context"})),send:async()=>ok(reply("There are 10 historical Task observations.",{...live,recordsPolicy:"owner-consented-provider-context",answerKind:"profile-evidence",facts:[fact],factIds:[fact.id]}))});
  render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();
  expect(requests("/context")[0][1].headers["X-Edulience-Profile-Context"]).toBe("own-records");expect(screen.queryByText("Preview")).toBeNull();expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Agree and continue"}));await ask("How many Task observations?");await screen.findByText("There are 10 historical Task observations.");
  const post=mocks.fetch.mock.calls.find(([,init])=>init.method==="POST")!;expect(post[1].headers["X-Edulience-Profile-Context"]).toBe("owner-provider-records-1");expect(post[1].body).not.toMatch(/facts|ownerUid|loaded-history-observations/);
  act(()=>{setProfileChatConsent("owner-a",false);});expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);
});
it("reads the same authenticated balance as Suggestion and refreshes on credit events while previews cost zero",async()=>{
  let remaining=3;setup({status:()=>access({sharedCredits:balance(remaining)}),send:async()=>ok(reply("Preview costs zero.",{sharedCredits:balance(remaining)}))});
  render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();expect(await loadAIRecommendationAccess(mocks.auth.currentUser)).toEqual(balance(3));
  await ask();await screen.findByText("Preview costs zero.");expect(screen.getByText("AI credits remaining: 3")).toBeTruthy();remaining=2;
  fireEvent(window,new CustomEvent("edulience-ai-credits-changed",{detail:{uid:"owner-a"}}));await screen.findByText("AI credits remaining: 2");expect((await loadAIRecommendationAccess(mocks.auth.currentUser)).remaining).toBe(2);
});
it("updates the displayed shared balance after a usable genuine reply",async()=>{
  let remaining=3;setup({status:()=>approved({sharedCredits:balance(remaining)}),read:async()=>ok(summary([],{...live,recordsPolicy:"owner-consented-provider-context"})),send:async()=>{remaining--;return ok(reply("A genuine mocked-provider answer.",{...live,recordsPolicy:"owner-consented-provider-context",sharedCredits:balance(remaining)}));}});
  render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();fireEvent.click(screen.getByRole("button",{name:"Agree and continue"}));await ask();await screen.findByText("A genuine mocked-provider answer.");await screen.findByText("AI credits remaining: 2");
});
it("preserves the exact request on retry of a failed request without changing the displayed balance",async()=>{
  let attempts=0;setup({send:async()=>{if(++attempts===1)throw Error("Lost response");return ok(reply("Recovered reply."));}});render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();await ask();await screen.findByRole("alert");
  expect(screen.getByText("AI credits remaining: 3")).toBeTruthy();fireEvent.click(screen.getByRole("button",{name:"Retry last question"}));await ask();await screen.findByText("Recovered reply.");
  const posts=mocks.fetch.mock.calls.filter(([,init])=>init.method==="POST");expect(posts[0][1].body).toBe(posts[1][1].body);expect(posts[0][1].headers["X-Edulience-Chat-Request-Id"]).toBe(posts[1][1].headers["X-Edulience-Chat-Request-Id"]);
});
it("restores a conversation after refresh and clears it on account switching",async()=>{
  setup();const page=render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();await ask();await screen.findByText("Offline preview reply.");page.unmount();
  const next=render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByText("Offline preview reply.");
  mocks.auth.currentUser={uid:"owner-b",getIdToken:async()=>"token-b"} as User;next.rerender(<ProfileAssistantLayout context={{...context,ownerUid:"owner-b"}}>Other</ProfileAssistantLayout>);
  await waitFor(()=>expect(requests("/context").some(([,init])=>init.headers.Authorization==="Bearer token-b")).toBe(true));expect(screen.queryByText("Offline preview reply.")).toBeNull();
});
it("requires fresh external sharing permission after switching accounts",async()=>{
  setup({status:()=>approved(),read:async()=>ok(summary([],{...live,recordsPolicy:"owner-consented-provider-context"}))});const page=render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();fireEvent.click(screen.getByRole("button",{name:"Agree and continue"}));
  mocks.auth.currentUser={uid:"owner-b",getIdToken:async()=>"token-b"} as User;page.rerender(<ProfileAssistantLayout context={{...context,ownerUid:"owner-b"}}>Other</ProfileAssistantLayout>);await screen.findByRole("button",{name:"Agree and continue"});expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);
});
it("rejects guests before making any access or context request",async()=>{
  mocks.auth.currentUser=null;render(<ProfileAssistantLayout context={{...context,ownerUid:null}}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));expect(screen.getByRole("link",{name:"Sign Up / Log In"})).toBeTruthy();expect(mocks.fetch).not.toHaveBeenCalled();
});
it("does not refetch or cancel requests on an incidental Profile rerender",async()=>{
  setup();const page=render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();page.rerender(<ProfileAssistantLayout context={{...context,scope:"Fresh UI projection"}}>Updated</ProfileAssistantLayout>);await act(async()=>{});
  expect(requests("/access")).toHaveLength(1);expect(requests("/context")).toHaveLength(1);expect(requests("/access")[0][1].signal.aborted).toBe(false);
});
it("refreshes context when the owner's loaded history changes without erasing conversation",async()=>{
  setup();const page=render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();await ask();await screen.findByText("Offline preview reply.");
  page.rerender(<ProfileAssistantLayout context={{...context,loadedHistory:{manualIds:["owned-session"],assessmentIds:[]}}}>Updated</ProfileAssistantLayout>);await waitFor(()=>expect(requests("/context")).toHaveLength(2));expect(screen.getByText("Offline preview reply.")).toBeTruthy();
});
it("does not poll healthy access repeatedly",async()=>{
  vi.useFakeTimers();setup();render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"AI chat"}));});await act(async()=>{await vi.advanceTimersByTimeAsync(60000);});expect(requests("/access")).toHaveLength(1);
});
it("retries disconnected access on connectivity return without overlapping slow checks",async()=>{
  let checks=0,finish:(v:ReturnType<typeof ok>)=>void=()=>{};mocks.fetch.mockImplementation(async url=>url.endsWith("/context")?ok(summary()):++checks===1?Promise.reject(Error("Offline")):new Promise(resolve=>{finish=resolve;}));
  render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByText(/Chat can't connect/);fireEvent(window,new Event("online"));await waitFor(()=>expect(checks).toBe(2));fireEvent(window,new Event("online"));expect(checks).toBe(2);await act(async()=>{finish(ok(access()));});await screen.findByText("AI credits remaining: 3");
});
it.each([["expired","This chat session has ended"],["credits-exhausted","No AI credits remain today"],["credits-read-only","Your balance is connected"],["credits-unavailable","AI credits are unavailable"]])("distinguishes %s from disconnection",async(reason,text)=>{
  setup({status:()=>access({available:false,localSession:{reason,expiresAt:null}})});render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();await screen.findByText(new RegExp(text));expect(screen.queryByText(/Chat can't connect/)).toBeNull();
});
it("expires authorization locally without displaying a countdown",async()=>{
  const deadline=Date.now()+2000;vi.useFakeTimers();setup({status:()=>access({localSession:{reason:"active",expiresAt:deadline}})});render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"AI chat"}));});await act(async()=>{await vi.advanceTimersByTimeAsync(3000);});expect(screen.getByText("This chat session has ended.")).toBeTruthy();expect(screen.queryByText(/expires|owner-approved|trial/i)).toBeNull();expect(requests("/access")).toHaveLength(1);
});
it("shows an actionable record-read error instead of treating unavailable records as zero",async()=>{
  setup({read:async()=>({ok:false,status:503,json:async()=>({code:"profile_context_unavailable"})})});render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();await screen.findByRole("button",{name:"Retry loading results"});expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);expect(screen.queryByText(/zero observations|0 observations/)).toBeNull();
});
it("answers the authorized observation count with sources but no unsolicited snapshot",async()=>{
  setup({read:async()=>ok(summary([fact])),send:async()=>ok(reply("There are 10 Task observations in loaded history.",{answerKind:"profile-evidence",facts:[fact],factIds:[fact.id]}))});render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();await ask("How many Task observations are in loaded history?");await screen.findByText("There are 10 Task observations in loaded history.");expect(screen.getByLabelText("Sources")).toBeTruthy();
});
it("drops late context from a previous account",async()=>{
  let finish:(v:ReturnType<typeof ok>)=>void=()=>{};let reads=0;setup({read:async()=>++reads===1?new Promise(resolve=>{finish=resolve;}):ok(summary())});const page=render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();mocks.auth.currentUser={uid:"owner-b",getIdToken:async()=>"token-b"} as User;page.rerender(<ProfileAssistantLayout context={{...context,ownerUid:"owner-b"}}>Other</ProfileAssistantLayout>);await act(async()=>{finish(ok(summary([fact],{limitations:["PRIVATE_PREVIOUS_OWNER"]})));});expect(screen.queryByText("PRIVATE_PREVIOUS_OWNER")).toBeNull();
});
it("recovers a saved last-credit response after refresh with persisted consent and the original request ID",async()=>{
  let remaining=3,attempts=0;setup({status:()=>approved({available:remaining>0,sharedCredits:balance(remaining)}),read:async()=>ok(summary([],{...live,recordsPolicy:"owner-consented-provider-context"})),send:async()=>{if(++attempts===1){remaining=0;throw Error("Lost HTTP reply");}return ok(reply("Recovered durable last-credit reply.",{...live,recordsPolicy:"owner-consented-provider-context",sharedCredits:balance(0)}));}});
  const first=render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);await open();fireEvent.click(screen.getByRole("button",{name:"Agree and continue"}));await ask();await screen.findByRole("alert");
  const initial=mocks.fetch.mock.calls.find(([,init])=>init.method==="POST")![1];first.unmount();render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByText("AI credits remaining: 0");
  expect(screen.queryByRole("button",{name:"Agree and continue"})).toBeNull();await ask();await screen.findByText("Recovered durable last-credit reply.");const posts=mocks.fetch.mock.calls.filter(([,init])=>init.method==="POST");expect(posts[1][1].headers["X-Edulience-Chat-Request-Id"]).toBe(initial.headers["X-Edulience-Chat-Request-Id"]);expect(posts[1][1].body).toBe(initial.body);
});
