import { auth } from "../firebase";
import { localCompletionConfig } from "./localTrainingCompletionConfig";
import type { ProfileChatConnector, ProfileFact, ProfileAnswerKind, ProfileChatMessageAllowance, LoadedProfileHistory } from "./profileAssistantContext";
import { profileSourceNames } from "./profileChatSources";
import { validateAIRecommendationAccess } from "./aiRecommendationAccess";
import type { AIRecommendationAccess } from "./aiRecommendationAccess";
import {resolveRecommendationApiBase} from "./recommendationApi";

export const mockProfileChat = () => import.meta.env.DEV && !import.meta.env.PROD && import.meta.env.VITE_PROFILE_CHAT === "mock-local";
export const productionProfileChat = () => import.meta.env.PROD || import.meta.env.DEV && import.meta.env.VITE_PROFILE_CHAT === "production";
const ownerTrialSessions = new WeakMap<object, boolean>();
export const ownerTrialProfileChat = () => Boolean(auth.currentUser && ownerTrialSessions.get(auth.currentUser));
export const profileChatRecordsWithheld = () => import.meta.env.DEV && !import.meta.env.PROD && (mockProfileChat() || import.meta.env.VITE_PROFILE_CHAT_RECORDS === "none");
export const educationalProfileChat = () => Boolean(profileChatBase()) && (productionProfileChat() || profileChatRecordsWithheld() || import.meta.env.VITE_PROFILE_CHAT_CONVERSATION_MODE === "educational");
export type ProfileChatSession = { available: boolean; mode: "mock" | "live" | "disabled"; reason: string; expiresAt: number | null; publicRelease?:boolean; ownerAcceptance?:boolean; turnsRemaining?: number; messageAllowance?: ProfileChatMessageAllowance; sharedCredits?: AIRecommendationAccess | null };
function sharedCredits(data: object): AIRecommendationAccess | null | undefined {
  if (!("sharedCredits" in data)) return undefined;
  if (data.sharedCredits === null) return null;
  const credits = validateAIRecommendationAccess(data.sharedCredits);
  if (!credits) throw new Error("Unconfirmed shared AI credits");
  return credits;
}
function messageAllowance(data: object): ProfileChatMessageAllowance | undefined {
  const q = "messageAllowance" in data ? data.messageAllowance as Partial<ProfileChatMessageAllowance> : undefined;
  if (q && q.limit === 10 && Number.isInteger(q.used) && Number.isInteger(q.remaining) && Number(q.used) >= 0 && Number(q.used) <= 10 && q.remaining === 10 - Number(q.used) && q.reset === "none" &&
    (q.accounting === undefined || q.accounting === "mock-preview" && mockProfileChat()))
    return { limit: 10, used: Number(q.used), remaining: Number(q.remaining), reset: "none", ...(q.accounting ? { accounting: q.accounting } : {}) };
  if (q !== undefined || import.meta.env.VITE_PROFILE_CHAT_MESSAGE_QUOTA === "fixed-10" && !("sharedCredits" in data)) throw new Error("Unconfirmed chat allowance");
}
export class ProfileChatConnectionError extends Error {
  constructor(readonly reason: "authentication" | "disconnected" | "unconfirmed" | "credits") { super(`Profile chat ${reason}`); }
}
export class ProfileChatRequestError extends Error {
  constructor(readonly code: string, readonly credits?: AIRecommendationAccess | null) { super(code === "ai_daily_quota_exceeded" ? "No AI credits remain today." : code === "chat_outcome_pending" ? "This message is still processing. Retry the same message later." : "Couldn't confirm a reply. Your draft is saved; retry the same message."); }
}
export class ProfileRecordContextError extends Error {
  constructor(permissionDenied: boolean) { super(permissionDenied ? "Existing Firebase permissions did not allow this record read. The observation count is unavailable, not zero." : "Your saved records could not be read safely. The observation count is unavailable, not zero."); }
}
const isAnswerKind = (value: unknown): value is ProfileAnswerKind => typeof value === "string" &&
  ["general-explanation", "curriculum-guidance", "profile-evidence", "missing-profile-evidence"].includes(value);

/** Production shares Suggestion's Render origin; development retains its
 * explicitly configured local owner/mock path without an automatic fallback. */
export function profileChatBase(): string | null {
  if(productionProfileChat()){try{return resolveRecommendationApiBase();}catch{return null;}}
  if (!import.meta.env.DEV || import.meta.env.PROD || !["owner-approved-local", "mock-local"].includes(import.meta.env.VITE_PROFILE_CHAT ?? "")) return null;
  try {
    const demo = mockProfileChat() ? null : localCompletionConfig(); if (!mockProfileChat() && !demo) return null;
    if (typeof window !== "undefined" && !["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname)) return null;
    const override = import.meta.env.VITE_PROFILE_CHAT_API_BASE_URL;
    if (override === undefined || override === "") return demo?.apiBase ?? null;
    if (typeof override !== "string") return null;
    const url = new URL(override);
    if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}
export function fact(value: unknown): value is ProfileFact {
  if (!value || typeof value !== "object") return false;
  const f = value as Partial<ProfileFact>;
  const p = f.provenance;
  if (p !== undefined && (!p || typeof p !== "object" || !Object.hasOwn(profileSourceNames, p.kind) ||
    Object.keys(p).some(k => !["kind", "recordKind", "recordId", "sessionId", "methodId", "methodName", "subject", "topic", "phase", "snapshot"].includes(k)) ||
    p.recordKind !== undefined && !["test-me", "individual-training"].includes(p.recordKind) ||
    p.phase !== undefined && !["Lab", "Verification", "Baseline", "Personal rating"].includes(p.phase) ||
    p.snapshot !== undefined && typeof p.snapshot !== "boolean" ||
    [p.recordId, p.sessionId, p.methodId, p.methodName, p.subject, p.topic].some(v => v != null && (typeof v !== "string" || v.length > 300)))) return false;
  return typeof f.id === "string" && f.id.length <= 300 && typeof f.label === "string" && f.label.length <= 300 &&
    ["ratio", "count", "rating"].includes(String(f.unit)) && (f.value === null || typeof f.value === "number" && Number.isFinite(f.value) && f.value >= 0 && (f.unit === "rating" ? Number.isInteger(f.value) && f.value >= 1 && f.value <= 5 : f.unit === "count" ? Number.isSafeInteger(f.value) : f.value <= 1)) &&
    typeof f.source === "string" && f.source.length <= 300 && typeof f.definition === "string" && f.definition.length <= 600 &&
    (f.date === null || typeof f.date === "string" && Number.isFinite(Date.parse(f.date))) &&
    [f.correct, f.total].every(v => v == null || typeof v === "number" && Number.isSafeInteger(v) && v >= 0);
}
async function call(ownerUid: string, path: string, signal: AbortSignal, body?: unknown, requestId?: string, useProfileContext = false, loadedHistory?: LoadedProfileHistory): Promise<unknown> {
  const base = profileChatBase(), owner = auth.currentUser;
  if (!base || !owner || owner.uid !== ownerUid) throw new Error("Profile chat unavailable");
  if (owner.isAnonymous) throw new ProfileChatConnectionError("authentication");
  const historyHeader = useProfileContext && loadedHistory ? encodeURIComponent(JSON.stringify(loadedHistory)) : undefined;
  if (historyHeader && historyHeader.length > 12000) throw new ProfileRecordContextError(false);
  let token: string;
  try { token = await owner.getIdToken(); } catch { throw new ProfileChatConnectionError("authentication"); }
  if (auth.currentUser !== owner || signal.aborted) throw new Error("Account changed");
  let response: Response;
  try { response = await fetch(`${base}/api/profile-chat${path}`, { method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, ...(productionProfileChat()?{}:{"X-Edulience-Owner-Trial": "authenticated-owner-records-1"}), ...(mockProfileChat() ? { "X-Edulience-Chat-Mode": "mock" } : {}), ...(useProfileContext && productionProfileChat()?{...(body!==undefined?{"X-Edulience-Profile-Sharing":"allow"}:{}),...(historyHeader?{"X-Edulience-Loaded-History":historyHeader}:{})}:{}), ...(useProfileContext && mockProfileChat() ? { "X-Edulience-Profile-Context": body !== undefined && ownerTrialProfileChat() ? "owner-provider-records-1" : "own-records", ...(historyHeader ? { "X-Edulience-Loaded-History": historyHeader } : {}) } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json", "X-Edulience-Chat-Request-Id": requestId ?? crypto.randomUUID() }) },
    // Includes auth and remote quota round trips. The model's separate 15s
    // timeout, zero retries and spending guard are unchanged.
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.any([signal, AbortSignal.timeout(body === undefined ? 30_000 : 60_000)]), credentials: "omit" });
  } catch { throw new ProfileChatConnectionError("disconnected"); }
  if (auth.currentUser !== owner || signal.aborted) throw new Error("Account changed");
  if (!response.ok) {
    let failure: Record<string, unknown> = {};
    try { failure = await response.json(); } catch { /* Authentication/network errors can have no JSON body. */ }
    if (useProfileContext && path === "/context" && ![401, 403].includes(response.status)) {
      const code = failure?.code;
      throw new ProfileRecordContextError(code === "profile_record_permission_denied");
    }
    if (failure?.code === "shared_ai_credits_unavailable") throw new ProfileChatConnectionError("credits");
    if (typeof failure?.code === "string" && /^(chat_|ai_daily_quota)/.test(failure.code)) throw new ProfileChatRequestError(failure.code, sharedCredits(failure));
    throw new ProfileChatConnectionError([401, 403].includes(response.status) ? "authentication" : "unconfirmed");
  }
  const data: unknown = await response.json();
  if (auth.currentUser !== owner || signal.aborted) throw new Error("Account changed");
  return data;
}
export async function profileChatSessionAccess(ownerUid: string, signal: AbortSignal): Promise<ProfileChatSession> {
  const data = await call(ownerUid, "/access", signal);
  const production=productionProfileChat();
  const ownerTrial = data && typeof data === "object" && "trialPolicy" in data && data.trialPolicy === "authenticated-owner-records-1" &&
    "transportMode" in data && data.transportMode === "live" && "paidInference" in data && data.paidInference === "owner-approved-bounded";
  if (!data || typeof data !== "object" || !("available" in data) || typeof data.available !== "boolean" ||
    !("scope" in data) || data.scope !== "legacy-profile-only" || !("acceptedEvidence" in data) || data.acceptedEvidence !== "not-enabled")
    throw new Error("Unconfirmed profile chat availability");
  if(production && (!("protocol" in data)||data.protocol!=="edulience-profile-chat-production-1"||!("publicRelease" in data)||typeof data.publicRelease!=="boolean"||!("transportMode" in data)||data.transportMode!=="live"||!("recordsPolicy" in data)||data.recordsPolicy!=="authenticated-profile-context"))throw new Error("Unconfirmed production Chat release");
  if (!production && educationalProfileChat() && (!("conversationMode" in data) || data.conversationMode !== "educational" ||
    !("profileState" in data) || !data.profileState || typeof data.profileState !== "object" || !("status" in data.profileState) ||
    !(profileChatRecordsWithheld() ? data.profileState.status === "withheld" : data.profileState.status === "empty")))
    throw new Error("Empty account session unavailable");
  if (mockProfileChat() && !ownerTrial && (!("transportMode" in data) || data.transportMode !== "mock" || !("paidInference" in data) || data.paidInference !== "disabled")) throw new Error("Mock-only session unavailable");
  if (!mockProfileChat() && "transportMode" in data && data.transportMode === "mock") throw new Error("Mock backend does not authorize real-model chat");
  const local = "localSession" in data && data.localSession && typeof data.localSession === "object" ? data.localSession : null;
  const expiresAt = local && "expiresAt" in local && typeof local.expiresAt === "number" && Number.isSafeInteger(local.expiresAt) ? local.expiresAt : null;
  const remaining = local && "turnsRemaining" in local && typeof local.turnsRemaining === "number" && Number.isSafeInteger(local.turnsRemaining) && local.turnsRemaining >= 0 ? local.turnsRemaining : undefined;
  const allowance = messageAllowance(data);
  const credits = sharedCredits(data);
  const creditAuthorityMissing = (ownerTrial || !mockProfileChat()) && !("sharedCredits" in data);
  const ownerRemovedExpiry = local && "wallClockExpiration" in local && local.wallClockExpiration === "owner-removed" && "expiresAt" in local && local.expiresAt === null;
  if (ownerTrial && (expiresAt === null && !ownerRemovedExpiry || remaining === undefined || remaining > 10 || !allowance && !("sharedCredits" in data) || data.available && credits === null)) throw new Error("Bounded owner trial could not be verified");
  if (auth.currentUser?.uid === ownerUid) ownerTrialSessions.set(auth.currentUser, Boolean(ownerTrial));
  return { available: data.available && !creditAuthorityMissing && allowance?.remaining !== 0 && (mockProfileChat() && !ownerTrial || credits?.remaining !== 0) && (expiresAt === null || Date.now() < expiresAt), mode: production || ownerTrial ? "live" : mockProfileChat() ? "mock" : data.available ? "live" : "disabled",
    reason: creditAuthorityMissing ? "credits-unavailable" : credits?.remaining === 0 && (ownerTrial || !mockProfileChat()) ? "credits-exhausted" : allowance?.remaining === 0 ? "trial-limit" : expiresAt !== null && Date.now() >= expiresAt ? "expired" : production && "reason" in data && typeof data.reason==="string"?data.reason:local && "reason" in local && typeof local.reason === "string" ? local.reason : data.available ? "active" : "disabled", expiresAt, turnsRemaining: remaining,...(production?{publicRelease:"publicRelease" in data && data.publicRelease===true}:{}),
    ...(production?{ownerAcceptance:"ownerAcceptance" in data&&data.ownerAcceptance===true}:{}),
    ...(credits !== undefined ? { sharedCredits: credits } : {}),
    ...(allowance ? { messageAllowance: allowance } : {}) };
}
export async function profileChatAccess(ownerUid: string, signal: AbortSignal): Promise<boolean> { return (await profileChatSessionAccess(ownerUid, signal)).available; }
export type ProfileRecordContext = { facts: ProfileFact[]; limitations: string[]; suggestions: { name: string }[] };
export async function getProfileChatRecordContext(ownerUid: string, signal: AbortSignal, loadedHistory?: LoadedProfileHistory): Promise<ProfileRecordContext> {
  if (!mockProfileChat()&&!productionProfileChat()) throw new Error("Record context is unavailable");
  const data = await call(ownerUid, "/context", signal, undefined, undefined, true, loadedHistory);
  const live = ownerTrialProfileChat();
  const production=productionProfileChat();
  if (!data || typeof data !== "object" || !("recordsPolicy" in data) || data.recordsPolicy !== (production?"authenticated-profile-context":live ? "owner-consented-provider-context" : "student-opt-in-local-preview") ||
    !("transportMode" in data) || data.transportMode !== (production||live ? "live" : "mock") || !("paidInference" in data) || data.paidInference !== (production?"release-gated":live ? "owner-approved-bounded" : "disabled") ||
    // 53 snapshot + 30 manual + 40 assessment (including Baselines) + count.
    !("facts" in data) || !Array.isArray(data.facts) || data.facts.length > 124 || !data.facts.every(fact) ||
    !("limitations" in data) || !Array.isArray(data.limitations) || data.limitations.length > 20 || data.limitations.some(v => typeof v !== "string" || v.length > 2000)) throw new Error("Unconfirmed record summary");
  const state = "state" in data && data.state && typeof data.state === "object" ? data.state : {};
  const suggestions = "suggestions" in state && Array.isArray(state.suggestions) ? state.suggestions : [];
  if (suggestions.length > 3 || suggestions.some(s => !s || typeof s.name !== "string" || s.name.length > 160)) throw new Error("Unconfirmed suggestions");
  return { facts: data.facts, limitations: data.limitations, suggestions: suggestions.map(s => ({ name: s.name })) };
}
export const localProfileChatConnector: ProfileChatConnector = {
  async send(request, signal) {
    if (!request.context.ownerUid) throw new Error("Missing owner");
    // Client metrics, owner identifiers and reflections are never sent.
    // In educational mode, conversation is explicitly unverified context.
    const educational = educationalProfileChat();
    let history = educational ? request.messages.slice(-18).map(({ role, text }) => ({ role, text })) : request.messages.filter(m => m.role === "user").slice(-4);
    while (educational && new TextEncoder().encode(JSON.stringify(history)).length > 22000) history = history.slice(2);
    const data = await call(request.context.ownerUid, "", signal, { question: request.question,
      messages: history, ...(!profileChatRecordsWithheld() && request.checkpoint ? { checkpoint: request.checkpoint } : {}) }, request.requestId, request.useProfileContext === true, request.context.loadedHistory);
    if (!data || typeof data !== "object" || !("text" in data) || typeof data.text !== "string" || !data.text.trim() || data.text.length > 3000 ||
      !("scope" in data) || data.scope !== "legacy-profile-only" || !("facts" in data) || !Array.isArray(data.facts) || data.facts.length > 12 || !data.facts.every(fact) ||
      !("factIds" in data) || !Array.isArray(data.factIds) || data.factIds.length > 12) throw new Error("Unconfirmed profile answer");
    const facts: ProfileFact[] = data.facts;
    if (data.factIds.some(id => !facts.some(f => f.id === id))) throw new Error("Unconfirmed source reference");
    const answerKind = "answerKind" in data && isAnswerKind(data.answerKind) ? data.answerKind : undefined;
    const live = ownerTrialProfileChat();
    const production=productionProfileChat();
    if(production&&(!("protocol" in data)||data.protocol!=="edulience-profile-chat-production-1"||!("transportMode" in data)||data.transportMode!=="live"))throw new Error("Unconfirmed production response");
    const ownsContext = (production||mockProfileChat()) && request.useProfileContext === true && "recordsPolicy" in data && data.recordsPolicy === (production?"authenticated-profile-context":live ? "owner-consented-provider-context" : "student-opt-in-local-preview");
    if (request.useProfileContext && !ownsContext) throw new Error("Unconfirmed opt-in context");
    if (educational && (!answerKind || !ownsContext && (answerKind === "profile-evidence" || facts.length || data.factIds.length))) throw new Error("Unexpected evidence in empty session");
    if (live && (!("transportMode" in data) || data.transportMode !== "live" || !("trialPolicy" in data) || data.trialPolicy !== "authenticated-owner-records-1")) throw new Error("Unconfirmed owner model response");
    if (mockProfileChat() && !live && (!("transportMode" in data) || data.transportMode !== "mock" || !("paidInference" in data) || data.paidInference !== "disabled")) throw new Error("Unconfirmed mock response");
    if (!mockProfileChat() && "transportMode" in data && data.transportMode === "mock") throw new Error("Mock response is not real-model inference");
    const allowance = messageAllowance(data);
    const credits = sharedCredits(data);
    if ((production||live) && !credits) throw new Error("A genuine reply requires confirmed shared AI credits");
    if (credits && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("edulience-ai-credits-changed", { detail: { uid: request.context.ownerUid } }));
    return { text: data.text, factIds: data.factIds, facts: data.facts, ...(credits !== undefined ? { sharedCredits: credits } : {}), ...(allowance ? { messageAllowance: allowance } : {}),
      ...(educational ? { answerKind } : {}) };
  }
};
