// Explicit synthetic integration test: real local Firestore transactions, no
// provider requests, production balances or real Firebase Auth credentials.
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {once} from "node:events";
import {createConnection} from "node:net";
import {createCompletionEmulatorFirestore} from "../dist-backend/backend/trainingCompletion.js";
import {createFirebaseAIRecommendationQuotaManager,AI_DAILY_USAGE_COLLECTION} from "../aiRecommendationQuota.js";
import {createRecommendationApp} from "../server.js";
if(process.env.NODE_ENV!=="test"||!process.env.NODE_OPTIONS?.includes("no-dotenv.cjs"))throw Error("Sanitized offline runner required");
Object.assign(process.env,{FIRESTORE_EMULATOR_HOST:"127.0.0.1:18787",FIREBASE_PROJECT_ID:"demo-edulience-phase2a",GCLOUD_PROJECT:"demo-edulience-phase2a"});
await new Promise((resolve,reject)=>{const socket=createConnection({host:"127.0.0.1",port:18787});socket.setTimeout(1500,()=>socket.destroy(Error("Firestore Emulator port 18787 is not healthy")));socket.once("connect",()=>{socket.destroy();resolve();});socket.once("error",reject);});
const transport=createCompletionEmulatorFirestore(),db=transport.getFirestore();
const day=new Date(Date.UTC(2040+Math.floor(Math.random()*30),0,1+Math.floor(Math.random()*300))).toISOString().slice(0,10),clock=Date.parse(day+"T12:00:00Z"),project="normal-project";
const uids=["free","premium","other"].map(label=>`synthetic-production-chat-${label}-${randomUUID()}`),refs=[],servers=[];
const global=db.collection(AI_DAILY_USAGE_COLLECTION).doc(`${day}_profile-chat-provider`);
const q=createFirebaseAIRecommendationQuotaManager({getFirestore:()=>db,now:()=>clock});
let generations=0,preflights=0;
async function app(globalCap=5000){
  const config={released:true,projectId:project,model:"gpt-6-luna",providerMode:"approved-render",policy:{reservationMicrousd:5000,userDailyMicrousd:10000,globalDailyMicrousd:globalCap,userDailyAttempts:2,inputMicrousdPerToken:.25,outputMicrousdPerToken:.5,pricingVerifiedUntil:clock+86400000}};
  const client={baseURL:"https://api.openai.com/v1",maxRetries:0,responses:{inputTokens:{count:async()=>{preflights++;return{object:"response.input_tokens",input_tokens:200};}},create:()=>({withResponse:async()=>{generations++;return{data:{model:"gpt-6-luna",output_text:JSON.stringify({answer:"Opportunity cost is the next best alternative forgone.",factIds:[],supported:false,answerKind:"general-explanation"})},response:{status:200}};}})}};
  const application=createRecommendationApp({aiRecommendationQuotaManager:q,profileChatProductionConfig:config,profileChatPricing:{get:async()=>config.policy},profileChatProductionReader:async uid=>({facts:[],limitations:[],state:{status:"empty",acceptedEvidence:"not-enabled"}}),profileChatProductionContext:v=>v,openAIClient:client,now:()=>clock,verifyFirebaseToken:async token=>{if(!uids.includes(token))throw Error("Invalid synthetic identity");return{uid:token,aud:project,firebase:{sign_in_provider:"password"}};},logger:{info(){},warn(){},error(){}}});
  const server=application.listen(0,"127.0.0.1");servers.push(server);await once(server,"listening");const base=`http://127.0.0.1:${server.address().port}`;
  return async(uid,id=`chat-${day}-${randomUUID()}`)=>{const response=await fetch(base+"/api/profile-chat",{method:"POST",headers:{Authorization:`Bearer ${uid}`,"Content-Type":"application/json","X-Edulience-Chat-Request-Id":id,"X-Edulience-Profile-Sharing":"allow"},body:JSON.stringify({question:"Explain opportunity cost",messages:[]})});return{status:response.status,body:await response.json(),id};};
}
try{
  // Abort rather than touching any existing test's global budget document.
  assert.equal((await global.get()).exists,false,"Choose a fresh synthetic UTC day");refs.push(global);
  for(const uid of uids){const usage=db.collection(AI_DAILY_USAGE_COLLECTION).doc(`${day}_${createHash("sha256").update(uid).digest("hex")}`);assert.equal((await usage.get()).exists,false);refs.push(usage);}
  const entitlement=db.collection("users").doc(uids[1]).collection("entitlements").doc("current");assert.equal((await entitlement.get()).exists,false);refs.push(entitlement);await entitlement.set({plan:"premium",status:"active"});
  assert.equal((await q.getAccess({uid:uids[0]})).limit,3);assert.equal((await q.getAccess({uid:uids[1]})).limit,10);
  const send=await app(),race=await Promise.all([send(uids[0]),send(uids[1])]);assert.equal(race.filter(r=>r.status===200).length,1);assert.equal(generations,1);assert.equal(preflights,1);
  const winnerIndex=race.findIndex(r=>r.status===200),winner=uids[winnerIndex],loser=uids[1-winnerIndex];
  assert.equal((await q.getAccess({uid:winner})).used,1);assert.equal((await q.getAccess({uid:loser})).used,0);
  const restarted=await app(10000);assert.equal((await restarted(winner,race[winnerIndex].id)).body.replayed,true);assert.equal(generations,1);
  assert.equal((await restarted(loser)).status,200);assert.equal(generations,2);assert.equal((await restarted(uids[2])).status,503);assert.equal(generations,2);
  const suggest={uid:winner,requestId:`recommend-${day}-${randomUUID()}`,mode:"standard",request:{synthetic:true}};
  assert.equal((await q.runRecommendation(suggest,async()=>({status:200,body:{recommended_methods:[{name:"Active Recall"}]}}))).status,200);assert.equal((await q.getAccess({uid:winner})).used,2);
  assert.equal((await global.get()).data().reservedMicrousd,10000);
  console.log(JSON.stringify({status:"PASS",authority:"demo-edulience-phase2a@127.0.0.1:18787",checks:["Free/Premium existing allowances","real atomic global spending cap across accounts","failed attempt zero product charge","restart durable replay without inference","Chat/Suggestion shared successful-response count"],authentication:"synthetic verifier only; real Auth not claimed",provider:"mock only",productionBalancesTouched:0}));
}finally{
  for(const server of servers){server.closeAllConnections();await new Promise(done=>server.close(done));}
  // Only fresh, exact synthetic document references above, never a collection.
  for(const ref of refs)await ref.delete();await transport.close();
}
