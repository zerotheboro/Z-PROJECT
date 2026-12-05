import { it,expect,vi,afterEach } from "vitest";
import { once } from "node:events";
import { randomUUID,createHash } from "node:crypto";
import { createRecommendationApp as createNativeApp,AI_RECOMMENDATION_STANDARD_MODEL as model } from "../server.js";
import { createFirebaseAIRecommendationQuotaManager } from "../aiRecommendationQuota.js";
import { createRemoteRecommendationCredits,createConfiguredRecommendationCredits } from "../scripts/profile-chat-shared-authority.mjs";
import { mountProfileChatQuotaBridge,PROFILE_CHAT_QUOTA_PATH,readProfileChatQuotaBridgeConfig,quotaBridgeSignature } from "../profileChatQuotaBridge.js";
import express from "express";
import { attachLocalProfileChat } from "../scripts/local-profile-chat.mjs";
import { createWithheldProfileChatReader } from "../profileChat.js";
// Archived bridge protocol replay only. The normal backend no longer mounts
// these endpoints, even when obsolete environment variables remain present.
function createRecommendationApp(options) {
  const app=createNativeApp(options);
  mountProfileChatQuotaBridge(app,{quota:options.aiRecommendationQuotaManager,config:options.profileChatQuotaBridgeConfig,now:options.now,logger:options.logger});
  return app;
}
class DB {
  documents=new Map();tail=Promise.resolve();
  collection(name){return{doc:id=>this.ref(`${name}/${id}`)}}
  ref(path){return{path,collection:name=>({doc:id=>this.ref(`${path}/${name}/${id}`)}),get:async()=>({exists:this.documents.has(path),data:()=>structuredClone(this.documents.get(path))})}}
  runTransaction(fn){const work=this.tail.then(async()=>{const writes=[];const result=await fn({get:r=>r.get(),set:(r,v,o)=>writes.push([r,v,o])});for(const[r,v,o]of writes)this.documents.set(r.path,o?.merge?{...this.documents.get(r.path),...v}:v);return result;});this.tail=work.catch(()=>{});return work;}
}
const config={mode:"owner-only",projectId:"normal-project",ownerUid:"synthetic-owner",secret:"s".repeat(64)};
const jwt=`x.${Buffer.from(JSON.stringify({aud:config.projectId})).toString("base64url")}.x`;
const answer=()=>({status:200,body:{text:"Opportunity cost is the next best alternative forgone.",scope:"legacy-profile-only",supported:true,answerKind:"general-explanation",facts:[],factIds:[]}});
const request=()=>({namespace:config.projectId,uid:config.ownerUid,token:"owner-token",requestId:`chat-2026-12-04-${randomUUID()}`,request:{question:"PRIVATE_QUESTION",messages:[]}});
const suggestion={user_problem:"Needs a reliable study routine",recommended_methods:[{name:"Active Recall",branch:"meta-learn",reason:"Retrieving studied material supports practice.",warning:"Check answers against a reliable source."}],study_plan:"Study, recall and check.",final_note:"Start with one short session."};
const running=[];afterEach(async()=>{for(const s of running.splice(0)){s.closeAllConnections();await new Promise(done=>s.close(done));}vi.unstubAllEnvs();});
async function start({db=new DB(),bridge=config,clock={value:Date.UTC(2026,11,4,12)},manager}={}){
  const quota=manager??createFirebaseAIRecommendationQuotaManager({getFirestore:()=>db,now:()=>clock.value});
  const provider=vi.fn(()=>({withResponse:async()=>({data:{model,output_text:JSON.stringify(suggestion)},response:{status:200}})}));
  const app=createRecommendationApp({aiRecommendationQuotaManager:quota,profileChatQuotaBridgeConfig:bridge,openAIClient:{responses:{create:provider}},now:()=>clock.value,
    verifyFirebaseToken:async token=>{if(!["owner-token","other-token","other-project","anonymous",jwt].includes(token))throw Error("Bad token");return{uid:token==="other-token"?"other":config.ownerUid,aud:token==="other-project"?"wrong-project":config.projectId,firebase:{sign_in_provider:token==="anonymous"?"anonymous":"password"}};},logger:{info(){},warn(){},error(){}}});
  const server=app.listen(0,"127.0.0.1");running.push(server);await once(server,"listening");const base=`http://127.0.0.1:${server.address().port}`;
  const wires=[];const fetchImpl=async(url,init)=>{wires.push({path:new URL(url).pathname,...init});return fetch(base+new URL(url).pathname,init);};
  const client=()=>createRemoteRecommendationCredits({...config,fetchImpl,now:()=>clock.value});
  return{db,quota,clock,server,base,provider,client,fetchImpl,wires};
}
it("keeps the bridge disabled by default and rejects incomplete activation",async()=>{
  expect(readProfileChatQuotaBridgeConfig({})).toBeNull();expect(()=>readProfileChatQuotaBridgeConfig({PROFILE_CHAT_QUOTA_BRIDGE_MODE:"owner-only"})).toThrow();
  expect(createConfiguredRecommendationCredits({projectId:config.projectId,ownerUid:config.ownerUid}).writable).toBe(false);
  const s=await start({bridge:null});expect((await fetch(s.base+PROFILE_CHAT_QUOTA_PATH+"/capabilities")).status).toBe(404);expect(s.db.documents.size).toBe(0);
});
it("requires verified owner authentication, signed service authority, correct project and fresh signatures before touching the ledger",async()=>{
  const s=await start(),path=PROFILE_CHAT_QUOTA_PATH+"/capabilities",timestamp=String(s.clock.value);
  const call=async(token,time=timestamp,signature)=>fetch(s.base+path,{headers:{...(token?{Authorization:`Bearer ${token}`}:{ }),"X-Edulience-Quota-Time":time,"X-Edulience-Quota-Signature":signature??quotaBridgeSignature({secret:config.secret,token:token??"",timestamp:time,method:"GET",path})}});
  expect((await call(null)).status).toBe(401);expect((await call("other-token")).status).toBe(403);expect((await call("other-project")).status).toBe(403);expect((await call("anonymous")).status).toBe(401);
  expect((await call("owner-token",String(s.clock.value-61000))).status).toBe(403);expect((await call("owner-token",timestamp,"0".repeat(64))).status).toBe(403);expect(s.db.documents.size).toBe(0);
});
it("reserves before generation, durably stores before one charge and replays across client restarts without another inference",async()=>{
  const s=await start(),entry=request(),generate=vi.fn(async()=>{expect((await s.quota.getAccess({uid:entry.uid})).reserved).toBe(1);return answer();});
  const finalize=s.quota.finalize;s.quota.finalize=async(...args)=>{expect([...s.db.documents.values()].flatMap(v=>Object.values(v.reservations??{})).some(r=>r.responseReady&&r.response.body.text===answer().body.text)).toBe(true);return finalize(...args);};
  expect((await s.client().run(entry,generate)).body.sharedCredits.used).toBe(1);expect((await s.client().run(entry,generate)).body.replayed).toBe(true);expect(generate).toHaveBeenCalledOnce();
  const begin=s.wires.find(w=>w.body&&JSON.parse(w.body).action==="begin");expect(begin.body).not.toContain("PRIVATE_QUESTION");expect(Object.keys(JSON.parse(begin.body)).sort()).toEqual(["action","requestHash","requestId"]);
});
it.each(["failed","empty","bad-sources","throw"])("%s replies release reservations with zero charges and never retry generation",async kind=>{
  const s=await start(),entry=request(),generate=vi.fn(async()=>{if(kind==="throw")throw Error("Provider failure");return kind==="failed"?{status:503,body:{code:"chat_unavailable"}}:kind==="empty"?{...answer(),body:{...answer().body,text:""}}:{...answer(),body:{...answer().body,factIds:["missing"]}};});
  expect((await s.client().run(entry,generate)).status).toBe(503);expect((await s.quota.getAccess({uid:entry.uid}))).toMatchObject({used:0,reserved:0});await s.client().run(entry,generate);expect(generate).toHaveBeenCalledOnce();
});
it("concurrent Chat and real Recommendation HTTP requests cannot overspend the same account",async()=>{
  const s=await start();await s.quota.consume({uid:config.ownerUid});await s.quota.consume({uid:config.ownerUid});const generate=vi.fn(async()=>answer());
  const results=await Promise.all([s.client().run(request(),generate),fetch(s.base+"/api/recommend",{method:"POST",headers:{Authorization:"Bearer owner-token","Content-Type":"application/json"},body:JSON.stringify({biggestProblem:"I forget what I studied before exams.",methodQuestion:"How can I remember concepts reliably?",extraContext:"I study Economics.",mode:"standard"})})]);
  expect(results.filter(r=>r.status===200)).toHaveLength(1);expect((await s.quota.getAccess({uid:config.ownerUid})).used).toBe(3);expect(generate.mock.calls.length+s.provider.mock.calls.length).toBe(1);
});
it("recovers a saved reply after authority restart and failed finalization",async()=>{
  const s=await start(),entry=request(),generate=vi.fn(async()=>answer());s.quota.finalize=async()=>{throw Error("Lost commit");};expect((await s.client().run(entry,generate)).status).toBe(503);
  const restarted=await start({db:s.db,clock:s.clock});expect((await restarted.client().run(entry,generate)).body.sharedCredits).toMatchObject({used:1,reserved:0});expect(generate).toHaveBeenCalledOnce();
});
it("recovers a lost completion HTTP response without duplicate charge or inference",async()=>{
  const s=await start(),entry=request(),generate=vi.fn(async()=>answer());let lost=false;
  const fetchImpl=async(url,init)=>{const r=await s.fetchImpl(url,init);if(init.body&&JSON.parse(init.body).action==="complete"&&!lost){lost=true;await r.json();throw Error("Lost response");}return r;};
  const client=createRemoteRecommendationCredits({...config,fetchImpl,now:()=>s.clock.value});expect((await client.run(entry,generate)).status).toBe(503);expect((await s.client().run(entry,generate)).body.replayed).toBe(true);expect(generate).toHaveBeenCalledOnce();expect((await s.quota.getAccess({uid:entry.uid})).used).toBe(1);
});
it("fails closed on a lost execution grant instead of repeating an unknown outcome",async()=>{
  const s=await start(),entry=request(),generate=vi.fn(async()=>answer());const fetchImpl=async(url,init)=>{const r=await s.fetchImpl(url,init);if(init.body&&JSON.parse(init.body).action==="begin"){await r.json();throw Error("Lost grant");}return r;};
  const client=createRemoteRecommendationCredits({...config,fetchImpl,now:()=>s.clock.value});expect((await client.run(entry,generate)).status).toBe(503);expect((await s.client().run(entry,generate)).status).toBe(409);expect(generate).not.toHaveBeenCalled();expect((await s.quota.getAccess({uid:entry.uid}))).toMatchObject({used:0,reserved:1});
});
it("preserves UTC reset, old-day reply recovery and request conflict protection",async()=>{
  const s=await start(),entry=request(),generate=vi.fn(async()=>answer());await s.client().run(entry,generate);s.clock.value+=86400000;
  expect((await s.client().run(entry,generate)).body.sharedCredits).toMatchObject({used:0,remaining:3});expect((await s.client().run({...entry,request:{question:"Changed"}},generate)).status).toBe(409);expect(generate).toHaveBeenCalledOnce();
});
it("never starts inference when the deployed bridge contract is unavailable",async()=>{
  const s=await start({bridge:null}),generate=vi.fn(async()=>answer());expect(await s.client().ready(request())).toBe(false);expect((await s.client().run(request(),generate)).status).toBe(503);expect(generate).not.toHaveBeenCalled();expect(s.db.documents.size).toBe(0);
});
it("rejects tampered service assertions and forged completion leases without charging or releasing another attempt",async()=>{
  const s=await start(),entry=request(),requestHash=createHash("sha256").update("synthetic digest").digest("hex"),path=PROFILE_CHAT_QUOTA_PATH+"/transaction";
  async function send(body,alter=false){const timestamp=String(s.clock.value),signature=quotaBridgeSignature({secret:config.secret,token:"owner-token",timestamp,method:"POST",path,body});const r=await fetch(s.base+path,{method:"POST",headers:{Authorization:"Bearer owner-token","Content-Type":"application/json","X-Edulience-Quota-Time":timestamp,"X-Edulience-Quota-Signature":signature},body:JSON.stringify(alter?{...body,requestHash:"0".repeat(64)}:body)});return{status:r.status,body:await r.json()};}
  expect((await send({action:"begin",requestId:entry.requestId,requestHash},true)).status).toBe(403);expect(s.db.documents.size).toBe(0);
  const grant=await send({action:"begin",requestId:entry.requestId,requestHash});expect(grant.body.phase).toBe("execute");
  expect((await send({action:"complete",requestId:entry.requestId,requestHash,lease:{...grant.body.lease,token:randomUUID()},result:answer()})).status).toBe(409);
  expect((await s.quota.getAccess({uid:entry.uid}))).toMatchObject({used:0,reserved:1});
});
it("connects the existing consented local Chat HTTP flow to the authorized Suggestion ledger without provider calls on retrieval or retry",async()=>{
  const s=await start();for(const[key,value]of Object.entries({GCLOUD_PROJECT:"demo-edulience-phase2a",FIREBASE_PROJECT_ID:"demo-edulience-phase2a",FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099",FIRESTORE_EMULATOR_HOST:"127.0.0.1:18787"}))vi.stubEnv(key,value);
  const create=vi.fn(()=>({withResponse:async()=>({data:{model:"gpt-6-luna",output_text:JSON.stringify({answer:answer().body.text,supported:false,answerKind:"general-explanation",factIds:[]})}})}));
  const client={responses:{create}},trial={protocol:"authenticated-owner-records-1",ownerUid:config.ownerUid,projectId:config.projectId,client,runWithConsent:(_identity,operation)=>operation(),selectProfileContext:value=>value};
  const app=express(),service=attachLocalProfileChat(app,{client,enabled:true,transportMode:"live",conversationMode:"educational",profileReader:createWithheldProfileChatReader(),normalAccountAuth:{projectId:config.projectId,verify:async token=>{if(token!==jwt)throw Error("Bad token");return{uid:config.ownerUid,aud:config.projectId,iss:`https://securetoken.google.com/${config.projectId}`,firebase:{sign_in_provider:"password"}};}},onlyOwnerUid:config.ownerUid,recordsPolicy:"none",messageQuota:{},sharedCreditsEnabled:true,normalAccountCredits:s.client(),ownerRecordTrial:trial,readOwnRecords:async()=>({facts:[],limitations:[],state:{status:"empty",acceptedEvidence:"not-enabled",suggestions:[]}}),accessStatus:async()=>({available:true,turnsRemaining:6,expiresAt:null,wallClockExpiration:"owner-removed",profileState:{status:"withheld"}}),logger:{info(){},warn(){}}});
  const server=app.listen(0,"127.0.0.1");running.push(server);await once(server,"listening");const base=`http://127.0.0.1:${server.address().port}/api/profile-chat`,headers={Authorization:`Bearer ${jwt}`,"Content-Type":"application/json"};
  try{
    const access=await fetch(base+"/access",{headers});expect(await access.json()).toMatchObject({available:true,sharedCredits:{remaining:3}});
    expect((await fetch(base+"/context",{headers:{...headers,"X-Edulience-Profile-Context":"own-records"}})).status).toBe(200);expect(create).not.toHaveBeenCalled();
    const entry=request(),options={method:"POST",headers:{...headers,"X-Edulience-Profile-Context":"owner-provider-records-1","X-Edulience-Chat-Request-Id":entry.requestId},body:JSON.stringify({question:"Explain opportunity cost",messages:[]})};
    const result=await fetch(base,options),body=await result.json();expect(result.status,JSON.stringify({body,providerCalls:create.mock.calls.length,paths:s.wires.map(w=>w.path)})).toBe(200);expect(body).toMatchObject({text:answer().body.text,sharedCredits:{used:1,remaining:2}});
    const rec=await fetch(s.base+"/api/recommend/access",{headers});expect((await rec.json()).remaining).toBe(2);
    expect((await fetch(base,options)).status).toBe(200);expect(create).toHaveBeenCalledOnce();expect((await s.quota.getAccess({uid:config.ownerUid})).used).toBe(1);
  }finally{await service.close();}
});
