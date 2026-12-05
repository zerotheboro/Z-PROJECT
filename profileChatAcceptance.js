// Sealed continuation of an existing owner grant, not a new test allowance.
// Only server configuration may supply it; no request/body/header can do so.
import {createHash} from "node:crypto";
export const OWNER_ACCEPTANCE_PROTOCOL="edulience-render-owner-acceptance-1";
export const acceptanceHash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function validateOwnerAcceptance(g,{requireFrozen=true}={}) {
  if(!g||g.protocol!==OWNER_ACCEPTANCE_PROTOCOL||g.grantId!=="owner-record-chat-2026-12-02-01"||g.projectId!=="edulience-920ba"||
    typeof g.ownerUid!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(g.ownerUid)||g.model!=="gpt-6-luna"||g.inputTokens!==4096||g.outputTokens!==800||
    g.maxAttempts!==10||g.reservationMicrousd!==5000||g.totalReservationMicrousd!==50000||!Number.isSafeInteger(g.consumedAttempts)||g.consumedAttempts<0||g.consumedAttempts>10||
    g.consumedReservationMicrousd!==g.consumedAttempts*5000||g.expiresAt!==null||g.recordsPolicy!=="explicit-per-request-owner-consent"||g.acceptedEvidence!=="not-enabled"||
    ![g.sourceApprovalSha256,g.sourceStateSha256].every(v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v))||typeof g.predecessorFrozen!=="boolean"||requireFrozen&&!g.predecessorFrozen)
    throw Error("Owner acceptance does not continue the existing authorization");
  return g;
}
export function readOwnerAcceptance(env,projectId) {
  if(env.PROFILE_CHAT_OWNER_ACCEPTANCE!=="enabled")return null;
  const grant=validateOwnerAcceptance(JSON.parse(env.PROFILE_CHAT_OWNER_ACCEPTANCE_MANIFEST??"null"));
  if(grant.projectId!==projectId||acceptanceHash(grant)!==env.PROFILE_CHAT_OWNER_ACCEPTANCE_SHA256)throw Error("Owner acceptance manifest mismatch");
  return Object.freeze(grant);
}
export const ownerAcceptanceDocument=g=>`profile-chat-acceptance_${acceptanceHash(g.grantId)}`;
export function ownerAcceptanceState(g,stored) {
  validateOwnerAcceptance(g);
  const expected=acceptanceHash(g);
  if(stored!==undefined&&(stored?.grantHash!==expected||!Number.isSafeInteger(stored.attempts)||stored.attempts<g.consumedAttempts||stored.attempts>10||stored.reservedMicrousd!==stored.attempts*5000||stored.inflight!==undefined&&stored.inflight!==null&&!/^chat-[a-f0-9]{64}$/.test(stored.inflight)))throw Error("Owner acceptance ledger unavailable or changed");
  const attempts=stored?.attempts??g.consumedAttempts,reservedMicrousd=stored?.reservedMicrousd??g.consumedReservationMicrousd;
  return {grantHash:expected,attempts,reservedMicrousd,available:!stored?.inflight&&attempts<10&&reservedMicrousd+5000<=50000,turnsRemaining:10-attempts,remainingReservationMicrousd:50000-reservedMicrousd};
}
