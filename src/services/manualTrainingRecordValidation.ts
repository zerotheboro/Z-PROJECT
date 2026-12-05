// Shared pure validation; the browser and local read-only chat use the same legacy contract.
import { isTrainingMethodId } from "../quiz/type";
import type { TrainingMethodId, MethodIntroductionResult, MethodLabResult, MethodMatchResult, ReflectionResult } from "../quiz/type";
import type { ManualTrainingRecord } from "./manualTrainingHistory";
import { canonicalCompletionJSON } from "./trainingCompletionOutbox";
import { normalizeEvidenceTimestamp } from "../quiz/learningEvidence";
const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (message: string): never => { throw new Error(message); };
const validId = (id: string) => id.length >= 8 && id.length <= 200 && !/[/.]/.test(id) && id.trim() === id;
const score = (v: unknown) => v === null || typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const rating = (v: unknown) => count(v) && v >= 1 && v <= 5;
const time = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
function results(p: Record<string, unknown>): p is Record<string, unknown> & { selectedMethods: TrainingMethodId[]; methodIntroduction: MethodIntroductionResult; methodLab: MethodLabResult; methodMatch: MethodMatchResult; reflection: ReflectionResult } {
  const ids = p.selectedMethods, intro = p.methodIntroduction, lab = p.methodLab, match = p.methodMatch, reflection = p.reflection;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 3 || !ids.every(isTrainingMethodId) || new Set(ids).size !== ids.length ||
    !object(intro) || canonicalCompletionJSON(intro.methods) !== canonicalCompletionJSON(ids) || !count(intro.correct) || !count(intro.total) || !score(intro.score) || intro.score === null ||
    !object(lab) || !Array.isArray(lab.experiments) || lab.experiments.length !== ids.length ||
    !object(match) || !Array.isArray(match.methods) || match.methods.length !== Math.min(2, ids.length) || !object(reflection)) return false;
  const labIds = new Set<string>(), matchIds = new Set<string>();
  for (const row of lab.experiments) {
    if (!object(row) || !isTrainingMethodId(row.method) || !ids.includes(row.method) || labIds.has(row.method) ||
      typeof row.category !== "string" || !["memory", "understanding", "organization", "problem-solving", "focus"].includes(row.category) || !score(row.score) ||
      row.correct !== null && !count(row.correct) || row.total !== null && !count(row.total) || !rating(row.confidence) || !rating(row.ease) || !rating(row.willingnessToUse) || !time(row.timeSpentMs)) return false;
    labIds.add(row.method);
  }
  for (const row of match.methods) {
    if (!object(row) || !isTrainingMethodId(row.method) || !ids.includes(row.method) || matchIds.has(row.method) ||
      !score(row.firstScore) || !score(row.verificationScore) || !rating(row.confidence) || !time(row.timeSpentMs) ||
      lab.experiments.find(v => object(v) && v.method === row.method)?.score !== row.firstScore) return false;
    matchIds.add(row.method);
  }
  return (reflection.preferredMethod === null || typeof reflection.preferredMethod === "string" && matchIds.has(reflection.preferredMethod)) &&
    typeof reflection.priority === "string" && ["performance", "ease", "confidence", "realistic-use"].includes(reflection.priority) &&
    (reflection.surprisedByResults === null || typeof reflection.surprisedByResults === "boolean") && typeof reflection.reflectionText === "string" && reflection.reflectionText.length <= 10000;
}

export function parseManualTrainingRecord(value: unknown) {
  if (!object(value) || value.schemaVersion !== 1 || value.kind !== "legacy-manual" || typeof value.sessionId !== "string" ||
    !validId(value.sessionId) || typeof value.payloadJSON !== "string" ||
    value.completedAt !== null && (typeof value.completedAt !== "string" || normalizeEvidenceTimestamp(value.completedAt) !== value.completedAt) ||
    new TextEncoder().encode(JSON.stringify(value)).length > 256 * 1024) return fail("An individual Training record is invalid; it was not displayed or overwritten.");
  const p: unknown = JSON.parse(value.payloadJSON);
  if (!object(p) || p.schemaVersion !== 1 || p.mode !== "manual" || p.sessionId !== value.sessionId || p.completedAt !== value.completedAt)
    return fail("The individual Training record identity is inconsistent.");
  if (!results(p)) return fail("The saved individual Training results are invalid.");
  return { record: { schemaVersion: 1, kind: "legacy-manual", sessionId: value.sessionId, completedAt: value.completedAt as string | null, payloadJSON: value.payloadJSON } as ManualTrainingRecord, payload: p };
}
