import { parseManualTrainingRecord } from "./manualTrainingRecordValidation";
import { adaptLegacyAutomaticAssessment } from "../quiz/legacyAssessmentEvidence";
import { recordedEconomicsMetadata } from "../quiz/economics9708/recordedContext";
import { methodIntroductionData } from "../quiz/methodIntroductionData";
import type { TrainingMethodId } from "../quiz/type";
export { profileSessionHref } from "./profileChatSources";
export function profileChatMethodContext(metadata: unknown, methodId: string, phase: string) {
  const context = recordedEconomicsMetadata(metadata).find(m => m.methodId === methodId && m.phase === phase)?.context;
  return { methodName: methodIntroductionData[methodId as TrainingMethodId]?.name ?? methodId,
    subject: context?.subject ?? null, topic: context?.topic ?? null };
}

/** Preserve recorded curriculum context without inferring assessed objectives
 * or reclassifying historical answers with today's academic taxonomy. */
export function profileChatRecordLabels(metadata: unknown, methodId: string, phase: string) {
  const context = recordedEconomicsMetadata(metadata).find(m => m.methodId === methodId && m.phase === phase)?.context;
  return context?.subject && context.topic ? ` / ${context.subject} / ${context.topic}` : "";
}

/** Same validated source records/counting semantics as savedLearningProfileView:
 * Lab + distinct follow-up, never Match.firstScore or the latest snapshot. */
export function countProfileChatHistory(uid: string, manual: { id: string; data: unknown }[], assessments: { id: string; data: unknown }[]) {
  if (new Set(manual.map(r => r.id)).size !== manual.length || new Set(assessments.map(r => r.id)).size !== assessments.length) throw new Error("Duplicate loaded history identity");
  let observations = 0;
  for (const row of manual) {
    const { record, payload } = parseManualTrainingRecord(row.data);
    if (record.sessionId !== row.id) throw new Error("Individual history identity mismatch");
    for (const lab of payload.methodLab.experiments)
      observations += 1 + (payload.methodMatch.methods.some(m => m.method === lab.method) ? 1 : 0);
  }
  for (const row of assessments) {
    const result = adaptLegacyAutomaticAssessment({ ownerUid: uid, assessmentId: row.id, assessment: row.data });
    if (!result.valid) throw new Error("Test Me history could not be validated");
    observations += result.session.observations.length;
  }
  return observations;
}
