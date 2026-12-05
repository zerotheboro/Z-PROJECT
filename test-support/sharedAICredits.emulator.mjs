// Explicit local Firestore integration check. Never uses Auth on 9099, which
// may belong to another project, and never reads or writes production balances.
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { createCompletionEmulatorFirestore } from "../dist-backend/backend/trainingCompletion.js";
import { createFirebaseAIRecommendationQuotaManager, createSharedProfileChatQuota, AI_DAILY_USAGE_COLLECTION } from "../aiRecommendationQuota.js";
import { createRecommendationApp } from "../server.js";
import { createRemoteRecommendationCredits } from "../scripts/profile-chat-shared-authority.mjs";
import { once } from "node:events";
if (process.env.NODE_ENV !== "test" || !process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) throw Error("Sanitized offline runner required");
Object.assign(process.env,{FIRESTORE_EMULATOR_HOST:"127.0.0.1:18787",FIREBASE_PROJECT_ID:"demo-edulience-phase2a",GCLOUD_PROJECT:"demo-edulience-phase2a"});
const transport=createCompletionEmulatorFirestore(), db=transport.getFirestore(), uid=`synthetic-credit-qa-${randomUUID()}`;
let clock=Date.now(),calls=0;
const manager=()=>createFirebaseAIRecommendationQuotaManager({getFirestore:()=>db,now:()=>clock});
const entry=(who=uid)=>({uid:who,requestId:`chat-${new Date(clock).toISOString().slice(0,10)}-${randomUUID()}`,request:{question:"Synthetic offline request",messages:[]}});
const answer=async()=>{calls++;return{status:200,body:{text:"Synthetic mocked answer.",facts:[],factIds:[]}};};
const recommendation=who=>({...entry(who),requestId:entry(who).requestId.replace(/^chat-/,"recommend-"),mode:"standard"});
const suggest=async()=>{calls++;return{status:200,body:{recommended_methods:[{name:"Active Recall"}]}};};
const refs=new Map();
function remember(who=uid){const day=new Date(clock).toISOString().slice(0,10),id=`${day}_${createHash("sha256").update(who).digest("hex")}`;refs.set(id,db.collection(AI_DAILY_USAGE_COLLECTION).doc(id));}
try {
  remember();const q=manager(),request=entry();
  assert.equal((await q.runChat(request,answer)).body.sharedCredits.used,1);
  assert.equal((await manager().runChat(request,answer)).body.replayed,true);assert.equal(calls,1);
  const rec=recommendation(uid);assert.equal((await manager().runRecommendation(rec,suggest)).status,200);
  const beforeReplay=calls;assert.equal((await manager().runRecommendation(rec,suggest)).body.replayed,true);assert.equal(calls,beforeReplay);
  assert.equal((await q.getAccess({uid})).used,2);
  const racing=await Promise.all([manager().runChat(entry(),answer),manager().runRecommendation(recommendation(uid),suggest)]);
  assert.equal(racing.filter(r=>r.status===200).length,1);assert.equal((await q.getAccess({uid})).used,3);
  const preview=createSharedProfileChatQuota({manager:q,namespace:"demo-edulience-phase2a",preview:true});
  assert.equal((await preview.run({...entry(),namespace:"demo-edulience-phase2a"},async()=>({status:200,body:{text:"Preview only"}}))).body.previewCreditCost,0);
  assert.equal((await q.getAccess({uid})).used,3);
  const failures=uid+"-failures";remember(failures);
  for(const result of [{status:503,body:{error:"mock failure"}},{status:200,body:{text:" "}}]) assert.notEqual((await q.runChat(entry(failures),async()=>result)).status,200);
  assert.deepEqual((({used,reserved})=>({used,reserved}))(await q.getAccess({uid:failures})),{used:0,reserved:0});
  // Force the post-save finalization boundary to fail, then reconstruct only the
  // manager and recover the durable reply. No model call occurs on recovery.
  const recover=uid+"-recover";remember(recover);const broken=manager(),request2=entry(recover),before=calls;
  broken.finalize=async()=>{throw Error("Synthetic lost finalization");};
  assert.equal((await broken.runChat(request2,answer)).status,503);
  assert.equal((await manager().runChat(request2,answer)).body.sharedCredits.used,1);assert.equal(calls,before+1);
  clock+=86400000;remember();
  assert.equal((await manager().runChat(request,answer)).body.sharedCredits.used,0);assert.equal((await q.getAccess({uid})).remaining,3);
  const bridgeUid=uid+"-bridge";remember(bridgeUid);const bridge={mode:"owner-only",projectId:"normal-project",ownerUid:bridgeUid,secret:"q".repeat(64)};
  // Only identity verification is mocked. Transactions below use the real demo
  // Firestore Emulator; production Auth and other projects are never contacted.
  const app=createRecommendationApp({aiRecommendationQuotaManager:manager(),profileChatQuotaBridgeConfig:bridge,openAIClient:{responses:{create(){throw Error("No provider call permitted");}}},verifyFirebaseToken:async token=>{if(token!=="synthetic-bridge")throw Error("Invalid synthetic identity");return{uid:bridgeUid,aud:bridge.projectId,firebase:{sign_in_provider:"password"}};},now:()=>clock,logger:{info(){},warn(){},error(){}}});
  const server=app.listen(0,"127.0.0.1");await once(server,"listening");
  try{
    const base=`http://127.0.0.1:${server.address().port}`,remote=createRemoteRecommendationCredits({...bridge,fetchImpl:(url,init)=>fetch(base+new URL(url).pathname,init),now:()=>clock});
    const record={...entry(bridgeUid),namespace:bridge.projectId,token:"synthetic-bridge"};let generations=0;
    const generate=async()=>{generations++;return{status:200,body:{text:"Synthetic bridge reply.",scope:"legacy-profile-only",supported:false,answerKind:"general-explanation",facts:[],factIds:[]}};};
    assert.equal((await remote.run(record,generate)).body.sharedCredits.used,1);assert.equal((await remote.run(record,generate)).body.replayed,true);assert.equal(generations,1);
    assert.equal((await manager().runRecommendation(recommendation(bridgeUid),suggest)).status,200);
    const race=await Promise.all([remote.run({...entry(bridgeUid),namespace:bridge.projectId,token:"synthetic-bridge"},generate),manager().runRecommendation(recommendation(bridgeUid),suggest)]);
    assert.equal(race.filter(r=>r.status===200).length,1);assert.equal((await q.getAccess({uid:bridgeUid})).used,3);
  }finally{server.closeAllConnections();await new Promise(done=>server.close(done));}
  console.log(JSON.stringify({status:"PASS",authority:"demo-edulience-phase2a@127.0.0.1:18787",checks:["shared-chat-recommendation-balance","no-duplicate-call-or-charge","cross-feature-concurrency","free-preview","failed-and-empty-no-charge","durable-ready-recovery","UTC-reset-old-replay","signed-bridge-real-firestore-concurrency-and-replay"],authentication:"synthetic verifier only; real Auth not claimed",realModelCalls:0,productionBalancesTouched:0}));
} finally {
  // Only exact document references created for random synthetic IDs above.
  // Never clear a collection, Auth accounts, other projects or existing quotas.
  for(const ref of refs.values())await ref.delete();
  await transport.close();
}
