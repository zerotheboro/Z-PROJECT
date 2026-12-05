import { conservativeLearningPolicy, freezeLearningPolicy } from "../quiz/economics9708/learningIntelligencePolicy";
import type { LearningDecisionContext, LearningPolicyPin } from "../quiz/economics9708/learningIntelligencePolicy";
import { LOCAL_ACADEMIC_TAXONOMY_VERSION, PILLAR_TAXONOMY_VERSION } from "../quiz/economics9708/learningPillars";

/** Advisory local feature only. This never authorizes an evidence read/write,
 * changes Training allocation, or enables model inference. */
export function localLearningIntelligenceEnabled(env: Readonly<Record<string, unknown>> = import.meta.env,
  hostname = typeof window === "undefined" ? "" : window.location.hostname) {
  return env?.DEV === true && env.PROD !== true && env.VITE_LEARNING_INTELLIGENCE === "six-pillars-local" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}
/** Separate opt-in for the unapproved academic candidate; never changes an
 * existing frozen policy pin or an already-created completion outbox. */
export function localLearningClassificationVersion(env: Readonly<Record<string, unknown>> = import.meta.env,
  hostname = typeof window === "undefined" ? "" : window.location.hostname) {
  return localLearningIntelligenceEnabled(env, hostname) && env.VITE_LEARNING_INTELLIGENCE_CLASSIFICATION === "academic-candidate-3"
    ? LOCAL_ACADEMIC_TAXONOMY_VERSION : PILLAR_TAXONOMY_VERSION;
}
export function localLearningDecisionContext(scope: "accepted-history" | "published-generation" | undefined, policyPin?: LearningPolicyPin): LearningDecisionContext | undefined {
  if (!localLearningIntelligenceEnabled()) return undefined;
  const synthetic = scope === "published-generation";
  const approvedExploration = synthetic && import.meta.env.VITE_LEARNING_INTELLIGENCE_TRANSFER === "synthetic-nonresearch-only";
  return { policy: policyPin ?? { ...(approvedExploration ? freezeLearningPolicy() : conservativeLearningPolicy()), taxonomy: localLearningClassificationVersion() },
    source: scope ? synthetic ? "synthetic-published-generation" : "authorized-local-accepted" : "curriculum-only" };
}
