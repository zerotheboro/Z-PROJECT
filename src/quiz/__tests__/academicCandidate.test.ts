import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { economicsPacks } from "../economics9708/packs";
import { classifyEconomicsQuestion, assessedQuestionObjectives, economicsPillarCoverage } from "../economics9708/questionTasks";
import { LOCAL_ACADEMIC_CORRECTIONS, LOCAL_ACADEMIC_RESTRICTIONS } from "../economics9708/academicCandidate";
import { LEGACY_PILLAR_TAXONOMY_VERSION as V1, PILLAR_TAXONOMY_VERSION as V2, LOCAL_ACADEMIC_TAXONOMY_VERSION as V3, assertTaskClassification } from "../economics9708/learningPillars";
import type { PillarClassificationVersion } from "../economics9708/learningPillars";
import { validateCompletion } from "../../../backend/trainingCompletionContract";
import { economicsEvidenceFixture } from "../../../test-support/economicsEvidenceFixtures";
import { buildEconomicsObjectiveHistory } from "../economics9708/objectiveHistory";
import { buildQualifiedPillarProgress } from "../economics9708/pillarProgress";
import { compareLearningTasks, conservativeLearningPolicy } from "../economics9708/learningIntelligencePolicy";
import { recommendEconomicsStudy } from "../economics9708/studyRecommendations";
import { localLearningClassificationVersion } from "../../services/learningIntelligenceConfig";

const bank = economicsPacks.flatMap(p => [...p.baselineMemory, ...p.baselineUnderstanding, ...p.lab, ...p.verification]);
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const review = JSON.parse(readFileSync("review/EDULIENCE_ACADEMIC_REVIEW_DECISIONS.json", "utf8"));
const drafts = JSON.parse(readFileSync("review/LOCAL_ACADEMIC_QUESTION_DRAFTS.json", "utf8"));
const task = (id: string, version: PillarClassificationVersion = V3) => classifyEconomicsQuestion(id, "2026-v2-pilot-1", version);
function accepted(topic: string, version: PillarClassificationVersion) {
  const request = economicsEvidenceFixture({ topic, methods: ["active-recall", "feynman", "cornell"] });
  request.economicsResponses!.taskClassificationVersion = version;
  const v = validateCompletion("candidate-owner", request, "2026-11-05T10:00:00.000Z"), id = "session-" + request.sessionId;
  return { request, v, row: { id, data: { evidence: v.evidence, objectiveEvidence: v.objectiveEvidence, requestHash: v.requestHash,
    receipt: { schemaVersion: 2, status: "accepted", evidenceId: id, sessionId: request.sessionId, mode: request.mode, requestHash: v.requestHash,
      recordedAt: "2026-11-05T10:00:00.000Z", lifecycleEpoch: 1, acceptedRevision: 1 } } } };
}
describe("local academic candidate, not human approval", () => {
  it("preserves every v1/v2 task/objective mapping and the entire original question bank", () => {
    expect(hash(economicsPacks)).toBe("9a51db05abba373ec8482905c9e980d08c2809cc3649ba6d3c5350d1b77db7a2");
    for (const [version, expected] of [[V1, "c55e78a64fd99e0476759944f06418e335708a7721b4cc8a103f28acbc21fd39"], [V2, "c48d8b51cff3142c27e650832e9c7f890a17aef14df93519124a6322b43cf98c"]] as const)
      expect(hash(bank.map(q => ({ id: q.id, task: task(q.id, version), objectives: assessedQuestionObjectives(q, version) })))).toBe(expected);
  });
  it("implements all 29 checked aiReview metadata recommendations and the two retained items, not old proposals", () => {
    expect(Object.keys(LOCAL_ACADEMIC_CORRECTIONS)).toHaveLength(29);
    expect(review.questionReviews).toHaveLength(35);
    for (const r of review.questionReviews) {
      const q = bank.find(q => q.id === r.questionId)!;
      expect(q).toMatchObject({ question: r.question, options: r.options, correct: r.correctAnswer });
      expect(r.decision.status).toBe("PENDING_HUMAN_REVIEW");
      const current = task(q.id);
      if (r.aiReview.disposition !== "NEEDS_CONTENT_REVISION") {
        expect(current).toMatchObject(r.aiReview.recommendedClassification);
        expect(assessedQuestionObjectives(q, V3)).toEqual(r.aiReview.recommendedObjectiveIds);
      }
      expect(current.evidenceLimitations?.length).toBeGreaterThan(0);
      expect(() => assertTaskClassification(current)).not.toThrow();
    }
    // The future clarified PPC task must not be applied to the defective old stem.
    const { version: _version, evidenceScope: _scope, evidenceLimitations: _limits, ...candidate } = task("ec9708-1.5-lab-7-v1");
    const { version: _oldVersion, ...old } = task("ec9708-1.5-lab-7-v1", V2);
    expect(candidate).toEqual(old);
  });
  it("reassigns all 11 single-surplus calculations without changing keys or creating surplus-change arithmetic coverage", () => {
    const ids = Object.keys(LOCAL_ACADEMIC_CORRECTIONS).filter(id => id.startsWith("ec9708-2.5") && task(id).primary === "CALCULATE");
    expect(ids).toHaveLength(11);
    for (const id of ids) {
      const q = bank.find(q => q.id === id)!;
      expect(assessedQuestionObjectives(q, V2)).toContain("ec9708-objective-2.5.3");
      expect(assessedQuestionObjectives(q, V3)).toEqual([q.question.includes("consumer") ? "ec9708-objective-2.5.1" : "ec9708-objective-2.5.2"]);
    }
    const coverage = economicsPillarCoverage(V3);
    expect(coverage.orphanQuestionIds).toEqual([]);
    const changes = coverage.objectives.find(o => o.objectiveId === "ec9708-objective-2.5.3")!;
    expect(changes.assessedPrimaryPillars).not.toContain("CALCULATE");
    expect(changes.assessedPrimaryPillars).toContain("APPLY");
  });
  it("keeps all four replacements and the confirmed PED-expenditure gap draft outside every runtime pool", () => {
    expect(drafts.replacements).toHaveLength(4); expect(drafts.newContent).toHaveLength(1);
    for (const d of [...drafts.replacements, ...drafts.newContent]) {
      expect(d.status).toBe("DRAFT_PENDING_HUMAN_REVIEW"); expect(d.activated).toBe(false);
      expect(d.options).toHaveLength(4); expect(new Set(d.options).size).toBe(4);
      expect(d.options.filter((o: string) => o === d.correctAnswer)).toHaveLength(1);
      expect(bank.some(q => q.id === d.questionId)).toBe(false);
      expect(() => task(d.questionId)).toThrow();
    }
    expect(drafts.replacements.map((d: { correctAnswer: string }) => d.correctAnswer)).toEqual(["-0.40", "-0.50", "0.25", "Equipment production forgone"]);
    expect(-4 / 10).toBe(-0.4); expect(-3 / 6).toBe(-0.5); expect(3 / 12).toBe(0.25);
    expect(drafts.replacements[3].question).toContain("only food and equipment");
  });
  it("keeps the original inactive packet and answer keys, while documenting each revised distractor", () => {
    const archived = readFileSync("review/LOCAL_ACADEMIC_QUESTION_DRAFTS_REVISION_1.json");
    expect(createHash("sha256").update(archived).digest("hex")).toBe("c31893d21f7b846202e7ca92ef7f74e54a1d81291dbe3904da77d0b155a632f1");
    const previous = JSON.parse(archived.toString("utf8"));
    expect(drafts.draftRevision).toBe(2);
    expect(drafts.ownerDecision.status).toBe("CONDITIONALLY_APPROVED_FOR_LOCAL_TESTING_ONLY");
    expect(drafts.ownerDecision.independentHumanAcademicCertification).toBe(false);
    const older = [...previous.replacements, ...previous.newContent];
    for (const d of [...drafts.replacements, ...drafts.newContent]) {
      expect(d.supersedesDraftQuestionId).not.toBe(d.questionId);
      expect(older.find(o => o.questionId === d.supersedesDraftQuestionId)?.correctAnswer).toBe(d.correctAnswer);
      expect(d.distractorReview.map((r: { option: string }) => r.option).sort()).toEqual(d.options.filter((o: string) => o !== d.correctAnswer).sort());
      expect(d.distractorReview.every((r: { hypothesizedError: string }) => r.hypothesizedError.length > 30)).toBe(true);
    }
    expect(drafts.replacements[0].options).toEqual(["-0.04", "-0.40", "-2.50", "-0.14"]);
    expect(drafts.replacements[1].options).toEqual(["-0.09", "-0.03", "-0.50", "-2.00"]);
    expect(drafts.replacements[2].options).toEqual(["0.03", "4.00", "0.75", "0.25"]);
    for (const d of drafts.replacements.slice(0, 3)) {
      const numbers = d.options.map(Number), correct = Number(d.correctAnswer);
      expect(numbers.filter((n: number) => Math.sign(n) === Math.sign(correct))).toHaveLength(4);
      expect(numbers.filter((n: number) => Math.abs(n) < 1)).toHaveLength(3); // Size/sign cannot uniquely identify the key.
    }
    const ped = drafts.newContent[0];
    expect(ped.options.filter((o: string) => o.startsWith("It rises"))).toHaveLength(2);
    expect(ped.independentlyConstructedReasoning).toBe(false);
    expect(ped.independentSecondaryMarks).toBe(0);
    expect(ped.assessmentClaim).toContain("not independently constructed reasoning");
  });
  it("requires a separate development/loopback candidate opt-in and keeps the default v2", () => {
    const env = { DEV: true, PROD: false, VITE_LEARNING_INTELLIGENCE: "six-pillars-local", VITE_LEARNING_INTELLIGENCE_CLASSIFICATION: "academic-candidate-3" };
    expect(localLearningClassificationVersion(env, "127.0.0.1")).toBe(V3);
    expect(localLearningClassificationVersion({ ...env, DEV: false, PROD: true }, "localhost")).toBe(V2);
    expect(localLearningClassificationVersion(env, "edulience.example")).toBe(V2);
    expect(localLearningClassificationVersion({ ...env, VITE_LEARNING_INTELLIGENCE_CLASSIFICATION: "" }, "localhost")).toBe(V2);
    expect(conservativeLearningPolicy().taxonomy).toBe(V2);
  });
  it.each([V1, V2, V3])("replays %s under its recorded pin with original scores and duplicate suppression", version => {
    const { v, request, row } = accepted("2.5", version), before = structuredClone(row);
    const unclassified = structuredClone(request); delete unclassified.economicsResponses!.taskClassificationVersion;
    expect(v.evidence).toEqual(validateCompletion("candidate-owner", unclassified, "2026-11-05T10:00:00.000Z").evidence);
    expect(buildEconomicsObjectiveHistory("candidate-owner", [row, row]).sessions).toBe(1);
    const progress = buildQualifiedPillarProgress("candidate-owner", [row], V3);
    expect(progress.classificationVersions).toEqual([version]);
    expect(progress.observations.every(o => o.task.version === version)).toBe(true);
    expect(row).toEqual(before);
    expect(() => buildQualifiedPillarProgress("other-owner", [row], V3)).toThrow();
    row.data.objectiveEvidence!.activities[0].answers[0].task = { ...row.data.objectiveEvidence!.activities[0].answers[0].task!, primary: "APPLY" };
    expect(() => buildEconomicsObjectiveHistory("candidate-owner", [row])).toThrow();
  });
  it.each([["2.2", "ec9708-2.2-lab-8-v1"], ["1.6", "ec9708-1.6-verification-1-v1"]])("enforces the retained %s limitation without extra marks or a transfer claim", (topic, id) => {
    const { row } = accepted(topic, V3), progress = buildQualifiedPillarProgress("candidate-owner", [row], V3);
    const o = progress.observations.find(o => o.questionId === id)!;
    expect(o).toBeDefined(); expect(o.task.evidenceScope).toBe("limited-question");
    expect(compareLearningTasks(o.task, o).classification).toBe("NOT_COMPARABLE");
    const pillar = progress.pillars.find(p => p.pillar === o.task.primary)!;
    expect(pillar.state).toBe("FURTHER_EVIDENCE_NEEDED");
    expect(pillar.limitations).toContain(LOCAL_ACADEMIC_RESTRICTIONS[id].limitation);
    expect(progress.pillars.reduce((n, p) => n + (p.total ?? 0), 0)).toBe(progress.scoredResponseCount);
  });
  it("uses the candidate objective associations in recommendations rather than stale broad source coverage", () => {
    const r = recommendEconomicsStudy("candidate-owner", "2.5", [], { policy: { ...conservativeLearningPolicy(), taxonomy: V3 }, source: "curriculum-only", objectiveId: "ec9708-objective-2.5.3" });
    expect(r.status).toBe("recommended"); if (r.status !== "recommended") throw new Error("Missing safe qualitative guidance");
    const i = r.recommendation.intelligence!;
    expect(i.task.version).toBe(V3); expect(i.task.primary).not.toBe("CALCULATE");
    expect(assessedQuestionObjectives(bank.find(q => q.id === i.questionId)!, V3)).toContain("ec9708-objective-2.5.3");
    expect(i.task.evidenceScope).toBeUndefined(); expect(i.usedEvidenceReferences).toEqual([]);
  });
  it("keeps PED-expenditure arithmetic as limited evidence instead of pretending it assesses the missing relationship", () => {
    const qs = bank.filter(q => q.coverage.includes("2.2.7"));
    expect(qs).toHaveLength(5);
    for (const q of qs) expect(task(q.id)).toMatchObject({ primary: "CALCULATE", evidenceScope: "limited-question" });
    const r = recommendEconomicsStudy("candidate-owner", "2.2", [], { policy: { ...conservativeLearningPolicy(), taxonomy: V3 }, source: "curriculum-only", objectiveId: "ec9708-objective-2.2.7" });
    expect(r).toMatchObject({ status: "insufficient-evidence", reason: "no-compatible-content" });
  });
  it("does not use restricted accepted responses to promote the recommendation's personal evidence basis", () => {
    const { row } = accepted("2.2", V3), before = structuredClone(row);
    const r = recommendEconomicsStudy("candidate-owner", "2.2", [row], { policy: { ...conservativeLearningPolicy(), taxonomy: V3 }, source: "authorized-local-accepted", objectiveId: "ec9708-objective-2.2.3" });
    expect(r.status).toBe("recommended"); if (r.status !== "recommended") throw new Error("Missing safe remaining task");
    expect(r.recommendation.evidenceReferences.every(ref => !LOCAL_ACADEMIC_RESTRICTIONS[ref.questionId])).toBe(true);
    expect(r.recommendation.intelligence!.task.evidenceScope).toBeUndefined();
    expect(row).toEqual(before);
  });
});
