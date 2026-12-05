// Disabled-by-default server-to-server access to the EXISTING AI credit ledger.
// A Firebase browser token alone must never authorize completion assertions.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
export const PROFILE_CHAT_QUOTA_PROTOCOL = "edulience-owner-chat-quota-1";
export const PROFILE_CHAT_QUOTA_PATH = "/api/internal/profile-chat/credits";
const digest = value => createHash("sha256").update(value).digest("hex");
export function quotaBridgeSignature({secret,token,timestamp,method,path,body=null}) {
  return createHmac("sha256",secret).update([timestamp,method,path,digest(JSON.stringify(body)),digest(token)].join("\n")).digest("hex");
}
export function readProfileChatQuotaBridgeConfig(env=process.env) {
  if (!env.PROFILE_CHAT_QUOTA_BRIDGE_MODE || env.PROFILE_CHAT_QUOTA_BRIDGE_MODE === "disabled") return null;
  const config={mode:env.PROFILE_CHAT_QUOTA_BRIDGE_MODE,projectId:env.PROFILE_CHAT_QUOTA_PROJECT_ID,ownerUid:env.PROFILE_CHAT_QUOTA_OWNER_UID,secret:env.PROFILE_CHAT_QUOTA_BRIDGE_SECRET};
  if(config.mode!=="owner-only" || !/^[a-z][a-z0-9-]{4,62}$/.test(config.projectId??"") || !/^[A-Za-z0-9:_-]{1,128}$/.test(config.ownerUid??"") || !/^[A-Za-z0-9_-]{43,128}$/.test(config.secret??"")) throw Error("Incomplete owner-only Chat quota bridge configuration");
  if (env.NODE_ENV === "production" && (config.projectId.startsWith("demo-") || config.projectId !== env.FIREBASE_PROJECT_ID)) throw Error("Chat quota bridge must match the existing backend Firebase project");
  return Object.freeze(config);
}
function validFact(f) {
  const p=f?.provenance;
  if(p && (!["test-me","individual-training","qualified-six-pillar","edulience-suggestion","personal-rating","historical-observations"].includes(p.kind) || Object.keys(p).some(k=>!["kind","recordKind","recordId","sessionId","methodId","methodName","subject","topic","phase","snapshot"].includes(k)) || [p.recordId,p.sessionId,p.methodId,p.methodName,p.subject,p.topic].some(v=>v!=null&&(typeof v!=="string"||v.length>300)) || p.recordKind!==undefined&&!["test-me","individual-training"].includes(p.recordKind) || p.phase!==undefined&&!["Lab","Verification","Baseline","Personal rating"].includes(p.phase) || p.snapshot!==undefined&&typeof p.snapshot!=="boolean"))return false;
  return f && typeof f.id==="string" && f.id.length<=300 && typeof f.label==="string" && f.label.length<=300 && typeof f.source==="string" && f.source.length<=300 && typeof f.definition==="string" && f.definition.length<=600 && ["ratio","count","rating"].includes(f.unit) && (f.value===null || typeof f.value==="number" && Number.isFinite(f.value) && f.value>=0 && (f.unit==="count"?Number.isSafeInteger(f.value):f.unit==="rating"?Number.isInteger(f.value)&&f.value>=1&&f.value<=5:f.value<=1)) && (f.date===null || typeof f.date==="string" && Number.isFinite(Date.parse(f.date))) && [f.correct,f.total].every(v=>v==null||Number.isSafeInteger(v)&&v>=0);
}
function validResult(result) {
  if(!result || !Number.isInteger(result.status) || !result.body || typeof result.body!=="object" || Array.isArray(result.body)) return false;
  if(result.status>=400 && result.status<600) return true;
  const b=result.body;
  if(Object.keys(b).some(key=>!["text","scope","supported","answerKind","facts","factIds","profileState"].includes(key)))return false;
  return result.status===200 && typeof b.text==="string" && b.text.trim() && b.text.length<=3000 && b.scope==="legacy-profile-only" && typeof b.supported==="boolean" && ["general-explanation","curriculum-guidance","profile-evidence","missing-profile-evidence"].includes(b.answerKind) && Array.isArray(b.facts) && b.facts.length<=12 && b.facts.every(validFact) && Array.isArray(b.factIds) && b.factIds.length<=12 && (b.answerKind==="profile-evidence"?b.factIds.length>0:b.factIds.length===0) && b.factIds.every(id=>b.facts.some(f=>f.id===id));
}
export function normalizeQuotaBridgeResult(result) {
  if(validResult(result) && Buffer.byteLength(JSON.stringify(result.body))<=32000)return result;
  return {status:503,body:{code:"chat_unavailable",error:"No usable reply was confirmed."}};
}
export function mountProfileChatQuotaBridge(app,{quota,config,rateLimit=(_q,_r,next)=>next(),now=Date.now,logger=console}) {
  if(!config) return;
  if(typeof quota.startResponse!=="function" || typeof quota.finishResponse!=="function") throw Error("Durable quota receipt lifecycle unavailable");
  const authorize=(req,res,next)=>{
    const auth=req.auth,token=/^Bearer (\S+)$/.exec(req.headers.authorization??"")?.[1];
    if(!auth?.verified || auth.anonymous || !token) return res.status(401).json({code:"quota_bridge_auth_required"});
    if(auth.uid!==config.ownerUid || auth.projectId!==config.projectId) return res.status(403).json({code:"quota_bridge_owner_mismatch"});
    const timestamp=req.headers["x-edulience-quota-time"],signature=req.headers["x-edulience-quota-signature"];
    if(typeof timestamp!=="string" || !/^\d{13}$/.test(timestamp) || Math.abs(now()-Number(timestamp))>60000 || typeof signature!=="string" || !/^[a-f0-9]{64}$/.test(signature)) return res.status(403).json({code:"quota_bridge_service_required"});
    const expected=quotaBridgeSignature({secret:config.secret,token,timestamp,method:req.method,path:req.path,body:req.method==="GET"?null:req.body});
    if(!timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(expected,"hex"))) return res.status(403).json({code:"quota_bridge_service_required"});
    res.setHeader("Cache-Control","no-store");next();
  };
  app.get(PROFILE_CHAT_QUOTA_PATH+"/capabilities",rateLimit,authorize,(_req,res)=>res.json({protocol:PROFILE_CHAT_QUOTA_PROTOCOL,projectId:config.projectId,ownerBound:true,transactional:true,ledger:"aiRecommendationDailyUsage"}));
  app.post(PROFILE_CHAT_QUOTA_PATH+"/transaction",rateLimit,express.json({limit:"40kb"}),authorize,async(req,res)=>{
    const b=req.body,keys=b && Object.keys(b).sort().join(",");
    const valid=keys==="action,requestHash,requestId" && b.action==="begin" || keys==="action,lease,requestHash,requestId,result" && b.action==="complete";
    if(!valid || typeof b.requestId!=="string" || !/^chat-\d{4}-\d{2}-\d{2}-[A-Za-z0-9_-]{16,80}$/.test(b.requestId) || !/^[a-f0-9]{64}$/.test(b.requestHash??"") || b.action==="complete" && (!b.lease || Object.keys(b.lease).sort().join(",")!=="dayKey,id,token")) return res.status(400).json({code:"quota_bridge_request_invalid"});
    try{
      const entry={uid:req.auth.uid,requestId:b.requestId,requestHash:b.requestHash};
      const result=b.action==="begin"?await quota.startResponse(entry):await quota.finishResponse(entry,b.lease,normalizeQuotaBridgeResult(b.result));
      logger.info?.({event:"profile_chat_quota_transaction",action:b.action,status:result.status});
      res.status(result.status).json(result.body);
    }catch{res.status(503).json({code:"shared_ai_credits_unavailable"});}
  });
}
