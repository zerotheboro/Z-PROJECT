// @vitest-environment jsdom
import React from "react";
import {it,expect,vi,beforeEach,afterEach} from "vitest";
import {render,screen,fireEvent,cleanup,waitFor,act} from "@testing-library/react";
import type {User} from "firebase/auth";
import ProfileAssistantLayout from "../components/ProfileAssistantLayout";
import {profileChatBase,profileChatSessionAccess} from "./profileChat";
const mocks=vi.hoisted(()=>({auth:{currentUser:null as User|null},fetch:vi.fn()}));
vi.mock("../firebase",()=>({auth:mocks.auth}));
vi.mock("./localTrainingCompletionConfig",()=>({localCompletionConfig:()=>null}));
const meta={protocol:"edulience-profile-chat-production-1",publicRelease:true,available:true,transportMode:"live",paidInference:"release-gated",recordsPolicy:"authenticated-profile-context",scope:"legacy-profile-only",acceptedEvidence:"not-enabled",conversationMode:"educational",profileState:{status:"withheld"}};
const credits=(plan="free")=>({limit:plan==="premium"?10:3,used:0,reserved:0,remaining:plan==="premium"?10:3,plan,deep:{limit:plan==="premium"?1:0,used:0,reserved:0,remaining:plan==="premium"?1:0,available:plan==="premium"},dayKey:"2026-12-05",timezone:"UTC"});
const context=(uid="free")=>({ownerUid:uid,scope:"saved Profile",facts:[],limitations:[]});
const fact={id:"owned-Lab",checkpoint:"manual:owned",label:"Abbreviation Lab",value:1,unit:"ratio",correct:4,total:4,date:"2026-11-02T12:00:00Z",source:"legacy individual practice",definition:"Recorded score",provenance:{kind:"individual-training",recordId:"owned",sessionId:"owned",methodId:"abbreviation",methodName:"ABBREVIATION!",phase:"Lab"}};
const ok=(body:unknown)=>({ok:true,json:async()=>body});
beforeEach(()=>{sessionStorage.clear();vi.stubEnv("DEV",true);vi.stubEnv("PROD",false);vi.stubEnv("VITE_PROFILE_CHAT","production");mocks.auth.currentUser={uid:"free",getIdToken:async()=>"free-token"}as User;vi.stubGlobal("fetch",mocks.fetch);mocks.fetch.mockReset();});
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals();});
it.each(["free","premium"])("routes %s directly to Render, automatically retrieves owner context and requires consent before sending",async plan=>{
  mocks.auth.currentUser={uid:plan,getIdToken:async()=>`${plan}-token`}as User;
  mocks.fetch.mockImplementation(async(url,init)=>url.endsWith("/access")?ok({...meta,reason:"active",sharedCredits:credits(plan)}):url.endsWith("/context")?ok({...meta,facts:[fact],limitations:[],state:{suggestions:[]}}):ok({...meta,text:"ABBREVIATION! Lab: 100% (4/4 recorded).",answerKind:"profile-evidence",facts:[fact],factIds:[fact.id],sharedCredits:{...credits(plan),used:1,remaining:credits(plan).remaining-1}}));
  render(<ProfileAssistantLayout context={context(plan)}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByText(`AI credits remaining: ${credits(plan).remaining}`);
  await waitFor(()=>expect(mocks.fetch.mock.calls.some(([url])=>url.endsWith("/context"))).toBe(true));expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);
  const read=mocks.fetch.mock.calls.find(([url])=>url.endsWith("/context"))!;expect(read[1].headers.Authorization).toBe(`Bearer ${plan}-token`);expect(read[1].headers["X-Edulience-Profile-Sharing"]).toBeUndefined();
  fireEvent.click(screen.getByRole("button",{name:"Allow sharing with AI"}));fireEvent.change(screen.getByLabelText("Ask about your profile"),{target:{value:"My latest Individual Training?"}});await waitFor(()=>expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(false));fireEvent.click(screen.getByRole("button",{name:"Send"}));
  await screen.findByText("ABBREVIATION! Lab: 100% (4/4 recorded).");const post=mocks.fetch.mock.calls.find(([,init])=>init.method==="POST")!;
  expect(post[0]).toBe("https://z-project-ba3t.onrender.com/api/profile-chat");expect(post[1].headers["X-Edulience-Profile-Sharing"]).toBe("allow");expect(JSON.stringify(post[1].headers)).not.toMatch(/Owner-Trial|Quota-Signature|BRIDGE_SECRET/);expect(post[1].body).not.toMatch(/ownerUid|facts|owned-Lab/);
  expect(screen.getByRole("link",{name:/Individual Training.*ABBREVIATION!/}).getAttribute("href")).toBe("#/training/profile?session=manual%3Aowned");expect(screen.queryByText("Preview")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Stop sharing with AI"}));expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);
});
it("uses the Render route in production builds even if a local testing API override remains configured",()=>{
  vi.stubEnv("PROD",true);vi.stubEnv("VITE_PROFILE_CHAT","mock-local");vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL","http://127.0.0.1:18086");expect(profileChatBase()).toBe("https://z-project-ba3t.onrender.com");
});
it("opens the same production UI and consent flow for the authorized acceptance owner while public access stays off",async()=>{
  mocks.fetch.mockImplementation(async(url)=>url.endsWith("/access")?ok({...meta,publicRelease:false,ownerAcceptance:true,sharedCredits:credits()}):ok({...meta,publicRelease:false,ownerAcceptance:true,facts:[],limitations:[],state:{suggestions:[]}}));
  render(<ProfileAssistantLayout context={context()}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByRole("button",{name:"Allow sharing with AI"});
  await waitFor(()=>expect(mocks.fetch.mock.calls.some(([url])=>url.endsWith("/context"))).toBe(true));expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);
  expect(mocks.fetch.mock.calls[0][0]).toBe("https://z-project-ba3t.onrender.com/api/profile-chat/access");
});
it("keeps the public release closed without fetching records or sending a provider request",async()=>{
  mocks.fetch.mockResolvedValue(ok({...meta,publicRelease:false,available:false,reason:"release-disabled",sharedCredits:credits()}));render(<ProfileAssistantLayout context={context()}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByText("AI chat is not available yet.");expect(mocks.fetch).toHaveBeenCalledOnce();expect(screen.queryByRole("button",{name:"Allow sharing with AI"})).toBeNull();
});
it("does not accept a legacy/local owner service as production authorization",async()=>{
  mocks.fetch.mockResolvedValue(ok({available:true,scope:"legacy-profile-only",acceptedEvidence:"not-enabled",sharedCredits:credits()}));await expect(profileChatSessionAccess("free",new AbortController().signal)).rejects.toThrow("production Chat release");
});
it("clears consent and ignores a late previous-account context response",async()=>{
  let finish:(v:ReturnType<typeof ok>)=>void=()=>{};mocks.fetch.mockImplementation(async(url,init)=>url.endsWith("/access")?ok({...meta,sharedCredits:credits()}):init.headers.Authorization==="Bearer free-token"?new Promise(resolve=>{finish=resolve;}):ok({...meta,facts:[],limitations:[],state:{suggestions:[]}}));
  const page=render(<ProfileAssistantLayout context={context()}>Profile</ProfileAssistantLayout>);fireEvent.click(screen.getByRole("button",{name:"AI chat"}));await screen.findByRole("button",{name:"Allow sharing with AI"});fireEvent.click(screen.getByRole("button",{name:"Allow sharing with AI"}));
  mocks.auth.currentUser={uid:"second",getIdToken:async()=>"second-token"}as User;page.rerender(<ProfileAssistantLayout context={context("second")}>Other</ProfileAssistantLayout>);await act(async()=>{finish(ok({...meta,facts:[fact],limitations:["PRIVATE_PREVIOUS_OWNER"],state:{suggestions:[]}}));});await screen.findByRole("button",{name:"Allow sharing with AI"});expect(screen.queryByText("PRIVATE_PREVIOUS_OWNER")).toBeNull();expect(screen.getByRole("button",{name:"Send"}).hasAttribute("disabled")).toBe(true);
});
