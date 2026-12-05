import { buildEconomicsObjectiveHistory } from "./objectiveHistory";
import { classifyEconomicsQuestion, economicsPillarCoverage } from "./questionTasks";
import { PILLAR_TAXONOMY_VERSION, LEGACY_PILLAR_TAXONOMY_VERSION, PILLARS } from "./learningPillars";
import type { PillarClassificationVersion } from "./learningPillars";
import type { LearningPillar, TaskClassification } from "./learningPillars";
import type { AcceptedObjectiveSource } from "./studyRecommendations";
import { canonicalEvidence, normalizeEvidenceTimestamp } from "../learningEvidence";
import type { TrainingMethodId } from "../type";

export type QualifiedProgressState = "NOT_ASSESSED" | "PRACTISED" | "DEMONSTRATED_PERFORMANCE" | "FURTHER_EVIDENCE_NEEDED";
export type PillarObservation = Readonly<{
  ownerUid: string; evidenceId: string; sessionId: string; questionId: string; contentSetId: string;
  topicId: string; objectiveIds: readonly string[]; contentVersion: string; task: TaskClassification;
  questionVersion: "v1"; validity: "canonical-validated-client-response";
  role: "scored" | "practice" | "retest"; correct: boolean;
  correctAnswerUnits: 0 | 1; maximumAnswerUnits: 1;
  stage: "baseline-post-study" | "method-lab" | "method-match";
  methodId: TrainingMethodId | null; methodAssociation: "reported-activity-not-causal" | "not-attributed";
  sequence: number; priorMethods: readonly string[];
  acceptance: "accepted-v2" | "server-completed-v1";
  completedAt: string | null; timingAuthority: "client-reported";
  acceptedAt: string | null; acceptanceTiming: "server-receipt-not-study-time";
  studyDurationMs: null; independentAssessment: "not-established";
  baselineBeforeStudy: null; delayedAssessment: null;
  assessmentCounts: { score: number | null; correct: number | null; total: number | null };
  classificationProvenance: "server-derived-sidecar" | "versioned-read-projection-of-accepted-sidecar";
  responseCoverage: "complete" | "partial" | "unavailable";
  observedResponseFormat: "single-choice-four-options" | "unknown";
}>;
const key = (o: PillarObservation) => JSON.stringify([o.sessionId, o.sequence, o.questionId, o.role]);
function describe(observations: readonly PillarObservation[], jointOnly = false) {
  const scored = observations.filter(o => o.role === "scored"), practice = observations.filter(o => o.role !== "scored");
  const correct = scored.filter(o => o.correct).length;
  const state: QualifiedProgressState = !scored.length ? practice.length ? "PRACTISED" : "NOT_ASSESSED"
    : jointOnly || correct < scored.length || scored.some(o => o.responseCoverage !== "complete" || o.task.evidenceScope !== undefined) ? "FURTHER_EVIDENCE_NEEDED" : "DEMONSTRATED_PERFORMANCE";
  return { state, correct: scored.length ? correct : null, total: scored.length || null,
    distinctScoredQuestions: new Set(scored.map(o => o.questionId)).size, practiceResponses: practice.length,
    scoreUnit: "correct-answers-not-new-exam-marks" as const, mastery: "not-established" as const,
    improvement: "not-established" as const, retention: "not-established" as const,
    limitations: ["reported-answers-not-proctored", "limited-question-coverage", "no-causal-method-inference",
      ...new Set(observations.flatMap(o => o.task.evidenceLimitations ?? [])),
      ...(jointOnly ? ["joint-question-does-not-isolate-this-objective"] : []),
      ...(new Set(scored.map(o => o.questionId)).size < scored.length ? ["repeated-questions-not-independent-evidence"] : [])] };
}

/** Pure projection AFTER the existing authenticated/reconciled source reader.
 * It grants no access and never reads drafts/legacy browser reports itself. */
export function buildQualifiedPillarProgress(ownerUid: string, rows: readonly AcceptedObjectiveSource[], projectionVersion: PillarClassificationVersion = PILLAR_TAXONOMY_VERSION) {
  const history = buildEconomicsObjectiveHistory(ownerUid, rows);
  const epochs = new Set<number>(), revisions = new Map<number, string>();
  const sources = new Map<string, { id: string; receipt: Record<string, unknown>; classificationVersion?: PillarClassificationVersion; completedAt: string | null; acceptedAt: string | null; signature: string }>();
  for (const row of rows) {
    const data = row.data as { evidence: { sessionId: string; completedAt: string | null; provenance: { kind: string } }; receipt: Record<string, unknown>;
      objectiveEvidence?: { taskClassificationVersion?: PillarClassificationVersion } };
    if (data.evidence.provenance.kind !== "native") continue;
    const signature = canonicalEvidence(row);
    const previousSource = sources.get(data.evidence.sessionId);
    if (previousSource && previousSource.signature !== signature) throw new Error("Conflicting accepted source envelopes.");
    if (data.receipt.schemaVersion === 2) {
      const revision = data.receipt.acceptedRevision, epoch = data.receipt.lifecycleEpoch;
      if (!Number.isSafeInteger(revision) || Number(revision) < 1 || !Number.isSafeInteger(epoch) || Number(epoch) < 1 ||
        typeof data.receipt.recordedAt !== "string" || normalizeEvidenceTimestamp(data.receipt.recordedAt) !== data.receipt.recordedAt)
        throw new Error("Incomplete V2 acceptance authority metadata.");
      const previous = revisions.get(Number(revision));
      if (previous && previous !== data.evidence.sessionId) throw new Error("Conflicting accepted revision.");
      revisions.set(Number(revision), data.evidence.sessionId); epochs.add(Number(epoch));
    }
    if (data.receipt.recordedAt != null && typeof data.receipt.recordedAt !== "string") throw new Error("Malformed acceptance timestamp.");
    sources.set(data.evidence.sessionId, { id: row.id, receipt: data.receipt, signature, classificationVersion: data.objectiveEvidence?.taskClassificationVersion,
      completedAt: normalizeEvidenceTimestamp(data.evidence.completedAt),
      acceptedAt: typeof data.receipt.recordedAt === "string" ? normalizeEvidenceTimestamp(data.receipt.recordedAt) : null });
  }
  if (epochs.size > 1) throw new Error("Mixed account lifecycle epochs.");
  const observations: PillarObservation[] = [];
  const seen = new Set<string>();
  for (const activity of history.activities) {
    const source = sources.get(activity.sessionId); if (!source) continue;
    const topic = /^ec9708-(\d+)_(\d+)-/.exec(activity.contentSetId);
    if (!topic) throw new Error("Canonical objective activity missing.");
    for (const answer of activity.answers) {
      // Pre-classification records keep the original v1 read projection too.
      // A new policy must not silently change the meaning of historical answers.
      const task = classifyEconomicsQuestion(answer.questionId, "2026-v2-pilot-1", source.classificationVersion ?? LEGACY_PILLAR_TAXONOMY_VERSION);
      const observation: PillarObservation = { ownerUid, evidenceId: source.id, sessionId: activity.sessionId, questionId: answer.questionId,
        contentSetId: activity.contentSetId, topicId: `${topic[1]}.${topic[2]}`, objectiveIds: [...answer.objectiveIds], contentVersion: "2026-v2-pilot-1", task,
        questionVersion: "v1", validity: "canonical-validated-client-response",
        role: answer.role, correct: answer.correct, correctAnswerUnits: answer.correct ? 1 : 0, maximumAnswerUnits: 1,
        stage: activity.stage, methodId: activity.methodId, methodAssociation: activity.methodId ? "reported-activity-not-causal" : "not-attributed",
        sequence: activity.sequence, priorMethods: [...activity.priorMethodsInSession],
        acceptance: source.receipt.schemaVersion === 2 ? "accepted-v2" : "server-completed-v1",
        completedAt: source.completedAt,
        timingAuthority: "client-reported", acceptedAt: source.acceptedAt, acceptanceTiming: "server-receipt-not-study-time",
        studyDurationMs: null, independentAssessment: "not-established", baselineBeforeStudy: null, delayedAssessment: null,
        assessmentCounts: { ...activity.declaredPerformance }, responseCoverage: activity.responseCoverage,
        observedResponseFormat: answer.offeredOptionIds?.length === 4 ? "single-choice-four-options" : "unknown",
        classificationProvenance: source.classificationVersion ? "server-derived-sidecar" : "versioned-read-projection-of-accepted-sidecar" };
      const identity = key(observation); if (seen.has(identity)) continue; seen.add(identity); observations.push(observation);
    }
  }
  observations.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  const coverage = economicsPillarCoverage(projectionVersion);
  const objectives = coverage.objectives.map(o => {
    const specific = observations.filter(a => a.objectiveIds.length === 1 && a.objectiveIds[0] === o.objectiveId);
    const joint = observations.filter(a => a.objectiveIds.length > 1 && a.objectiveIds.includes(o.objectiveId));
    const summary = describe(specific);
    return { objectiveId: o.objectiveId, topicId: o.topicId, label: o.label, ...summary,
      state: !specific.length && joint.some(a => a.role === "scored") ? "FURTHER_EVIDENCE_NEEDED" as const : summary.state,
      jointResponses: joint.length, jointReferences: joint.map(key),
      missingAssessmentPillars: o.missingAssessmentPillars, requirements: o.primaryPillars,
      observationReferences: specific.map(key), exposureOnlyRecords: history.activities.reduce((n, a) => n + a.materialExposureOnly.filter(p => p.objectiveIds.includes(o.objectiveId)).length, 0) };
  });
  const pillars = (Object.keys(PILLARS) as LearningPillar[]).map(pillar => ({ pillar,
    ...describe(observations.filter(o => o.task.primary === pillar)),
    // Secondary pillars deliberately contribute zero additional answer units.
    observationReferences: observations.filter(o => o.task.primary === pillar).map(key) }));
  return { version: projectionVersion, classificationVersions: [...new Set(observations.map(o => o.task.version))].sort(), ownerUid, observations, objectives, pillars,
    scoredResponseCount: observations.filter(o => o.role === "scored").length,
    objectiveContextUnavailableSessions: history.objectiveAssessmentUnavailableSessions,
    authority: "existing-accepted-source-contract-not-independent-origin" as const,
    productionAuthority: "NOT VERIFIED" as const, historyCoverage: history.historyCoverage, outsideStudy: "unknown" as const };
}
export type QualifiedPillarProgress = ReturnType<typeof buildQualifiedPillarProgress>;
