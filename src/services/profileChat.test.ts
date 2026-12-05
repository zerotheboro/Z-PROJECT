// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import type {User} from "firebase/auth";
import {localProfileChatConnector,profileChatAccess,profileChatBase,profileChatSessionAccess} from "./profileChat";
import type {ProfileChatRequest} from "./profileAssistantContext";
const mocks=vi.hoisted(()=>({auth:{currentUser:null as User|null},fetch:vi.fn()}));
vi.mock("../firebase",()=>({auth:mocks.auth}));
const fact={id:"server-only",label:"Abbreviation Lab",value:1,unit:"ratio" as const,correct:4,total:4,source:"Individual Training",date:null,definition:"Recorded task accuracy, not mastery."};
const credits={limit:3,used:0,reserved:0,remaining:3,plan:"free",deep:{limit:0,used:0,reserved:0,remaining:0,available:false},dayKey:"2026-12-05",timezone:"UTC"};
const meta={protocol:"edulience-profile-chat-production-1",available:true,reason:"active",scope:"legacy-profile-only",acceptedEvidence:"not-enabled",transportMode:"live",paidInference:"budget-controlled",recordsPolicy:"authenticated-profile-context",sharedCredits:credits};
const answer={...meta,text:"Abbreviation Lab: 100% (4/4 recorded).",facts:[fact],factIds:[fact.id],answerKind:"profile-evidence"};
const request:ProfileChatRequest={question:"My latest Individual Training?",messages:[{role:"user",text:"Why?"},{role:"assistant",text:"Unverified earlier answer"}],checkpoint:"manual:session",useProfileContext:true,
 context:{ownerUid:"a",scope:"test",facts:[{...fact,id:"PRIVATE_BROWSER_FACT"}],limitations:["PRIVATE_BROWSER_LIMITATION"]}};
const ok=(value:unknown)=>({ok:true,json:async()=>value});
beforeEach(()=>{vi.stubEnv("DEV",true);vi.stubEnv("PROD",false);vi.stubEnv("VITE_PROFILE_CHAT","");vi.stubEnv("VITE_API_BASE_URL","");mocks.auth.currentUser={uid:"a",getIdToken:vi.fn(async()=>"token-a")}as unknown as User;mocks.fetch.mockReset();vi.stubGlobal("fetch",mocks.fetch);});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it("uses Suggestion's configured origin for native development, ignoring obsolete owner routing",()=>{
 vi.stubEnv("VITE_PROFILE_CHAT","owner-approved-local");vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL","http://127.0.0.1:18086");expect(profileChatBase()).toBe("https://z-project-ba3t.onrender.com");
 vi.stubEnv("VITE_API_BASE_URL","http://127.0.0.1:18084");expect(profileChatBase()).toBe("http://127.0.0.1:18084");expect(mocks.fetch).not.toHaveBeenCalled();
});
it("cannot route a production build to a loopback development API",()=>{vi.stubEnv("PROD",true);vi.stubEnv("VITE_API_BASE_URL","http://127.0.0.1:18084");expect(profileChatBase()).toBeNull();});
it("has no owner eligibility or trial deadline even when stale trial metadata is returned",async()=>{
 mocks.fetch.mockResolvedValue(ok({...meta,publicRelease:false,ownerAcceptance:false,localSession:{expiresAt:1,reason:"expired"},messageAllowance:{remaining:0}}));
 expect(await profileChatSessionAccess("a",new AbortController().signal)).toMatchObject({available:true,mode:"live",expiresAt:null});
});
it("requires confirmed shared credits rather than a legacy personal allowance",async()=>{
 mocks.fetch.mockResolvedValue(ok({...meta,sharedCredits:undefined}));await expect(profileChatAccess("a",new AbortController().signal)).rejects.toThrow("Unconfirmed shared AI credits");
 const {sharedCredits,...without}=meta;mocks.fetch.mockResolvedValue(ok(without));expect(await profileChatSessionAccess("a",new AbortController().signal)).toMatchObject({available:false,reason:"credits-unavailable"});
});
it("denies anonymous guests before any access or inference request",async()=>{mocks.auth.currentUser={...mocks.auth.currentUser!,isAnonymous:true};await expect(profileChatAccess("a",new AbortController().signal)).rejects.toThrow("authentication");expect(mocks.fetch).not.toHaveBeenCalled();});
it("sends authenticated conversation and consent, never client-provided Profile facts",async()=>{
 mocks.fetch.mockResolvedValue(ok(answer));expect(await localProfileChatConnector.send(request,new AbortController().signal)).toMatchObject({facts:[fact],factIds:[fact.id]});
 const [url,init]=mocks.fetch.mock.calls[0];expect(url).toBe("https://z-project-ba3t.onrender.com/api/profile-chat");expect(init.headers.Authorization).toBe("Bearer token-a");expect(init.headers["X-Edulience-Profile-Sharing"]).toBe("allow");
 expect(JSON.parse(init.body)).toEqual({question:request.question,messages:request.messages,checkpoint:request.checkpoint});expect(init.body).not.toMatch(/PRIVATE_BROWSER|ownerUid/);expect(JSON.stringify(init.headers)).not.toMatch(/Owner-Trial|Quota-Signature/);
});
it("notifies both AI interfaces when a confirmed shared balance changes",async()=>{const listener=vi.fn();window.addEventListener("edulience-ai-credits-changed",listener);try{mocks.fetch.mockResolvedValue(ok({...answer,sharedCredits:{...credits,used:1,remaining:2}}));await localProfileChatConnector.send(request,new AbortController().signal);expect(listener).toHaveBeenCalledOnce();expect(listener.mock.calls[0][0].detail).toEqual({uid:"a"});}finally{window.removeEventListener("edulience-ai-credits-changed",listener);}});
it("rejects wrong owners and account changes during token acquisition",async()=>{
 await expect(profileChatAccess("b",new AbortController().signal)).rejects.toThrow();mocks.auth.currentUser!.getIdToken=vi.fn(async()=>{mocks.auth.currentUser={uid:"b"}as User;return"old";});await expect(localProfileChatConnector.send(request,new AbortController().signal)).rejects.toThrow();expect(mocks.fetch).not.toHaveBeenCalled();
});
it("drops a late previous-account response",async()=>{mocks.fetch.mockImplementation(async()=>{mocks.auth.currentUser={uid:"b"}as User;return ok(meta);});await expect(profileChatAccess("a",new AbortController().signal)).rejects.toThrow("Account changed");});
it("rejects invented source references and invalid recorded metrics",async()=>{
 mocks.fetch.mockResolvedValue(ok({...answer,factIds:["another-account"]}));await expect(localProfileChatConnector.send(request,new AbortController().signal)).rejects.toThrow("Unconfirmed source reference");
 mocks.fetch.mockResolvedValue(ok({...answer,facts:[{...fact,value:99}]}));await expect(localProfileChatConnector.send(request,new AbortController().signal)).rejects.toThrow("Unconfirmed profile answer");
});
it("does not label mock responses as genuine native inference",async()=>{mocks.fetch.mockResolvedValue(ok({...answer,transportMode:"mock"}));await expect(localProfileChatConnector.send(request,new AbortController().signal)).rejects.toThrow("Unconfirmed production response");});
it("reports exhaustion and malformed balances without inventing availability",async()=>{
 mocks.fetch.mockResolvedValue(ok({...meta,available:false,reason:"credits-exhausted",sharedCredits:{...credits,used:3,remaining:0}}));expect(await profileChatSessionAccess("a",new AbortController().signal)).toMatchObject({available:false,reason:"credits-exhausted"});
 mocks.fetch.mockResolvedValue(ok({...meta,sharedCredits:{...credits,remaining:99}}));await expect(profileChatAccess("a",new AbortController().signal)).rejects.toThrow("Unconfirmed shared AI credits");
});
