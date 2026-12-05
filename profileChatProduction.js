// Normal authenticated-account architecture. Public release stays OFF by default.
// Uses the same Suggestion ledger, never an owner UID allowlist or service key.
import {AsyncLocalStorage} from "node:async_hooks";
import {createProfileChatService} from "./profileChat.js";
import {createSharedProfileChatQuota} from "./aiRecommendationQuota.js";
import {profileChatWireRequest,profileChatTokenCountRequest} from "./profileChatProviderRequest.js";
import {readOwnerAcceptance} from "./profileChatAcceptance.js";
export const PROFILE_CHAT_PRODUCTION_PROTOCOL="edulience-profile-chat-production-1";
export function profileChatProductionConfig(env=process.env) {
  const projectId=env.FIREBASE_PROJECT_ID||"edulience-920ba",realmSafe=/^[a-z][a-z0-9-]{4,62}$/.test(projectId)&&!projectId.startsWith("demo-")&&!env.FIRESTORE_EMULATOR_HOST&&!env.FIREBASE_AUTH_EMULATOR_HOST;
  const config={released:env.PROFILE_CHAT_PUBLIC_RELEASE==="enabled"&&realmSafe,projectId,model:"gpt-6-luna",providerMode:env.PROFILE_CHAT_PROVIDER_MODE,policy:null,pricing:null,acceptance:realmSafe?readOwnerAcceptance(env,projectId):null};
  const values={reservationMicrousd:Number(env.PROFILE_CHAT_TURN_RESERVATION_MICROUSD),userDailyMicrousd:Number(env.PROFILE_CHAT_USER_DAILY_MICROUSD),globalDailyMicrousd:Number(env.PROFILE_CHAT_GLOBAL_DAILY_MICROUSD),userDailyAttempts:Number(env.PROFILE_CHAT_USER_DAILY_ATTEMPTS),inputMicrousdPerToken:Number(env.PROFILE_CHAT_INPUT_MICROUSD_PER_TOKEN),outputMicrousdPerToken:Number(env.PROFILE_CHAT_OUTPUT_MICROUSD_PER_TOKEN),pricingVerifiedUntil:Date.parse(env.PROFILE_CHAT_PRICING_VERIFIED_UNTIL??"")};
  if(!config.projectId.startsWith("demo-") && Object.entries(values).every(([key,value])=>Number.isFinite(value)&&value>0&&(key.includes("PerToken")||Number.isSafeInteger(value))) && values.userDailyMicrousd>=values.reservationMicrousd && values.globalDailyMicrousd>=values.reservationMicrousd && Math.ceil(4096*values.inputMicrousdPerToken+800*values.outputMicrousdPerToken)<=values.reservationMicrousd) config.policy=values;
  if([values.inputMicrousdPerToken,values.outputMicrousdPerToken,values.pricingVerifiedUntil].every(v=>Number.isFinite(v)&&v>0)&&Number.isSafeInteger(values.pricingVerifiedUntil)&&Math.ceil(4096*values.inputMicrousdPerToken+800*values.outputMicrousdPerToken)<=5000)config.pricing={inputMicrousdPerToken:values.inputMicrousdPerToken,outputMicrousdPerToken:values.outputMicrousdPerToken,pricingVerifiedUntil:values.pricingVerifiedUntil,reservationMicrousd:5000};
  return config;
}
function loadedHistory(req) {
  const value=req.headers["x-edulience-loaded-history"];if(value===undefined)return undefined;
  if(typeof value!=="string"||value.length>12000)throw Error("Invalid loaded history");
  const scope=JSON.parse(decodeURIComponent(value));
  if(!scope||Object.keys(scope).sort().join(",")!=="assessmentIds,manualIds"||![scope.manualIds,scope.assessmentIds].every(ids=>Array.isArray(ids)&&new Set(ids).size===ids.length&&ids.every(id=>typeof id==="string"&&id.length>0&&id.length<=128&&!/[\/\u0000-\u001f]/.test(id)&&![".",".."].includes(id)))||scope.manualIds.length+scope.assessmentIds.length>100)throw Error("Invalid loaded history");
  return scope;
}
export function mountProductionProfileChat(app,{config,quota,client,readProfile,selectContext,now=Date.now,rateLimit=(_q,_r,next)=>next()}) {
  const scope=new AsyncLocalStorage();
  const isAcceptance=uid=>Boolean(config.acceptance&&uid===config.acceptance.ownerUid);
  const eligible=uid=>config.released||isAcceptance(uid);
  const policy=uid=>isAcceptance(uid)?config.pricing:config.policy;
  const providerReady=uid=>config.providerMode==="approved-render" && policy(uid)?.pricingVerifiedUntil>now() && client.baseURL==="https://api.openai.com/v1" && client.maxRetries===0 && typeof client.responses?.inputTokens?.count==="function";
  const guardedClient={responses:{create(params,options){return{async withResponse(){
    const identity=scope.getStore();
    if(!identity||!eligible(identity.uid)||!providerReady(identity.uid)||!identity.providerConsent||params.model!==config.model||options.maxRetries!==0||options.timeout!==15000||Buffer.byteLength(params.input)>28000)throw Error("Provider not authorized");
    const spending=policy(identity.uid);
    const wire=profileChatWireRequest(params);
    let ownerReserved=false,dispatched=false,terminal=false;
    try{
    if(isAcceptance(identity.uid)){await quota.reserveProfileChatOwnerAcceptance(identity,config.acceptance);ownerReserved=true;}
    else await quota.reserveProfileChatProviderSpend(identity,spending);
    const count=await client.responses.inputTokens.count(profileChatTokenCountRequest(wire),{timeout:15000,maxRetries:0});
    if(count?.object!=="response.input_tokens"||!Number.isSafeInteger(count.input_tokens)||count.input_tokens<1||count.input_tokens>4096||Math.ceil(count.input_tokens*spending.inputMicrousdPerToken+800*spending.outputMicrousdPerToken)>spending.reservationMicrousd||!providerReady(identity.uid)||new Date(now()).toISOString().slice(0,10)!==identity.requestId.slice(5,15))throw Error("Provider spending boundary failed");
    dispatched=true;const result=await client.responses.create(wire,{timeout:15000,maxRetries:0}).withResponse();terminal=true;return result;
    }catch(error){terminal=!dispatched||Number.isInteger(error.status)&&error.status>=400&&error.status<500&&error.status!==408;throw error;}
    finally{if(ownerReserved&&terminal)await quota.finishProfileChatOwnerAcceptance(identity,config.acceptance);}
  }}}}};
  const service=createProfileChatService({client:guardedClient,model:config.model,enabled:true,conversationMode:"educational",readProfile,selectProfileContext:selectContext,messageQuota:createSharedProfileChatQuota({manager:quota,namespace:config.projectId}),now});
  const metadata=uid=>({protocol:PROFILE_CHAT_PRODUCTION_PROTOCOL,publicRelease:config.released,ownerAcceptance:isAcceptance(uid),transportMode:"live",paidInference:"release-gated",recordsPolicy:"authenticated-profile-context",scope:"legacy-profile-only",acceptedEvidence:"not-enabled",conversationMode:"educational"});
  app.use("/api/profile-chat",rateLimit,async(req,res,next)=>{
    if(!["/","/access","/context"].includes(req.path)||!["GET","POST"].includes(req.method))return next();
    const auth=req.auth,token=/^Bearer (\S+)$/.exec(req.headers.authorization??"")?.[1];
    if(!auth?.verified||auth.anonymous||!token)return res.status(401).json({code:"chat_auth_required",error:"Sign in to use AI chat."});
    if(auth.projectId!==config.projectId)return res.status(403).json({code:"chat_account_environment_mismatch",error:"This account cannot use this chat service."});
    res.setHeader("Cache-Control","no-store");
    const identity={uid:auth.uid,namespace:auth.projectId,token,requestId:req.headers["x-edulience-chat-request-id"],providerConsent:req.headers["x-edulience-profile-sharing"]==="allow"};
    const meta=metadata(auth.uid);
    try{
      if(Object.keys(req.query).length)return res.status(400).json({code:"chat_invalid_request"});
      if(req.method==="GET"&&req.path==="/access"){
        const sharedCredits=await quota.getAccess({uid:auth.uid});let reason=!eligible(auth.uid)?"release-disabled":!providerReady(auth.uid)?"provider-unavailable":sharedCredits.remaining===0?"credits-exhausted":"active";
        if(reason==="active"&&!(isAcceptance(auth.uid)?await quota.getProfileChatOwnerAcceptanceAccess(auth.uid,config.acceptance):await quota.getProfileChatProviderAccess(auth.uid,config.policy)).available)reason="provider-limit";
        return res.json({...meta,profileState:{status:"withheld"},available:reason==="active",reason,sharedCredits});
      }
      if(!eligible(auth.uid))return res.status(503).json({code:"chat_release_disabled",error:"AI chat is not available yet."});
      identity.loadedHistory=loadedHistory(req);
      if(req.method==="GET"&&req.path==="/context")return res.json({...await readProfile(auth.uid,identity,{}),...meta});
      if(req.method!=="POST"||req.path!=="/")return res.status(405).json({code:"chat_method_not_allowed"});
      if(!identity.providerConsent)return res.status(403).json({code:"chat_external_consent_required",error:"Allow relevant Profile details to be shared with AI before sending."});
      // Cached durable replies remain recoverable when new provider dispatch is
      // unavailable. The guarded client fails closed before any new dispatch.
      const result=await scope.run(identity,()=>service.answer(auth.uid,req.body,identity));
      return res.status(result.status).json({...result.body,...meta});
    }catch{return res.status(503).json({code:"chat_context_or_credits_unavailable",error:"Your chat information could not be loaded safely. Please try again."});}
  });
}
