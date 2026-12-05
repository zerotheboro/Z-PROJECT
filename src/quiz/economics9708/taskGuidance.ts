import type { EconomicsQuestion } from "./types";
import type { TrainingMethodId } from "../type";
import { classifyEconomicsQuestion } from "./questionTasks";
import { LEARNING_INTELLIGENCE_POLICY, TASK_SIMILARITY_POLICY, compareLearningTasks } from "./learningIntelligencePolicy";
import type { LearningDecisionContext } from "./learningIntelligencePolicy";
import type { QualifiedPillarProgress, PillarObservation } from "./pillarProgress";
import type { TaskClassification } from "./learningPillars";

export type LearningIntelligenceAdvice = Readonly<{
  policyVersion: typeof LEARNING_INTELLIGENCE_POLICY;
  context: LearningDecisionContext;
  objectiveId: string; questionId: string; task: TaskClassification;
  methodId: TrainingMethodId; eligibleAlternatives: readonly TrainingMethodId[];
  compatibilityReasons: readonly string[];
  personalEvidenceStatus: "curriculum-only" | "accepted-recorded-task-performance" | "no-qualified-target-answers";
  learningStage: "INSUFFICIENT_INFORMATION" | "GUIDED_PRACTICE_REPORTED" | "ASSESSED_PRACTICE_REVIEW";
  objectiveProgress: QualifiedPillarProgress["objectives"][number];
  pillarProgress: QualifiedPillarProgress["pillars"][number];
  crossTopic: { policy: typeof TASK_SIMILARITY_POLICY; checked: number; related: number; excluded: number;
    influence: "none" | "exploratory-familiar-method"; changedMethod: boolean; reasons: readonly string[];
    observations: readonly { evidenceId: string; sessionId: string; questionId: string; methodId: string | null;
      classification: string; reasons: readonly string[] }[]; referencesTruncated: boolean };
  usedEvidenceReferences: readonly { evidenceId: string; sessionId: string; questionId: string }[];
  qualification: "task-suitability" | "limited-observational-guidance";
  comparativeSelection: "gated-no-reviewed-cross-topic-comparisons";
  explanation: string; limitations: readonly string[];
}>;
export function chooseTaskGuidance<T extends { method: TrainingMethodId; q: EconomicsQuestion }>(
  candidates: readonly T[], objectiveId: string, topicId: string, context: LearningDecisionContext, progress: QualifiedPillarProgress) {
  if (!candidates.length) return null;
  const original = candidates[0], target = classifyEconomicsQuestion(original.q.id, "2026-v2-pilot-1", context.policy.taxonomy);
  // A method can expose a different question window within this objective.
  // Matching only its pillar would transfer graph evidence to coefficient
  // interpretation, for example. A tie-break must retain the actual task.
  const sameTaskCandidates = candidates.filter(c => {
    const task = classifyEconomicsQuestion(c.q.id, "2026-v2-pilot-1", context.policy.taxonomy);
    return task.primary === target.primary && task.subskill === target.subskill && task.operation === target.operation &&
      task.knowledgeFamily === target.knowledgeFamily && task.responseFormat === target.responseFormat;
  });
  const allowed = new Set(sameTaskCandidates.map(c => c.method));
  const cross = progress.observations.filter(o => o.topicId !== topicId);
  const comparisons = cross.map(o => ({ o, comparison: compareLearningTasks(target, o) }));
  const related = comparisons.filter(r => r.comparison.classification === "RELATED_TASK");
  const reasons: string[] = [], useTransfer = context.policy.crossTopic === "related-exploration" && context.source !== "curriculum-only";
  if (sameTaskCandidates.length !== candidates.length) reasons.push("alternative-assesses-different-task-no-transfer-tiebreak");
  if (!useTransfer) reasons.push(context.policy.research === "frozen-no-transfer" ? "research-policy-frozen-transfer-disabled"
    : context.policy.research === "unknown-no-transfer" ? "research-participation-unknown-transfer-disabled" : "cross-topic-influence-disabled");
  if (!cross.length) reasons.push("no-cross-topic-observations");
  if (cross.length && !related.length) reasons.push("no-compatible-cross-topic-task");
  if (related.some(({ o }) => o.methodId && !allowed.has(o.methodId))) reasons.push("related-method-not-eligible-for-target-material");
  if (related.some(({ o }) => !o.completedAt || !o.acceptedAt)) reasons.push("missing-learning-or-acceptance-time-no-tiebreak");
  if (new Set(related.map(({ o }) => o.questionId)).size < related.length) reasons.push("repeated-questions-not-independent-comparative-evidence");
  const byMethod = new Map<TrainingMethodId, PillarObservation[]>();
  for (const { o } of related) if (o.methodId && allowed.has(o.methodId)) {
    const list = byMethod.get(o.methodId) ?? []; list.push(o); byMethod.set(o.methodId, list);
  }
  const contradictory = [...byMethod.values()].some(list => list.some(o => o.correct) && list.some(o => !o.correct));
  if (contradictory) reasons.push("contradictory-related-performance-no-personal-winner");
  // All candidates have already passed the SAME primary task suitability and
  // actual mapped-form eligibility checks. Related evidence may suggest trying
  // a familiar method again, never a comparative effectiveness ranking. No score
  // percentage is computed or compared. Unknown/missing times do not qualify.
  const exploratory = useTransfer && !contradictory ? sameTaskCandidates.find(candidate => {
    const observations = byMethod.get(candidate.method) ?? [];
    return observations.some(o => o.correct && o.completedAt && o.acceptedAt) && !observations.some(o => !o.correct);
  }) : undefined;
  const choice = exploratory ?? original, influenced = Boolean(exploratory);
  reasons.push(influenced ? "eligible-related-recorded-success-exploratory-tiebreak" : "canonical-task-suitability-order");
  reasons.push("reviewed-equivalence-and-prestudy-baseline-unavailable", "personal-comparative-selection-remains-gated");
  const targetAnswers = progress.observations.filter(o => o.objectiveIds.includes(objectiveId) && o.role === "scored" && !o.task.evidenceScope);
  const targetPractice = progress.observations.filter(o => o.objectiveIds.includes(objectiveId) && o.role !== "scored");
  const used = influenced ? (byMethod.get(choice.method) ?? []).filter(o => o.correct && o.completedAt && o.acceptedAt) : [];
  const advice: LearningIntelligenceAdvice = {
    policyVersion: LEARNING_INTELLIGENCE_POLICY, context: structuredClone(context), objectiveId, questionId: choice.q.id,
    task: classifyEconomicsQuestion(choice.q.id, "2026-v2-pilot-1", context.policy.taxonomy), methodId: choice.method,
    eligibleAlternatives: candidates.filter(c => c.method !== choice.method).map(c => c.method),
    compatibilityReasons: ["canonical-question-primary-operation", "existing-canonical-procedure", "mapped-topic-content-and-form-supported", "training-eligibility-preserved"],
    personalEvidenceStatus: context.source === "curriculum-only" ? "curriculum-only" : targetAnswers.length ? "accepted-recorded-task-performance" : "no-qualified-target-answers",
    learningStage: targetAnswers.length ? "ASSESSED_PRACTICE_REVIEW" : targetPractice.length ? "GUIDED_PRACTICE_REPORTED" : "INSUFFICIENT_INFORMATION",
    objectiveProgress: progress.objectives.find(o => o.objectiveId === objectiveId)!,
    pillarProgress: progress.pillars.find(p => p.pillar === target.primary)!,
    crossTopic: { policy: TASK_SIMILARITY_POLICY, checked: cross.length, related: related.length, excluded: cross.length - related.length,
      influence: influenced ? "exploratory-familiar-method" : "none", changedMethod: choice.method !== original.method, reasons,
      observations: comparisons.slice(0, 16).map(({ o, comparison }) => ({ evidenceId: o.evidenceId, sessionId: o.sessionId, questionId: o.questionId,
        methodId: o.methodId, classification: comparison.classification, reasons: comparison.reasons })), referencesTruncated: comparisons.length > 16 },
    usedEvidenceReferences: used.slice(0, 16).map(o => ({ evidenceId: o.evidenceId, sessionId: o.sessionId, questionId: o.questionId })),
    qualification: influenced || targetAnswers.length ? "limited-observational-guidance" : "task-suitability",
    comparativeSelection: "gated-no-reviewed-cross-topic-comparisons",
    explanation: influenced ? "A related recorded task suggests this eligible method is worth trying again. The tasks have not been established as equivalent, so this is exploratory advice, not evidence that the method is better for you."
      : "This method fits the operation required by the topic's question. Comparable personal evidence is unavailable, so curriculum suitability determines the suggestion.",
    limitations: ["no-objective-or-pillar-mastery-claim", "no-learning-gain-or-retention-estimate", "reported-method-association-not-causation",
      "outside-study-unknown", "accepted-contract-not-independent-origin-authority", "no-reviewed-controlled-comparison",
      ...(candidates.length === 1 ? ["only-one-reviewed-compatible-method-for-this-task"] : []),
      ...(context.source === "synthetic-published-generation" ? ["synthetic-generation-not-real-student-progress"] : [])]
  };
  return { choice, advice };
}
