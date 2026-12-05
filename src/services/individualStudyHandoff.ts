import { economicsCoverageManifest } from "../quiz/economics9708/packs";
import { economicsMethodGap } from "../quiz/economics9708/methodContentMapping";
import { isTrainingMethodId } from "../quiz/type";
import type { StudyRecommendation } from "../quiz/economics9708/studyRecommendations";
import type { LearningDecisionContext } from "../quiz/economics9708/learningIntelligencePolicy";
type Owner = { uid: string };
let hint: { owner: Owner; topicId: string; methodId: string; objectiveId: string; expires: number; decisionContext?: LearningDecisionContext } | null = null;
export function individualStudyLink(r: StudyRecommendation): string {
  return `/training/choose?${new URLSearchParams({ economics: r.topicId, studyMethod: r.methodId, studyObjective: r.objectiveId ?? "" })}`;
}
export function rememberIndividualStudyHandoff(owner: Owner | null, uid: string, r: StudyRecommendation, at = Date.now()) {
  const context = r.intelligence?.context;
  const decisionContext = context ? Object.freeze({ ...context, policy: Object.freeze({ ...context.policy }),
    ...(context.eligibleMethods ? { eligibleMethods: Object.freeze([...context.eligibleMethods]) } : {}) }) : undefined;
  hint = owner?.uid === uid ? { owner, topicId: r.topicId, methodId: r.methodId, objectiveId: r.objectiveId ?? "", expires: at + 600_000,
    ...(decisionContext ? { decisionContext } : {}) } : null;
}
export function readIndividualStudyHandoff(owner: Owner | null, search: string, at = Date.now()) {
  const p = new URLSearchParams(search), topic = p.get("economics"), method = p.get("studyMethod"), objective = p.get("studyObjective");
  if (!owner) return null;
  if (!hint || hint.owner !== owner || at >= hint.expires || at < hint.expires - 600_000) { hint = null; return null; }
  if (["economics", "studyMethod", "studyObjective"].some(k => p.getAll(k).length !== 1) || !topic || !method || !isTrainingMethodId(method) ||
    !economicsCoverageManifest.some(t => t.id === topic && t.status === "playable") || economicsMethodGap(method, topic) ||
    hint.topicId !== topic || hint.methodId !== method || hint.objectiveId !== objective) return null;
  return { topicId: topic, methodId: method, objectiveId: objective, expiresAt: hint.expires,
    ...(hint.decisionContext ? { decisionContext: hint.decisionContext } : {}) };
}
