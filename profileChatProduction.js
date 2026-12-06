// Native extension of Suggestion. Deployment publishes this authenticated API;
// development must run it on loopback, not enable an undeployed Render route.
// Uses the same Suggestion ledger, never an owner UID allowlist or service key.
import {AsyncLocalStorage} from "node:async_hooks";
import {createProfileChatService} from "./profileChat.js";
import {createSharedProfileChatQuota,PROFILE_CHAT_PROVIDER_LIMITS} from "./aiRecommendationQuota.js";
import {profileChatWireRequest,profileChatTokenCountRequest} from "./profileChatProviderRequest.js";
import {createVerifiedAIPricing} from "./aiProviderPricing.js";
export const PROFILE_CHAT_PRODUCTION_PROTOCOL="edulience-profile-chat-production-1";
export function profileChatProductionConfig(env=process.env) {
  const projectId=env.FIREBASE_PROJECT_ID||"edulience-920ba",realmSafe=/^[a-z][a-z0-9-]{4,62}$/.test(projectId)&&!projectId.startsWith("demo-")&&!env.FIRESTORE_EMULATOR_HOST&&!env.FIREBASE_AUTH_EMULATOR_HOST;
  // Legacy release/trial/bridge variables cannot grant or withhold eligibility.
  return {realmSafe,projectId,model:"gpt-6-luna",policy:PROFILE_CHAT_PROVIDER_LIMITS};
}
function loadedHistory(req) {
  const value=req.headers["x-edulience-loaded-history"];if(value===undefined)return undefined;
  if(typeof value!=="string"||value.length>12000)throw Error("Invalid loaded history");
  const scope=JSON.parse(decodeURIComponent(value));
  if(!scope||Object.keys(scope).sort().join(",")!=="assessmentIds,manualIds"||![scope.manualIds,scope.assessmentIds].every(ids=>Array.isArray(ids)&&new Set(ids).size===ids.length&&ids.every(id=>typeof id==="string"&&id.length>0&&id.length<=128&&!/[\/\u0000-\u001f]/.test(id)&&![".",".."].includes(id)))||scope.manualIds.length+scope.assessmentIds.length>100)throw Error("Invalid loaded history");
  return scope;
}
export function mountProductionProfileChat(app,{config,quota,client,readProfile,selectContext,now=Date.now,pricing=createVerifiedAIPricing({now}),rateLimit=(_q,_r,next)=>next(),logger=console}) {
  const scope=new AsyncLocalStorage();
  const providerReady=()=>config.realmSafe&&client.baseURL==="https://api.openai.com/v1"&&client.maxRetries===0&&typeof client.responses?.inputTokens?.count==="function";
  const policy=async uid=>{
    if(!providerReady())return null;
    const budget=config.policy;if(!budget)return null;
    const quote=await pricing.get(config.model);
    if(!quote||quote.pricingVerifiedUntil<=now()||Math.ceil(4096*quote.inputMicrousdPerToken+800*quote.outputMicrousdPerToken)>budget.reservationMicrousd)return null;
    return {...budget,...quote};
  };
  const guardedClient={responses:{create(params,options){return{async withResponse(){
    let providerStage="provider-authorization";
    try{
    const identity=scope.getStore();
    if(!identity||!providerReady()||!identity.providerConsent||params.model!==config.model||options.maxRetries!==0||options.timeout!==15000||Buffer.byteLength(params.input)>28000)throw Error("Provider not authorized");
    providerStage="provider-readiness";
    const spending=await policy(identity.uid);if(!spending)throw Error("Verified pricing unavailable");
    const wire=profileChatWireRequest(params);
    providerStage="provider-budget";
    await quota.reserveProfileChatProviderSpend(identity,spending);
    providerStage="provider-preflight";
    const count=await client.responses.inputTokens.count(profileChatTokenCountRequest(wire),{timeout:15000,maxRetries:0});
    if(count?.object!=="response.input_tokens"||!Number.isSafeInteger(count.input_tokens)||count.input_tokens<1||count.input_tokens>4096||Math.ceil(count.input_tokens*spending.inputMicrousdPerToken+800*spending.outputMicrousdPerToken)>spending.reservationMicrousd||!providerReady()||spending.pricingVerifiedUntil<=now()||new Date(now()).toISOString().slice(0,10)!==identity.requestId.slice(5,15))throw Error("Provider spending boundary failed");
    providerStage="provider-inference";
    return await client.responses.create(wire,{timeout:15000,maxRetries:0}).withResponse();
    }catch(cause){throw Object.assign(new Error("Profile Chat provider attempt failed",{cause}),{profileChatFailureStage:providerStage});}
  }}}}};
  const service=createProfileChatService({client:guardedClient,model:config.model,enabled:true,conversationMode:"educational",readProfile,selectProfileContext:selectContext,messageQuota:createSharedProfileChatQuota({manager:quota,namespace:config.projectId}),now,logger});
  const metadata=()=>({protocol:PROFILE_CHAT_PRODUCTION_PROTOCOL,transportMode:"live",paidInference:"budget-controlled",recordsPolicy:"authenticated-profile-context",scope:"legacy-profile-only",acceptedEvidence:"not-enabled",conversationMode:"educational"});
  app.use("/api/profile-chat",rateLimit,async(req,res,next)=>{
    if(!["/","/access","/context"].includes(req.path)||!["GET","POST"].includes(req.method))return next();
    const auth=req.auth,token=/^Bearer (\S+)$/.exec(req.headers.authorization??"")?.[1];
    if(!auth?.verified||auth.anonymous||!token)return res.status(401).json({code:"chat_auth_required",error:"Sign in to use AI chat."});
    if(auth.projectId!==config.projectId)return res.status(403).json({code:"chat_account_environment_mismatch",error:"This account cannot use this chat service."});
    if(!config.realmSafe)return res.status(503).json({code:"chat_account_environment_mismatch",error:"Chat authentication and database configuration do not match."});
    res.setHeader("Cache-Control","no-store");
    const identity={uid:auth.uid,namespace:auth.projectId,token,requestId:req.headers["x-edulience-chat-request-id"],providerConsent:req.headers["x-edulience-profile-sharing"]==="allow"};
    const meta=metadata(auth.uid);
    try{
      if(Object.keys(req.query).length)return res.status(400).json({code:"chat_invalid_request"});
      if(req.method==="GET"&&req.path==="/access"){
        const sharedCredits=await quota.getAccess({uid:auth.uid});let reason=!providerReady()?"provider-unavailable":sharedCredits.remaining===0?"credits-exhausted":"active";
        const spending=reason==="active"?await policy(auth.uid):null;if(reason==="active"&&!spending)reason="provider-unavailable";
        if(reason==="active"&&!(await quota.getProfileChatProviderAccess(auth.uid,spending)).available)reason="provider-limit";
        return res.json({...meta,profileState:{status:"withheld"},available:reason==="active",reason,sharedCredits});
      }
      identity.loadedHistory=loadedHistory(req);
      if(req.method==="GET"&&req.path==="/context")return res.json({...await readProfile(auth.uid,identity,{}),...meta});
      if(req.method!=="POST"||req.path!=="/")return res.status(405).json({code:"chat_method_not_allowed"});
      if(!identity.providerConsent)return res.status(403).json({code:"chat_external_consent_required",error:"Allow relevant Profile details to be shared with AI before sending."});
      // Cached durable replies remain recoverable when new provider dispatch is
      // unavailable. The guarded client fails closed before any new dispatch.
      const result=await scope.run(identity,()=>service.answer(auth.uid,req.body,identity));
      return res.status(result.status).json({...result.body,...meta});
    }catch(error){
      if(req.method==="GET"&&req.path==="/context"){
        const code=["ERR_MODULE_NOT_FOUND","MODULE_NOT_FOUND"].includes(error?.code)?"chat_context_reader_unavailable"
          :["profile_record_permission_denied","profile_record_read_failed"].includes(error?.code)?error.code:"profile_context_unavailable";
        // Never log the upstream error object: it may contain a URL, record,
        // request headers or token. These are fixed, non-personal diagnostics.
        logger.warn?.({event:"profile_chat_context_failed",code});
        return res.status(503).json({code,error:"Your saved Learning Profile could not be read safely. No zero count was inferred."});
      }
      return res.status(503).json({code:"chat_context_or_credits_unavailable",error:"Your chat information could not be loaded safely. Please try again."});
    }
  });
}
