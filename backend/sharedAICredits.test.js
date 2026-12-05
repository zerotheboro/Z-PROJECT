import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createFirebaseAIRecommendationQuotaManager, createSharedProfileChatQuota, AI_DAILY_USAGE_COLLECTION } from "../aiRecommendationQuota.js";
import { createRecommendationApp, AI_RECOMMENDATION_STANDARD_MODEL as model } from "../server.js";
import { createWithheldProfileChatReader } from "../profileChat.js";
class MemoryFirestore {
  documents = new Map(); tail = Promise.resolve(); failReadyFinalize = false;
  collection(name) { return { doc: id => this.ref(`${name}/${id}`) }; }
  ref(path) { return { path, collection:name=>({doc:id=>this.ref(`${path}/${name}/${id}`)}),get:async()=>({exists:this.documents.has(path),data:()=>structuredClone(this.documents.get(path))}) }; }
  runTransaction(fn) {
    const work=this.tail.then(async()=>{const writes=[];const result=await fn({get:ref=>ref.get(),set:(ref,data,options)=>writes.push({ref,data,options})});
      for(const {data} of writes) if(this.failReadyFinalize && Object.values(data.reservations??{}).some(r=>r.feature==="profile-chat"&&r.state==="completed")) {this.failReadyFinalize=false;throw Error("Lost commit");}
      for(const {ref,data,options} of writes) this.documents.set(ref.path,options?.merge?{...this.documents.get(ref.path),...data}:data);
      return result;});this.tail=work.catch(()=>{});return work;
  }
}
const start=Date.UTC(2026,11,4,12), result=()=>({status:200,body:{text:"An offline educational response.",facts:[],factIds:[]}});
function setup() {let time=start;const db=new MemoryFirestore(),manager=()=>createFirebaseAIRecommendationQuotaManager({getFirestore:()=>db,now:()=>time});return{db,manager,advance:ms=>{time+=ms;},entry:(uid="a")=>({uid,requestId:`chat-${new Date(time).toISOString().slice(0,10)}-${randomUUID()}`,request:{question:"Explain opportunity cost",messages:[]}})};}
it("one usable response is durably ready before exactly one shared credit is finalized",async()=>{
  const s=setup(),q=s.manager(),entry=s.entry();let ready;
  const finalize=q.finalize;q.finalize=async(...args)=>{ready=[...s.db.documents.values()].flatMap(d=>Object.values(d.reservations??{})).find(r=>r.responseReady);return finalize(...args);};
  const answer=await q.runChat(entry,async()=>result());expect(answer.status).toBe(200);expect(answer.body.sharedCredits).toMatchObject({used:1,remaining:2});
  expect(ready.response.body.text).toBe(result().body.text);expect(ready.request).toBeUndefined();
});
it.each(["failed","empty","rejected","oversized"])("%s responses consume zero credits",async kind=>{
  const s=setup(),q=s.manager();const response=kind==="empty"?{status:200,body:{text:" "}}:kind==="oversized"?{status:200,body:{text:"a".repeat(5001)}}:{status:kind==="rejected"?400:503,body:{error:"unavailable"}};
  expect((await q.runChat(s.entry(),async()=>response)).status).not.toBe(200);expect((await q.getAccess({uid:"a"})).used).toBe(0);expect((await q.getAccess({uid:"a"})).reserved).toBe(0);
});
it("Recommendations and Chat share exactly the same daily balance and Deep restrictions",async()=>{
  const s=setup(),recommendation=s.manager(),chat=s.manager();await recommendation.consume({uid:"a"});
  expect((await chat.runChat(s.entry(),async()=>result())).body.sharedCredits.remaining).toBe(1);
  expect((await recommendation.getAccess({uid:"a"})).used).toBe(2);
  await expect(recommendation.reserve({uid:"a"},{mode:"deep"})).rejects.toMatchObject({code:"ai_deep_requires_premium"});
  expect((await recommendation.getAccess({ip:"synthetic-guest"})).limit).toBe(1);
  s.db.documents.set("users/premium/entitlements/current",{plan:"premium",status:"active"});
  expect((await recommendation.getAccess({uid:"premium"})).limit).toBe(10);
  await chat.runChat(s.entry("premium"),async()=>result());await recommendation.consume({uid:"premium"},"deep");
  await expect(recommendation.reserve({uid:"premium"},{mode:"deep"})).rejects.toMatchObject({code:"ai_deep_daily_quota_exceeded"});
  expect((await recommendation.getAccess({uid:"premium"})).used).toBe(2);
  expect((await recommendation.getAccess({uid:"a"})).limit).toBe(3);
});
it("lost replies replay after restart and TTL without provider calls or double deduction",async()=>{
  const s=setup(),entry=s.entry(),generate=vi.fn(async()=>result());await s.manager().runChat(entry,generate);
  s.advance(20*60000);const replay=await s.manager().runChat(entry,generate);expect(replay.body.replayed).toBe(true);expect(generate).toHaveBeenCalledOnce();expect(replay.body.sharedCredits.used).toBe(1);
  expect((await s.manager().runChat({...entry,request:{question:"Different"}},generate)).status).toBe(409);
  expect((await s.manager().runChat({...entry,uid:"b"},generate)).body.sharedCredits.used).toBe(1);
});
it("recovers a durably saved reply after finalization fails without regenerating it",async()=>{
  const s=setup(),entry=s.entry(),generate=vi.fn(async()=>result());s.db.failReadyFinalize=true;
  expect((await s.manager().runChat(entry,generate)).status).toBe(503);
  expect((await s.manager().getAccess({uid:"a"})).reserved).toBe(1);
  expect((await s.manager().runChat(entry,generate)).body.sharedCredits).toMatchObject({used:1,reserved:0});expect(generate).toHaveBeenCalledOnce();
});
it("concurrent requests across manager instances cannot overspend, and a pending duplicate never calls the provider",async()=>{
  const s=setup(),entry=s.entry();let release,entered;const inside=new Promise(done=>{entered=done;});
  const first=s.manager().runChat(entry,async()=>{entered();await new Promise(done=>{release=done;});return result();});await inside;
  const duplicate=vi.fn(async()=>result());expect((await s.manager().runChat(entry,duplicate)).status).toBe(409);expect(duplicate).not.toHaveBeenCalled();
  const others=await Promise.all([s.manager().runChat(s.entry(),async()=>result()),s.manager().runChat(s.entry(),async()=>result()),
    ...Array.from({length:2},()=>s.manager().consume({uid:"a"}).then(()=>({status:200})).catch(e=>({status:e.status})))]);
  release();await first;expect(others.filter(r=>r.status===200)).toHaveLength(2);expect((await s.manager().getAccess({uid:"a"})).used).toBe(3);
});
it("UTC reset preserves old response recovery without charging the new day",async()=>{
  const s=setup(),entry=s.entry(),generate=vi.fn(async()=>result());await s.manager().runChat(entry,generate);s.advance(86400000);
  expect((await s.manager().getAccess({uid:"a"})).remaining).toBe(3);
  expect((await s.manager().runChat(entry,generate)).body.sharedCredits.used).toBe(0);expect(generate).toHaveBeenCalledOnce();
  expect((await s.manager().runChat({...entry,requestId:entry.requestId+"new"},generate)).status).toBe(409);
});
it("Recommendation receipts are saved before charging and recover after restart, last-credit use and UTC rollover",async()=>{
  const s=setup(),q=s.manager(),entry={...s.entry(),mode:"standard"};entry.requestId=entry.requestId.replace(/^chat-/,"recommend-");
  const response={status:200,body:{recommended_methods:[{name:"Active Recall"}]}};
  const generate=vi.fn(async()=>response);s.db.failReadyFinalize=true;
  // Use the same lost-finalization fault for either feature.
  const finalize=q.finalize;q.finalize=async()=>{throw Error("Lost finalize");};
  expect((await q.runRecommendation(entry,generate)).status).toBe(503);
  s.db.failReadyFinalize=false;q.finalize=finalize;
  expect((await s.manager().runRecommendation(entry,generate)).body.sharedCredits.used).toBe(1);
  await s.manager().consume({uid:"a"});await s.manager().consume({uid:"a"});
  expect((await s.manager().runRecommendation(entry,generate)).body.sharedCredits.used).toBe(3);
  s.advance(86400000);expect((await s.manager().runRecommendation(entry,generate)).body.sharedCredits.used).toBe(0);
  expect(generate).toHaveBeenCalledOnce();
});
it("Recommendation failures cost zero and durable Deep receipts retain the existing Premium restriction",async()=>{
  const s=setup(),entry={...s.entry(),mode:"deep"};entry.requestId=entry.requestId.replace(/^chat-/,"recommend-");
  const generate=vi.fn(async()=>({status:200,body:{recommended_methods:[{name:"Active Recall"}]}}));
  expect((await s.manager().runRecommendation(entry,generate)).status).toBe(403);expect(generate).not.toHaveBeenCalled();
  const standard={...entry,mode:"standard"};
  expect((await s.manager().runRecommendation(standard,async()=>({status:200,body:{recommended_methods:[]}}))).status).toBe(503);
  expect((await s.manager().getAccess({uid:"a"})).used).toBe(0);
  s.db.documents.set("users/premium/entitlements/current",{plan:"premium",status:"active"});
  expect((await s.manager().runRecommendation({...entry,uid:"premium"},generate)).body.sharedCredits.deep.used).toBe(1);
  expect((await s.manager().runRecommendation({...entry,uid:"premium"},generate)).body.sharedCredits.deep.used).toBe(1);
  expect(generate).toHaveBeenCalledOnce();
  const guest={...standard,uid:undefined,ip:"synthetic-offline-guest"};
  expect((await s.manager().runRecommendation(guest,generate)).body.sharedCredits).toMatchObject({plan:"guest",used:1,remaining:0});
  expect((await s.manager().runRecommendation(guest,generate)).body.replayed).toBe(true);
  expect(generate).toHaveBeenCalledTimes(2);
});
it("mock previews never charge credits, and a wrong quota realm fails closed before live generation",async()=>{
  const s=setup(),manager=s.manager(),entry={...s.entry(),namespace:"other"},generate=vi.fn(async()=>result());
  const live=createSharedProfileChatQuota({manager,namespace:"demo"});expect((await live.run(entry,generate)).status).toBe(503);expect(generate).not.toHaveBeenCalled();
  const preview=createSharedProfileChatQuota({manager,namespace:"demo",preview:true});expect((await preview.run(entry,generate)).body.previewCreditCost).toBe(0);expect((await manager.getAccess({uid:"a"})).used).toBe(0);
});
it("authenticated backend Chat and recommendation access expose the same authoritative balance; guests/anonymous are denied",async()=>{
  const s=setup(),q=s.manager();
  const suggestion={user_problem:"Needs a reliable study routine",recommended_methods:[{name:"Active Recall",branch:"meta-learn",reason:"Retrieving studied material supports practice.",warning:"Check answers against a reliable source."}],study_plan:"Study, recall and check.",final_note:"Start with one short session."};
  const client={responses:{create:vi.fn(params=>({withResponse:async()=>({data:{model,output_text:JSON.stringify(params.text.format.name==="edulience_recommendation"?suggestion:{answer:"Opportunity cost is the next best alternative forgone.",supported:true,factIds:[],answerKind:"general-explanation"})},response:{status:200}})}))}};
  const app=createRecommendationApp({openAIClient:client,profileChatEnabled:true,profileChatConversationMode:"educational",profileChatReader:createWithheldProfileChatReader(),aiRecommendationQuotaManager:q,verifyFirebaseToken:async t=>({uid:t,firebase:{sign_in_provider:t==="anon"?"anonymous":"password"}}),logger:{info(){},warn(){},error(){}}});
  const server=app.listen(0,"127.0.0.1");await once(server,"listening");const base=`http://127.0.0.1:${server.address().port}`;
  const get=async(path,token="a")=>{const r=await fetch(base+path,{headers:token?{Authorization:`Bearer ${token}`}:{}});return{status:r.status,body:await r.json()};};
  try {
    expect((await get("/api/profile-chat/access",null)).status).toBe(401);expect((await get("/api/profile-chat/access","anon")).status).toBe(403);
    const entry=s.entry();const r=await fetch(base+"/api/profile-chat",{method:"POST",headers:{Authorization:"Bearer a","Content-Type":"application/json","X-Edulience-Chat-Request-Id":entry.requestId},body:JSON.stringify(entry.request)});expect(r.status).toBe(200);
    const a=(await get("/api/profile-chat/access")).body.sharedCredits,b=(await get("/api/recommend/access")).body;expect(a).toEqual(b);expect(a.used).toBe(1);
    const recommendationRequest={method:"POST",headers:{Authorization:"Bearer a","Content-Type":"application/json","X-Edulience-Recommendation-Request-Id":entry.requestId.replace(/^chat-/,"recommend-")},body:JSON.stringify({biggestProblem:"I forget what I studied before exams.",methodQuestion:"How can I remember concepts reliably?",extraContext:"I study Economics from textbooks.",mode:"standard"})};
    const rec=await fetch(base+"/api/recommend",recommendationRequest);
    expect(rec.status).toBe(200);expect((await get("/api/profile-chat/access")).body.sharedCredits.used).toBe(2);
    expect((await get("/api/recommend/access")).body.remaining).toBe(1);
    const replay=await fetch(base+"/api/recommend",recommendationRequest);expect(replay.status).toBe(200);expect((await replay.json()).replayed).toBe(true);
    expect(client.responses.create).toHaveBeenCalledTimes(2);expect((await get("/api/recommend/access")).body.remaining).toBe(1);
    expect([...s.db.documents.keys()].filter(p=>p.startsWith(AI_DAILY_USAGE_COLLECTION))).toHaveLength(1);
  }finally{server.closeAllConnections();await new Promise(done=>server.close(done));}
});
