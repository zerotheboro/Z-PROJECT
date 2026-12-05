import type { SavedLearningProfileView } from "../quiz/savedLearningProfileView";
import type { CumulativeProfileSnapshot } from "./cumulativeProfileReader";
import { getMethodName } from "../quiz/methodRegistry";
import type { ProfileFactProvenance } from "./profileChatSources";
import type { AIRecommendationAccess } from "./aiRecommendationAccess";

export type ProfileFact = { id: string; label: string; value: number | null; unit: "count" | "ratio" | "rating";
  correct?: number | null; total?: number | null; source: string; date: string | null; checkpoint?: string; definition: string; href?: string; provenance?: ProfileFactProvenance };
export type LoadedProfileHistory = { manualIds: readonly string[]; assessmentIds: readonly string[] };
export type ProfileAssistantContext = { ownerUid: string | null; scope: string; facts: readonly ProfileFact[]; limitations: readonly string[]; loadedHistory?: LoadedProfileHistory };
export type ProfileChatMessageAllowance = { limit: 10; used: number; remaining: number; reset: "none"; accounting?: "mock-preview" };
export type ProfileChatRequest = { question: string; messages: readonly { role: "user" | "assistant"; text: string }[]; context: ProfileAssistantContext; checkpoint?: string; requestId?: string; useProfileContext?: boolean };
/** The local connector discards client facts and retrieves its own owner data. */
export type ProfileAnswerKind = "general-explanation" | "curriculum-guidance" | "profile-evidence" | "missing-profile-evidence";
export type ProfileChatConnector = { send: (request: ProfileChatRequest, signal: AbortSignal) => Promise<{ text: string; factIds: string[]; facts?: ProfileFact[]; answerKind?: ProfileAnswerKind; messageAllowance?: ProfileChatMessageAllowance; sharedCredits?: AIRecommendationAccess | null }> };
export const PROFILE_CHAT_BLOCKER = "AI chat is not enabled for this session. Your learning records are not sent to an AI service.";
const limits = ["Task performance is not topic mastery or causal method effectiveness.", "The existing Baseline follows study; it does not measure pre-study knowledge.", "Missing dates, question counts and earlier/outside study remain unknown.",
  "Progress charts use only the existing compatible assessment/scoring/context/exposure groups, not all saved tasks.",
  "The legacy internal method-ordering score mixes task results and personal ratings; it is not task accuracy, a mastery percentage or a proven best method."];
const count = (id: string, label: string, value: number, source: string): ProfileFact => ({ id, label, value, unit: "count", source, date: null, definition: "Count in the available authorized records, not an inferred lifetime total." });

export function savedProfileAssistantContext(view: SavedLearningProfileView): ProfileAssistantContext {
  if (!view.ownerUid) return { ownerUid: null, scope: "unavailable", facts: [], limitations: limits };
  const facts: ProfileFact[] = view.coverage === "unavailable" ? [] : [count("saved-test-me", "Saved Test Me assessments loaded", view.counts.testMeRecords, "saved history"),
    count("saved-individual", "Individual practice sessions loaded", view.counts.individualSessions, "saved history"),
    count("observations", "Task observations recorded", view.counts.observations, "saved history")];
  if (view.latest) {
    for (const [id, label, value] of [["baseline-memory", "Latest memory Baseline", view.latest.baseline.memoryScore], ["baseline-understanding", "Latest understanding Baseline", view.latest.baseline.understandingScore], ["method-check", "Latest method understanding check", view.latest.methodKnowledgeScore]] as const)
      facts.push({ id, label, value, unit: "ratio", correct: null, total: null, source: "latest Test Me snapshot, not an additional session", date: null, definition: "Recorded task score on a 0-1 scale, displayed as a percentage. Question counts and completion date are absent from this snapshot." });
    for (const m of view.latest.methodEvidence) for (const [phase, value] of [["Lab", m.labScore], ["Verification", m.verificationScore]] as const)
      facts.push({ id: `latest:${m.method}:${phase}`, label: `${getMethodName(m.method)} ${phase}`, value, unit: "ratio", correct: null, total: null, source: "latest Test Me snapshot", date: null, definition: "Recorded task score, not the internal mixed ranking score or a mastery measure." });
  }
  for (const m of view.methods) for (const attempt of [...m.individual, ...m.assessments]) for (const [phase, score] of [["Lab", attempt.lab], ["Verification", attempt.verification]] as const) if (score)
    facts.push({ id: `${attempt.key}:${phase}`, checkpoint: attempt.historyKey, label: [getMethodName(m.methodId), phase, attempt.subject, attempt.topic].filter(Boolean).join(" / "),
      value: score.score, unit: "ratio", correct: score.correct, total: score.total, date: attempt.completedAt, source: attempt.source === "individual" ? "legacy individual practice, not verified V2 evidence" : "saved Test Me assessment",
      definition: "Original recorded task result; correct/total is included only when recorded. Different tasks are not pooled." });
  return { ownerUid: view.ownerUid, scope: `saved history: ${view.coverage}`, facts, limitations: limits,
    ...(["complete", "partial"].includes(view.coverage) ? { loadedHistory: { manualIds: view.history.flatMap(h => h.kind === "individual" ? [h.record.sessionId] : []),
      assessmentIds: view.history.flatMap(h => h.kind === "test-me" ? [h.record.id] : []) } } : {}) };
}

export function cumulativeProfileAssistantContext(ownerUid: string | null, data: CumulativeProfileSnapshot): ProfileAssistantContext {
  const owned = ownerUid !== null && data.history.every(h => h.evidence.owner.kind === "user" && h.evidence.owner.uid === ownerUid);
  if (!owned) return { ownerUid: null, scope: "unavailable", facts: [], limitations: limits };
  const facts: ProfileFact[] = [];
  const summarySource = data.preview?.source === "synthetic-fixture" ? "synthetic fixture summary, not real student activity" : "validated profile summary";
  if (data.summary) { facts.push(count("sessions", "Sessions in this profile view", data.summary.sessionCount, summarySource));
    facts.push(count("observations", "Recorded observations", data.summary.observationCount, summarySource)); }
  if (data.publication) for (const [id, label, n] of [["accepted", "Accepted sessions", data.publication.acceptedSessions], ["published", "Sessions in the synthetic published generation", data.publication.publishedSessions], ["pending", "Accepted sessions pending publication", data.publication.pendingSessions]] as const) facts.push(count(id, label, n, "synthetic publication status"));
  for (const h of data.history) for (const o of h.evidence.observations) facts.push({ id: o.observationId, checkpoint: h.evidence.sessionId,
    label: [getMethodName(o.methodId), o.phase === "lab" ? "Lab" : "Verification", o.context.subject, o.context.topic].filter(Boolean).join(" / "), value: o.performance.score, unit: "ratio", correct: o.performance.correct, total: o.performance.total,
    date: h.evidence.completedAt, source: data.preview?.source === "synthetic-fixture" ? "synthetic fixture, not real accepted evidence" : h.serverRecorded ? h.evidence.provenance.kind === "native" ? "server-recorded native evidence" : "historical evidence" : "unaggregated historical snapshot",
    definition: "Recorded task score, with its original correct/total where known. Progress requires compatible assessments; repeated tasks do not establish learning gains." });
  return { ownerUid, scope: data.publication ? "synthetic published generation; production authority NOT VERIFIED" : data.preview ? "accepted/demo preview; not a published profile" : "recorded evidence", facts,
    limitations: [...limits, ...(data.coverageComplete ? [] : ["Readable coverage is incomplete."])] };
}

/** Small question-scoped payload; excludes reflection, answers, raw completion
 * JSON, self-reported personal difficulties and all other users' records. */
export function questionContext(context: ProfileAssistantContext, question: string, checkpoint?: string): ProfileAssistantContext {
  const tokens = question.toLowerCase().split(/\W+/).filter(t => t.length > 3);
  const percent = /(\d{1,3})\s*%/.exec(question);
  const facts = checkpoint ? context.facts.filter(f => f.checkpoint === checkpoint) : context.facts.filter(f => f.unit === "count" || tokens.some(t => f.label.toLowerCase().includes(t)) ||
    percent && f.value !== null && f.unit === "ratio" && Math.round(f.value * 100) === Number(percent[1]));
  return { ...context, facts: facts.slice(0, 12).map(f => ({ ...f, label: f.label.slice(0, 400),
    value: f.value !== null && Number.isFinite(f.value) && f.value >= 0 && (f.unit === "rating" ? Number.isInteger(f.value) && f.value >= 1 && f.value <= 5 : f.unit === "count" ? Number.isSafeInteger(f.value) : f.value <= 1) ? f.value : null })),
    limitations: [...context.limitations, ...(facts.length > 12 ? ["Only a bounded subset of matching facts was supplied; do not infer full coverage."] : [])] };
}
