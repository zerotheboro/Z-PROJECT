// Read the existing Recommendation authority. This adapter cannot mutate a
// production balance or authorize inference without transactional authority.
import { DEFAULT_RECOMMENDATION_API_BASE, resolveRecommendationApiBase, validateAIRecommendationAccess } from "../dist-backend/aiRecommendationAccess.js";
import { createHash } from "node:crypto";
import { PROFILE_CHAT_QUOTA_PROTOCOL, PROFILE_CHAT_QUOTA_PATH, quotaBridgeSignature, readProfileChatQuotaBridgeConfig, normalizeQuotaBridgeResult } from "../profileChatQuotaBridge.js";
export function createReadOnlyRecommendationCredits({ projectId, apiBase = DEFAULT_RECOMMENDATION_API_BASE, fetchImpl = fetch } = {}) {
  const base = resolveRecommendationApiBase(apiBase, { PROD: true, DEV: false });
  if (!projectId || projectId.startsWith("demo-")) throw Error("Normal Recommendation project required");
  return {
    accounting: "shared-ai-credit", writable: false, projectId,
    async status(identity) {
      if (identity?.namespace !== projectId || !identity.uid || typeof identity.token !== "string") throw Error("Shared credit account mismatch");
      const response = await fetchImpl(`${base}/api/recommend/access`, { method: "GET", headers: { Authorization: `Bearer ${identity.token}` }, credentials: "omit", redirect: "error", signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw Object.assign(Error("Recommendation credit authority unavailable"), { status: response.status });
      const credits = validateAIRecommendationAccess(await response.json());
      if (!credits || credits.plan === "guest") throw Error("Unconfirmed authenticated Recommendation credits");
      return credits;
    },
    async run() { return { status: 503, body: { code: "shared_ai_credit_commit_unavailable", error: "Chat cannot safely charge shared AI credits yet. No AI request was sent." } }; }
  };
}

export function createRemoteRecommendationCredits({projectId,ownerUid,secret,apiBase=DEFAULT_RECOMMENDATION_API_BASE,fetchImpl=fetch,now=Date.now}={}) {
  const config=readProfileChatQuotaBridgeConfig({PROFILE_CHAT_QUOTA_BRIDGE_MODE:"owner-only",PROFILE_CHAT_QUOTA_PROJECT_ID:projectId,PROFILE_CHAT_QUOTA_OWNER_UID:ownerUid,PROFILE_CHAT_QUOTA_BRIDGE_SECRET:secret});
  const readOnly=createReadOnlyRecommendationCredits({projectId,apiBase,fetchImpl});
  const base=resolveRecommendationApiBase(apiBase,{PROD:true,DEV:false});
  const assertOwner=identity=>{if(identity?.namespace!==projectId || identity.uid!==ownerUid || typeof identity.token!=="string") throw Error("Owner quota bridge binding mismatch");};
  async function send(identity,tail,body=null) {
    assertOwner(identity);const path=PROFILE_CHAT_QUOTA_PATH+tail,method=body===null?"GET":"POST",timestamp=String(now());
    const response=await fetchImpl(base+path,{method,headers:{Authorization:`Bearer ${identity.token}`,"X-Edulience-Quota-Time":timestamp,"X-Edulience-Quota-Signature":quotaBridgeSignature({secret:config.secret,token:identity.token,timestamp,method,path,body}),...(body===null?{}:{"Content-Type":"application/json"})},...(body===null?{}:{body:JSON.stringify(body)}),credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
    let data;try{data=await response.json();}catch{throw Error("Unconfirmed quota bridge response");}return {status:response.status,body:data};
  }
  const unavailable=()=>({status:503,body:{code:"shared_ai_credits_unavailable",error:"Shared AI credit transactions could not be confirmed. No saved answer will be generated again."}});
  const adapter={...readOnly,writable:true,protocol:PROFILE_CHAT_QUOTA_PROTOCOL,ownerUid,
    async ready(identity){try{const r=await send(identity,"/capabilities");return r.status===200 && r.body.protocol===PROFILE_CHAT_QUOTA_PROTOCOL && r.body.projectId===projectId && r.body.ownerBound===true && r.body.transactional===true && r.body.ledger==="aiRecommendationDailyUsage";}catch{return false;}},
    async run(entry,operation){
      try{
        assertOwner(entry);if(!await adapter.ready(entry))return unavailable();
        const requestHash=createHash("sha256").update(JSON.stringify({body:entry.request,loadedHistory:entry.loadedHistory??null})).digest("hex");
        const common={requestId:entry.requestId,requestHash};
        const started=await send(entry,"/transaction",{action:"begin",...common});
        if(started.status!==200 || started.body.phase!=="execute")return started;
        const lease=started.body.lease,expectedId=`chat-${createHash("sha256").update(entry.requestId).digest("hex")}`;
        if(!lease || lease.id!==expectedId || lease.dayKey!==entry.requestId.slice(5,15) || typeof lease.token!=="string" || !/^[a-f0-9-]{36}$/.test(lease.token))return unavailable();
        let result;try{result=await operation();}catch{result={status:503,body:{code:"chat_unavailable"}};}
        result=normalizeQuotaBridgeResult(result);
        const completed=await send(entry,"/transaction",{action:"complete",...common,lease,result});
        if(completed.status===200 && !validateAIRecommendationAccess(completed.body.sharedCredits))return unavailable();
        return completed;
      }catch{return unavailable();}
    }
  };return adapter;
}

export function createConfiguredRecommendationCredits({projectId,ownerUid,settings={},fetchImpl=fetch}={}) {
  const config=readProfileChatQuotaBridgeConfig(settings);
  if(!config)return createReadOnlyRecommendationCredits({projectId,fetchImpl});
  if(config.projectId!==projectId || config.ownerUid!==ownerUid)throw Error("Configured quota service must match the existing approved owner and Firebase project");
  return createRemoteRecommendationCredits({...config,fetchImpl});
}
