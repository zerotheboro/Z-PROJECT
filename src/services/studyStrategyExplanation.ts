import { recommendEconomicsStudy } from "../quiz/economics9708/studyRecommendations";
import type { AcceptedObjectiveSource } from "../quiz/economics9708/studyRecommendations";
import type { LearningDecisionContext } from "../quiz/economics9708/learningIntelligencePolicy";
import { PILLARS } from "../quiz/economics9708/learningPillars";
import { getMethodName } from "../quiz/methodRegistry";

export type StrategyExplanationPermission = Readonly<{ recordsPolicy: "none" | "authorized-objective-context";
  acceptedReaderEnabled: boolean }>;
/** Future server explanation adapter, not a reader, consent grant or inference
 * endpoint. The caller must provide its authorized reconciled source snapshot.
 * Recompute instead of trusting a client's recommendation/method/score fields.
 * The current recordsPolicy:none path returns BEFORE inspecting any records. */
export function prepareStudyStrategyExplanation(ownerUid: string, topicId: string, rows: readonly AcceptedObjectiveSource[],
  decision: LearningDecisionContext, permission: StrategyExplanationPermission) {
  if (permission.recordsPolicy !== "authorized-objective-context" || !permission.acceptedReaderEnabled)
    return { available: false as const, reason: "recommendation-context-not-authorized" as const,
      message: "No Learning Profile recommendation evidence has been shared with this chat. General study explanations remain available." };
  const result = recommendEconomicsStudy(ownerUid, topicId, rows, decision);
  if (result.status !== "recommended" || !result.recommendation.intelligence)
    return { available: false as const, reason: "qualified-recommendation-unavailable" as const, message: "A qualified recommendation could not be confirmed." };
  const r = result.recommendation, i = r.intelligence!;
  return { available: true as const, context: { schemaVersion: 1, policyVersion: result.policyVersion,
    learningFocus: r.objectiveLabel, task: PILLARS[i.task.primary].label,
    secondaryTasks: i.task.secondary.map(p => PILLARS[p].label), method: getMethodName(r.methodId),
    action: r.action, taskSuitability: i.explanation, personalEvidenceStatus: i.personalEvidenceStatus,
    crossTopicInfluence: i.crossTopic.influence, comparativeEffectiveness: "not-established" as const,
    limitations: [...i.limitations], authority: i.context.source === "synthetic-published-generation" ? "synthetic-local-only" : "authorized-source-contract-not-independent-origin" } };
}
