import { isTrainingMethodId } from "../type";
import type { TrainingMethodId } from "../type";
import type { LearningPillar, TaskClassification } from "./learningPillars";
import { isLearningPillar } from "./learningPillars";
import { PILLAR_TAXONOMY_VERSION, isPillarClassificationVersion } from "./learningPillars";
import type { PillarClassificationVersion } from "./learningPillars";
import type { PillarObservation } from "./pillarProgress";

export const LEARNING_INTELLIGENCE_POLICY = "ec9708-six-pillars-1" as const;
export const TASK_SIMILARITY_POLICY = "ec9708-task-transfer-1" as const;
export type SimilarityClass = "NOT_COMPARABLE" | "RELATED_TASK" | "COMPARABLE_OBSERVATIONAL" | "CONTROLLED_COMPARISON";
export const PILLAR_METHODS: Readonly<Record<LearningPillar, readonly TrainingMethodId[]>> = {
  REMEMBER: ["active-recall", "leitner-system", "memory-palace"],
  UNDERSTAND: ["feynman", "one-sentence"], CALCULATE: ["divide-steps"],
  INTERPRET: ["feynman", "one-sentence"], APPLY: ["capture-create", "kidlin-rule", "divide-steps"],
  COMPARE_EVALUATE: ["feynman", "one-sentence"]
};
export type LearningPolicyPin = Readonly<{ version: typeof LEARNING_INTELLIGENCE_POLICY;
  taxonomy: PillarClassificationVersion; similarity: typeof TASK_SIMILARITY_POLICY;
  crossTopic: "disabled" | "related-exploration"; research: "not-participating" | "frozen-no-transfer" | "unknown-no-transfer" }>;
/** Pure pin for an authorized research integration, NOT participant assignment
 * or authorization. No browser query, score or record silently selects it.
 * The caller must retain this pin with its approved research configuration. */
export function freezeLearningPolicy(research = false): LearningPolicyPin {
  return Object.freeze({ version: LEARNING_INTELLIGENCE_POLICY, taxonomy: PILLAR_TAXONOMY_VERSION, similarity: TASK_SIMILARITY_POLICY,
    crossTopic: research ? "disabled" : "related-exploration", research: research ? "frozen-no-transfer" : "not-participating" });
}
export function conservativeLearningPolicy(): LearningPolicyPin {
  return Object.freeze({ ...freezeLearningPolicy(true), research: "unknown-no-transfer" });
}
export type LearningDecisionContext = Readonly<{
  policy: LearningPolicyPin;
  source: "curriculum-only" | "authorized-local-accepted" | "synthetic-published-generation";
  objectiveId?: string;
  taskPillar?: LearningPillar;
  eligibleMethods?: readonly TrainingMethodId[];
}>;
export function assertLearningDecisionContext(value: LearningDecisionContext) {
  const p = value.policy;
  if (!p || p.version !== LEARNING_INTELLIGENCE_POLICY || !isPillarClassificationVersion(p.taxonomy) || p.similarity !== TASK_SIMILARITY_POLICY ||
    !["disabled", "related-exploration"].includes(p.crossTopic) || !["not-participating", "frozen-no-transfer", "unknown-no-transfer"].includes(p.research) ||
    p.research !== "not-participating" && p.crossTopic !== "disabled" ||
    !["curriculum-only", "authorized-local-accepted", "synthetic-published-generation"].includes(value.source) ||
    value.objectiveId !== undefined && !/^ec9708-objective-\d+\.\d+\.\d+$/.test(value.objectiveId) ||
    value.taskPillar !== undefined && !isLearningPillar(value.taskPillar) ||
    value.eligibleMethods !== undefined && (!Array.isArray(value.eligibleMethods) || new Set(value.eligibleMethods).size !== value.eligibleMethods.length || !value.eligibleMethods.every(isTrainingMethodId)))
    throw new Error("Unsupported or unfrozen learning intelligence context.");
}
export type TaskSimilarity = { policy: typeof TASK_SIMILARITY_POLICY; classification: SimilarityClass; reasons: readonly string[] };
/** Real current records have no reviewed cross-topic equivalence group,
 * controlled assignment or pre-study baseline. Higher classes are intentionally
 * unreachable until canonical content and accepted contracts provide those facts.
 * Client assertions cannot supply them to this function. */
export function compareLearningTasks(target: TaskClassification, previous: PillarObservation): TaskSimilarity {
  const reasons: string[] = [];
  if (target.evidenceScope || previous.task.evidenceScope) reasons.push("limited-or-composite-item-no-independent-task-transfer");
  if (target.version !== previous.task.version) reasons.push("different-classification-version-no-silent-transfer");
  if (previous.role !== "scored" || previous.acceptance !== "accepted-v2") reasons.push("not-accepted-v2-scored-response");
  if (previous.stage === "baseline-post-study") reasons.push("post-study-baseline-not-method-attributable");
  if (target.primary !== previous.task.primary) reasons.push("different-primary-operation");
  if (target.responseFormat !== previous.task.responseFormat) reasons.push("different-response-format");
  if (previous.observedResponseFormat !== target.responseFormat) reasons.push("offered-response-format-not-recorded");
  if (target.knowledgeFamily !== previous.task.knowledgeFamily) reasons.push("different-knowledge-family");
  if (target.operation !== previous.task.operation) reasons.push("different-assessment-operation");
  if (!previous.methodId) reasons.push("method-association-unavailable");
  if (reasons.length) return { policy: TASK_SIMILARITY_POLICY, classification: "NOT_COMPARABLE", reasons };
  return { policy: TASK_SIMILARITY_POLICY, classification: "RELATED_TASK", reasons: [
    target.subskill === previous.task.subskill ? "same-specific-subskill" : "related-diagram-subskills-not-equivalent",
    "same-primary-operation-format-and-knowledge-family", "prerequisites-not-documented", "assessment-equivalence-not-reviewed",
    "pre-study-baseline-unavailable", "independent-assessment-not-established", "method-association-not-causation",
    "client-reported-learning-time", "no-controlled-comparison"] };
}
