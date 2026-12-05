import { it, expect, vi, afterEach } from "vitest";
import { once } from "node:events";
import express from "express";
import { createReadOnlyRecommendationCredits } from "../scripts/profile-chat-shared-authority.mjs";
import { attachLocalProfileChat } from "../scripts/local-profile-chat.mjs";
import { createWithheldProfileChatReader } from "../profileChat.js";
const balance={limit:3,used:1,reserved:0,remaining:2,plan:"free",deep:{limit:0,used:0,reserved:0,remaining:0,available:false},dayKey:"2026-12-04",timezone:"UTC"};
const identity={namespace:"normal-project",uid:"synthetic-owner",token:"synthetic-token"};
afterEach(()=>vi.unstubAllEnvs());
it("reads exactly the existing Recommendation balance with the verified owner's token and never issues a mutation",async()=>{
  const fetchImpl=vi.fn(async()=>({ok:true,json:async()=>balance}));const credits=createReadOnlyRecommendationCredits({projectId:identity.namespace,fetchImpl});
  expect(await credits.status(identity)).toEqual(balance);expect(fetchImpl.mock.calls[0]).toMatchObject(["https://z-project-ba3t.onrender.com/api/recommend/access",{method:"GET",headers:{Authorization:"Bearer synthetic-token"},redirect:"error"}]);
  const provider=vi.fn();expect((await credits.run(identity,provider)).status).toBe(503);expect(provider).not.toHaveBeenCalled();expect(fetchImpl).toHaveBeenCalledOnce();
  await expect(credits.status({...identity,namespace:"demo-other"})).rejects.toThrow("account mismatch");expect(fetchImpl).toHaveBeenCalledOnce();
});
it.each([{...balance,remaining:99},{...balance,plan:"guest"},{...balance,deep:null}])("rejects malformed or guest balances instead of inventing authenticated credits",async value=>{
  const credits=createReadOnlyRecommendationCredits({projectId:identity.namespace,fetchImpl:async()=>({ok:true,json:async()=>value})});await expect(credits.status(identity)).rejects.toThrow("Unconfirmed");
});
it("retains upstream authentication failure and forbids redirect/loopback quota substitution",async()=>{
  const credits=createReadOnlyRecommendationCredits({projectId:identity.namespace,fetchImpl:async()=>({ok:false,status:401})});await expect(credits.status(identity)).rejects.toMatchObject({status:401});
  expect(()=>createReadOnlyRecommendationCredits({projectId:identity.namespace,apiBase:"http://127.0.0.1:18084"})).toThrow();
});
it("loads the normal balance and local owner records but blocks genuine inference without same-ledger commit authority",async()=>{
  for(const [key,value] of Object.entries({GCLOUD_PROJECT:"demo-edulience-phase2a",FIREBASE_PROJECT_ID:"demo-edulience-phase2a",FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099",FIRESTORE_EMULATOR_HOST:"127.0.0.1:18787"}))vi.stubEnv(key,value);
  const token=`x.${Buffer.from(JSON.stringify({aud:identity.namespace})).toString("base64url")}.x`;
  const verify=async value=>{if(value!==token)throw Error("Bad token");return{uid:identity.uid,aud:identity.namespace,iss:`https://securetoken.google.com/${identity.namespace}`,firebase:{sign_in_provider:"password"}};};
  const provider=vi.fn(()=>{throw Error("No model call permitted");});const client={responses:{create:provider}},read=vi.fn(async()=>({facts:[],limitations:[],state:{suggestions:[]}}));
  const credits=createReadOnlyRecommendationCredits({projectId:identity.namespace,fetchImpl:async()=>({ok:true,json:async()=>balance})});
  const trial={protocol:"authenticated-owner-records-1",ownerUid:identity.uid,projectId:identity.namespace,client,runWithConsent:async(_identity,fn)=>fn(),selectProfileContext:value=>value};
  const app=express(),service=attachLocalProfileChat(app,{enabled:true,client,transportMode:"live",conversationMode:"educational",normalAccountAuth:{projectId:identity.namespace,verify},onlyOwnerUid:identity.uid,ownerRecordTrial:trial,profileReader:createWithheldProfileChatReader(),recordsPolicy:"none",messageQuota:{},sharedCreditsEnabled:true,normalAccountCredits:credits,readOwnRecords:read,accessStatus:async()=>({available:true,expiresAt:null,wallClockExpiration:"owner-removed",turnsRemaining:6,profileState:{status:"withheld"}}),logger:{info(){},warn(){}}});
  const server=app.listen(0,"127.0.0.1");await once(server,"listening");const base=`http://127.0.0.1:${server.address().port}/api/profile-chat`,headers={Authorization:`Bearer ${token}`,"Content-Type":"application/json"};
  try{
    const access=await fetch(base+"/access",{headers});expect(access.status).toBe(200);expect(await access.json()).toMatchObject({available:false,sharedCredits:balance,localSession:{reason:"credits-read-only"}});
    const context=await fetch(base+"/context",{headers:{...headers,"X-Edulience-Profile-Context":"own-records"}});expect(context.status).toBe(200);expect(read.mock.calls[0][1].providerConsent).toBeUndefined();
    const response=await fetch(base,{method:"POST",headers:{...headers,"X-Edulience-Profile-Context":"owner-provider-records-1","X-Edulience-Chat-Request-Id":"chat-2026-12-04-abcdefghijklmnop"},body:JSON.stringify({question:"Explain opportunity cost",messages:[]})});
    expect(response.status).toBe(503);expect((await response.json()).code).toBe("shared_ai_credit_commit_unavailable");expect(provider).not.toHaveBeenCalled();
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await service.close();}
});
