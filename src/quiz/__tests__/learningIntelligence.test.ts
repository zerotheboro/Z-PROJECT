import { describe, expect, it } from "vitest";
import { economicsEvidenceFixture } from "../../../test-support/economicsEvidenceFixtures";
import { validateCompletion } from "../../../backend/trainingCompletionContract";
import { buildQualifiedPillarProgress } from "../economics9708/pillarProgress";
import { recommendEconomicsStudy } from "../economics9708/studyRecommendations";
import { conservativeLearningPolicy, freezeLearningPolicy } from "../economics9708/learningIntelligencePolicy";
import { economicsPillarCoverage } from "../economics9708/questionTasks";
import { PILLAR_TAXONOMY_VERSION, LEGACY_PILLAR_TAXONOMY_VERSION } from "../economics9708/learningPillars";
import type { PillarClassificationVersion } from "../economics9708/learningPillars";
import type { LearningDecisionContext } from "../economics9708/learningIntelligencePolicy";
import { chooseTaskGuidance } from "../economics9708/taskGuidance";
import { requireEconomicsPack } from "../economics9708/packs";
const UID = "local-pillar-owner";
let revision = 0;
function accepted(options: Parameters<typeof economicsEvidenceFixture>[0] = {}, wrong = false, version: PillarClassificationVersion = PILLAR_TAXONOMY_VERSION) {
  const input = economicsEvidenceFixture({ methods: ["one-sentence"], ...options });
  input.economicsResponses!.taskClassificationVersion = version;
  if (wrong) {
    input.economicsResponses!.activities[0].responses[0].answerOptionId = input.economicsResponses!.activities[0].responses[0].answerOptionId.replace("option-0", "option-1");
    const lab = input.methodLab.experiments[0]; lab.correct!--; lab.score = lab.correct! / lab.total!;
    input.methodMatch.methods[0].firstScore = lab.score;
  }
  const result = validateCompletion(UID, input, "2026-11-05T10:00:00.000Z"), id = `session-${input.sessionId}`;
  return { id, data: { evidence: result.evidence, objectiveEvidence: result.objectiveEvidence, requestHash: result.requestHash,
    receipt: { schemaVersion: 2, status: "accepted", evidenceId: id, sessionId: input.sessionId, mode: input.mode,
      requestHash: result.requestHash, recordedAt: "2026-11-05T10:00:00.000Z", acceptedRevision: ++revision, lifecycleEpoch: 1 } } };
}
function decision(objectiveId: string, source: LearningDecisionContext["source"] = "authorized-local-accepted"): LearningDecisionContext {
  return { policy: freezeLearningPolicy(), source, objectiveId };
}
function recommended(topic: string, rows: ReturnType<typeof accepted>[], context: LearningDecisionContext) {
  const result = recommendEconomicsStudy(UID, topic, rows, context);
  expect(result.status).toBe("recommended");
  if (result.status !== "recommended") throw new Error(JSON.stringify(result));
  return result.recommendation;
}
describe("qualified objective and pillar progress", () => {
  it("represents missing evidence honestly and counts every response once across primary pillars", () => {
    const empty = buildQualifiedPillarProgress(UID, []);
    expect(empty.objectives).toHaveLength(43); expect(empty.pillars.every(p => p.state === "NOT_ASSESSED" && p.total === null)).toBe(true);
    const row = accepted(), progress = buildQualifiedPillarProgress(UID, [row, row]);
    expect(progress.scoredResponseCount).toBe(row.data.objectiveEvidence!.activities.flatMap(a => a.answers.filter(q => q.role === "scored")).length);
    expect(progress.pillars.reduce((n, p) => n + (p.total ?? 0), 0)).toBe(progress.scoredResponseCount);
    expect(progress.observations.every(o => o.baselineBeforeStudy === null && o.studyDurationMs === null && o.independentAssessment === "not-established")).toBe(true);
    expect(progress.objectives.find(o => o.objectiveId === "ec9708-objective-1.5.4")!.state).toBe("DEMONSTRATED_PERFORMANCE");
    expect(progress.objectives.every(o => o.mastery === "not-established" && o.improvement === "not-established")).toBe(true);
    expect(() => buildQualifiedPillarProgress("other-owner", [row])).toThrow();
  });
  it("separates formative practice, joint-objective questions and recorded difficulties", () => {
    const row = accepted({}, true), progress = buildQualifiedPillarProgress(UID, [row]);
    expect(progress.objectives.find(o => o.objectiveId === "ec9708-objective-1.5.4")!.state).toBe("FURTHER_EVIDENCE_NEEDED");
    const joint = buildQualifiedPillarProgress(UID, [accepted({ topic: "2.2" })]);
    expect(joint.objectives.find(o => o.objectiveId === "ec9708-objective-2.2.2")!.jointResponses).toBeGreaterThan(0);
    expect(joint.objectives.find(o => o.objectiveId === "ec9708-objective-2.2.2")!.total).toBeNull();
    const request = economicsEvidenceFixture({ methods: ["leitner-system"] });
    request.economicsResponses!.activities.forEach(a => { a.responses = a.responses.filter(q => q.role !== "scored"); });
    const v = validateCompletion(UID, request, "2026-11-05T10:00:00.000Z"), id = `session-${request.sessionId}`;
    const practice = buildQualifiedPillarProgress(UID, [{ id, data: { evidence: v.evidence, objectiveEvidence: v.objectiveEvidence, requestHash: v.requestHash,
      receipt: { schemaVersion: 2, status: "accepted", evidenceId: id, sessionId: request.sessionId, mode: request.mode, requestHash: v.requestHash,
        acceptedRevision: 1, lifecycleEpoch: 1, recordedAt: "2026-11-05T10:00:00.000Z" } } }]);
    expect(practice.pillars.some(p => p.state === "PRACTISED")).toBe(true); expect(practice.scoredResponseCount).toBe(0);
  });
  it("rejects incomplete acceptance metadata, conflicting revisions and mixed lifecycle epochs", () => {
    const a = accepted({ sessionId: "epoch-pillar-a" }), b = accepted({ sessionId: "epoch-pillar-b" });
    b.data.receipt.lifecycleEpoch = 2;
    expect(() => buildQualifiedPillarProgress(UID, [a, b])).toThrow(/lifecycle/);
    b.data.receipt.lifecycleEpoch = 1; b.data.receipt.acceptedRevision = a.data.receipt.acceptedRevision;
    expect(() => buildQualifiedPillarProgress(UID, [a, b])).toThrow(/revision/);
    b.data.receipt.acceptedRevision = 0;
    expect(() => buildQualifiedPillarProgress(UID, [b])).toThrow(/acceptance/);
    b.data.receipt.acceptedRevision = a.data.receipt.acceptedRevision + 1; b.data.receipt.recordedAt = "not-a-date";
    expect(() => buildQualifiedPillarProgress(UID, [b])).toThrow(/Timestamp/);
  });
  it("projects historical server sidecars explicitly without rewriting records, and excludes unknown offered formats from transfer", () => {
    const input = economicsEvidenceFixture({ methods: ["one-sentence"] });
    input.economicsResponses!.activities.forEach(a => a.responses.forEach(r => { r.offeredOptionIds = null; }));
    const v = validateCompletion(UID, input, "2026-11-05T10:00:00.000Z"), row = accepted();
    Object.assign(row.data, { evidence: v.evidence, objectiveEvidence: v.objectiveEvidence, requestHash: v.requestHash });
    Object.assign(row.data.receipt, { requestHash: v.requestHash });
    const unchanged = structuredClone(row);
    const progress = buildQualifiedPillarProgress(UID, [row]);
    expect(progress.observations.every(o => o.classificationProvenance === "versioned-read-projection-of-accepted-sidecar")).toBe(true);
    const r = recommended("2.5", [row], decision("ec9708-objective-2.5.1"));
    expect(r.intelligence!.crossTopic.influence).toBe("none");
    expect(r.intelligence!.crossTopic.observations.some(o => o.reasons.includes("offered-response-format-not-recorded"))).toBe(true);
    expect(row).toEqual(unchanged);
  });
});
describe("deterministic six-pillar method choice and cross-topic policy", () => {
  it("preserves frozen v1 advice and stored task labels, while excluding mixed-version exploratory transfer", () => {
    const row = accepted({}, false, LEGACY_PILLAR_TAXONOMY_VERSION), before = structuredClone(row);
    const progress = buildQualifiedPillarProgress(UID, [row]);
    expect(progress.observations.every(o => o.task.version === LEGACY_PILLAR_TAXONOMY_VERSION && o.classificationProvenance === "server-derived-sidecar")).toBe(true);
    const current = recommended("2.5", [row], decision("ec9708-objective-2.5.1"));
    expect(current.intelligence!.crossTopic.influence).toBe("none");
    expect(current.intelligence!.crossTopic.observations.some(o => o.reasons.includes("different-classification-version-no-silent-transfer"))).toBe(true);
    const frozen = recommended("2.5", [row], { ...decision("ec9708-objective-2.5.1"), policy: { ...freezeLearningPolicy(), taxonomy: LEGACY_PILLAR_TAXONOMY_VERSION } });
    expect(frozen.methodId).toBe("one-sentence"); expect(frozen.intelligence!.task.version).toBe(LEGACY_PILLAR_TAXONOMY_VERSION);
    expect(row).toEqual(before);
  });
  it("new student: actual calculation tasks produce eligible task-based advice without invented history", () => {
    const r = recommended("2.2", [], decision("ec9708-objective-2.2.2", "curriculum-only"));
    expect(r.methodId).toBe("divide-steps"); expect(r.intelligence!.task.primary).toBe("CALCULATE");
    expect(r.intelligence).toMatchObject({ personalEvidenceStatus: "curriculum-only", learningStage: "INSUFFICIENT_INFORMATION",
      comparativeSelection: "gated-no-reviewed-cross-topic-comparisons", objectiveProgress: { state: "NOT_ASSESSED" } });
    expect(r.intelligence!.usedEvidenceReferences).toEqual([]);
  });
  it("same-topic accepted answers update qualified progress without a mastery or method-effectiveness threshold", () => {
    const r = recommended("1.5", [accepted()], decision("ec9708-objective-1.5.4"));
    expect(r.intelligence!.objectiveProgress.state).toBe("DEMONSTRATED_PERFORMANCE");
    expect(r.intelligence!.personalEvidenceStatus).toBe("accepted-recorded-task-performance");
    expect(r.intelligence!.objectiveProgress.mastery).toBe("not-established");
    expect(r.intelligence!.crossTopic.checked).toBe(0);
  });
  it("related PPC to surplus-diagram tasks can change an equal-fit exploratory suggestion, with exact references and rule", () => {
    const context = decision("ec9708-objective-2.5.1");
    const before = recommended("2.5", [], context), row = accepted();
    const after = recommended("2.5", [row], context);
    expect(before.methodId).toBe("feynman"); expect(after.methodId).toBe("one-sentence");
    expect(after.intelligence!.task.primary).toBe("INTERPRET");
    expect(after.intelligence!.crossTopic).toMatchObject({ influence: "exploratory-familiar-method", changedMethod: true });
    expect(after.intelligence!.crossTopic.reasons).toContain("eligible-related-recorded-success-exploratory-tiebreak");
    expect(after.intelligence!.crossTopic.observations.some(o => o.classification === "RELATED_TASK" && o.evidenceId === row.id)).toBe(true);
    expect(after.intelligence!.usedEvidenceReferences[0].evidenceId).toBe(row.id);
    expect(after.intelligence!.explanation).toMatch(/not evidence that the method is better/);
  });
  it("identifies related PPC/demand diagrams without overriding the existing target-material eligibility gate", () => {
    const r = recommended("2.1", [accepted()], decision("ec9708-objective-2.1.5"));
    expect(r.methodId).toBe("feynman"); expect(r.intelligence!.crossTopic.related).toBeGreaterThan(0);
    expect(r.intelligence!.crossTopic.influence).toBe("none");
    expect(r.intelligence!.crossTopic.reasons).toContain("related-method-not-eligible-for-target-material");
  });
  it("does not use a same-pillar tie-break when another method's actual question requires a different operation", () => {
    const progress = buildQualifiedPillarProgress(UID, [accepted()]), pack = requireEconomicsPack("2.5");
    const selected = chooseTaskGuidance([
      { method: "feynman" as const, q: pack.lab[0] },
      { method: "one-sentence" as const, q: pack.lab[7] }
    ], "ec9708-objective-2.5.1", "2.5", decision("ec9708-objective-2.5.1"), progress)!;
    expect(selected.choice.method).toBe("feynman");
    expect(selected.advice.crossTopic.influence).toBe("none");
    expect(selected.advice.crossTopic.reasons).toContain("alternative-assesses-different-task-no-transfer-tiebreak");
  });
  it("incomparable high performance cannot transfer into a calculation recommendation", () => {
    const r = recommended("2.3", [accepted()], decision("ec9708-objective-2.3.2"));
    expect(r.methodId).toBe("divide-steps"); expect(r.intelligence!.crossTopic.related).toBe(0);
    expect(r.intelligence!.crossTopic.reasons).toContain("no-compatible-cross-topic-task");
    expect(r.intelligence!.crossTopic.influence).toBe("none");
  });
  it("contradictory related observations do not fabricate a personal winner; duplicates remain single observations", () => {
    const good = accepted({ sessionId: "pillar-good-001" }), bad = accepted({ sessionId: "pillar-bad-001" }, true);
    const r = recommended("2.5", [good, good, bad], decision("ec9708-objective-2.5.1"));
    expect(r.methodId).toBe("feynman"); expect(r.intelligence!.crossTopic.influence).toBe("none");
    expect(r.intelligence!.crossTopic.reasons).toContain("contradictory-related-performance-no-personal-winner");
    expect(recommended("2.5", [good], decision("ec9708-objective-2.5.1"))).toEqual(recommended("2.5", [good, good], decision("ec9708-objective-2.5.1")));
  });
  it("honours eligibility restrictions, synthetic labels, frozen research policy and stable output ordering", () => {
    const row = accepted(), context = decision("ec9708-objective-2.1.5");
    expect(recommended("2.1", [row], { ...context, eligibleMethods: ["feynman"] }).methodId).toBe("feynman");
    const frozen = recommended("2.1", [row], { ...context, policy: freezeLearningPolicy(true) });
    expect(frozen.methodId).toBe("feynman"); expect(frozen.intelligence!.crossTopic.reasons).toContain("research-policy-frozen-transfer-disabled");
    expect(recommended("2.1", [row], { ...context, source: "synthetic-published-generation" }).intelligence!.limitations).toContain("synthetic-generation-not-real-student-progress");
    expect(recommendEconomicsStudy(UID, "2.1", [row], { ...context, source: "curriculum-only" }).status).toBe("insufficient-evidence");
    expect(recommendEconomicsStudy("other", "2.1", [row], context).status).toBe("insufficient-evidence");
    expect(recommendEconomicsStudy(UID, "2.1", [row], { ...context, eligibleMethods: ["derive-basics"] }).status).toBe("insufficient-evidence");
    const unknown = recommended("2.5", [row], { ...decision("ec9708-objective-2.5.1"), policy: conservativeLearningPolicy() });
    expect(unknown.intelligence!.crossTopic.influence).toBe("none");
    expect(unknown.intelligence!.crossTopic.reasons).toContain("research-participation-unknown-transfer-disabled");
    const pin = freezeLearningPolicy(true); expect(Object.isFrozen(pin)).toBe(true);
    expect(recommendEconomicsStudy(UID, "2.5", [row], { ...context, policy: { ...pin, crossTopic: "related-exploration" } }).status).toBe("insufficient-evidence");
  });
  it("offers a reviewed eligible question/method action or an explicit safe gap for every canonical objective", () => {
    for (const objective of economicsPillarCoverage().objectives) {
      const r = recommendEconomicsStudy(UID, objective.topicId, [], { policy: conservativeLearningPolicy(), source: "curriculum-only", objectiveId: objective.objectiveId });
      if (r.status === "recommended") {
        expect(r.recommendation.objectiveId).toBe(objective.objectiveId);
        expect(objective.questionIds).toContain(r.recommendation.intelligence!.questionId);
      } else expect(r.reason).toBe("no-compatible-content");
    }
  });
});
