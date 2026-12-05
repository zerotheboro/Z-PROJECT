import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { economicsPacks } from "../economics9708/packs";
import { classifyEconomicsQuestion, economicsPillarCoverage, assessedQuestionObjectives } from "../economics9708/questionTasks";
import { CONTENT_PILLAR_BRIDGE, PILLARS, PILLAR_TAXONOMY_VERSION, LEGACY_PILLAR_TAXONOMY_VERSION } from "../economics9708/learningPillars";
import { validateCompletion } from "../../../backend/trainingCompletionContract";
import { economicsEvidenceFixture } from "../../../test-support/economicsEvidenceFixtures";
import { buildEconomicsObjectiveHistory } from "../economics9708/objectiveHistory";

describe("canonical six-pillar content review", () => {
  it("covers all 43 stable objectives and all 432 existing questions with one primary operation each", () => {
    const report = economicsPillarCoverage();
    expect(report.objectives).toHaveLength(43); expect(report.questionCount).toBe(432); expect(report.orphanQuestionIds).toEqual([]);
    const unique = new Set(report.objectives.flatMap(o => o.questions.map(q => q.questionId)));
    expect(unique.size).toBe(432);
    for (const o of report.objectives) for (const q of o.questions) {
      expect(Object.keys(PILLARS)).toContain(q.task.primary); expect(q.task.secondary).not.toContain(q.task.primary);
      expect(q.objectiveIds).toContain(o.objectiveId); expect(q.task.version).toBe(PILLAR_TAXONOMY_VERSION);
    }
    expect(report.objectives.some(o => o.missingAssessmentPillars.length > 0)).toBe(true);
  });
  it("keeps the complete pre-change catalog, wording, keys, options, diagrams and topic source data byte-equivalent", () => {
    expect(createHash("sha256").update(JSON.stringify(economicsPacks)).digest("hex")).toBe("9a51db05abba373ec8482905c9e980d08c2809cc3649ba6d3c5350d1b77db7a2");
  });
  it("classifies operations rather than formula, diagram, stage or scenario keywords", () => {
    const task = (id: string) => classifyEconomicsQuestion(id, "2026-v2-pilot-1");
    expect(task("ec9708-2.3-memory-2-v1").primary).toBe("REMEMBER");
    expect(task("ec9708-2.3-lab-1-v1").primary).toBe("CALCULATE");
    expect(task("ec9708-1.5-lab-1-v1").primary).toBe("INTERPRET");
    expect(task("ec9708-1.5-lab-5-v1")).toMatchObject({ primary: "UNDERSTAND", secondary: ["INTERPRET"] });
    expect(task("ec9708-2.1-verification-4-v1").primary).toBe("APPLY");
    expect(task("ec9708-1.3-lab-1-v1").primary).toBe("UNDERSTAND");
    expect(task("ec9708-1.4-lab-16-v1").comparisonSubskill).toBe("compare");
    expect(task("ec9708-1.4-lab-22-v1").comparisonSubskill).toBe("evaluate");
    expect(CONTENT_PILLAR_BRIDGE.formula).toEqual(["REMEMBER"]);
  });
  it("rejects orphan identities and stale versions, and returns mutation-isolated annotations", () => {
    expect(() => classifyEconomicsQuestion("invented", "2026-v2-pilot-1")).toThrow();
    expect(() => classifyEconomicsQuestion("ec9708-1.5-lab-1-v1", "stale")).toThrow();
    const first = classifyEconomicsQuestion("ec9708-1.5-lab-1-v1", "2026-v2-pilot-1");
    expect(first.secondary).not.toBe(classifyEconomicsQuestion("ec9708-1.5-lab-1-v1", "2026-v2-pilot-1").secondary);
  });
  it("corrects assessed operations explicitly in v2 while preserving v1 classifications and objective links", () => {
    for (const id of ["ec9708-1.6-verification-8-v1", "ec9708-2.3-lab-19-v1"]) {
      expect(classifyEconomicsQuestion(id, "2026-v2-pilot-1").primary).toBe("REMEMBER");
      expect(classifyEconomicsQuestion(id, "2026-v2-pilot-1", LEGACY_PILLAR_TAXONOMY_VERSION)).toMatchObject({ primary: "COMPARE_EVALUATE", comparisonSubskill: "compare" });
    }
    expect(classifyEconomicsQuestion("ec9708-1.6-verification-15-v1", "2026-v2-pilot-1")).toMatchObject({ primary: "APPLY", comparisonSubskill: null });
    expect(classifyEconomicsQuestion("ec9708-1.6-verification-15-v1", "2026-v2-pilot-1", LEGACY_PILLAR_TAXONOMY_VERSION).comparisonSubskill).toBe("evaluate");
    for (const id of ["ec9708-2.2-lab-2-v1", "ec9708-2.2-verification-2-v1", "ec9708-2.2-verification-10-v1", "ec9708-2.3-lab-12-v1"]) {
      expect(classifyEconomicsQuestion(id, "2026-v2-pilot-1")).toMatchObject({ primary: "CALCULATE", secondary: ["REMEMBER", "INTERPRET"] });
      expect(classifyEconomicsQuestion(id, "2026-v2-pilot-1", LEGACY_PILLAR_TAXONOMY_VERSION).secondary).toEqual(["REMEMBER"]);
    }
    const questions = economicsPacks.flatMap(p => [...p.lab, ...p.verification]);
    for (const [id, objective] of [["ec9708-1.6-verification-6-v1", "1.6.4"], ["ec9708-2.2-lab-9-v1", "2.2.6"], ["ec9708-2.2-lab-18-v1", "2.2.6"]]) {
      const q = questions.find(q => q.id === id)!;
      expect(assessedQuestionObjectives(q, PILLAR_TAXONOMY_VERSION)).not.toContain(`ec9708-objective-${objective}`);
      expect(assessedQuestionObjectives(q, LEGACY_PILLAR_TAXONOMY_VERSION)).toContain(`ec9708-objective-${objective}`);
    }
  });
});
describe("server-derived task evidence, preserving original completion contracts", () => {
  it("derives corrected objective associations through real completed forms, preserving the original v1 sidecar meaning", () => {
    for (const request of [
      economicsEvidenceFixture({ topic: "1.6", methods: ["active-recall", "feynman"] }),
      economicsEvidenceFixture({ topic: "2.2", mode: "auto", methods: ["interleaving", "active-recall", "cornell", "feynman"] })
    ]) {
      request.economicsResponses!.taskClassificationVersion = LEGACY_PILLAR_TAXONOMY_VERSION;
      const legacy = validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z");
      request.economicsResponses!.taskClassificationVersion = PILLAR_TAXONOMY_VERSION;
      const current = validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z");
      expect(current.evidence).toEqual(legacy.evidence);
      const oldAnswers = legacy.objectiveEvidence!.activities.flatMap(a => a.answers), answers = current.objectiveEvidence!.activities.flatMap(a => a.answers);
      const ids = request.economicsResponses!.topicId === "1.6" ? ["ec9708-1.6-verification-6-v1"] : ["ec9708-2.2-lab-9-v1", "ec9708-2.2-lab-18-v1"];
      const excluded = request.economicsResponses!.topicId === "1.6" ? "ec9708-objective-1.6.4" : "ec9708-objective-2.2.6";
      for (const id of ids) {
        expect(oldAnswers.find(a => a.questionId === id)!.objectiveIds).toContain(excluded);
        expect(answers.find(a => a.questionId === id)!.objectiveIds).not.toContain(excluded);
      }
    }
  });
  it.each([LEGACY_PILLAR_TAXONOMY_VERSION, PILLAR_TAXONOMY_VERSION])("replays accepted %s sidecars under their recorded classification, with no score change", version => {
    const request = economicsEvidenceFixture({ topic: "2.2", methods: ["active-recall"] });
    const plain = validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z");
    request.economicsResponses!.taskClassificationVersion = version;
    const v = validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z");
    const id = "session-" + request.sessionId, row = { id, data: { evidence: v.evidence, objectiveEvidence: v.objectiveEvidence, requestHash: v.requestHash,
      receipt: { schemaVersion: 2, status: "accepted", evidenceId: id, sessionId: request.sessionId, mode: request.mode, requestHash: v.requestHash } } };
    const before = structuredClone(row);
    expect(buildEconomicsObjectiveHistory("pillar-owner", [row]).sessions).toBe(1);
    expect(v.evidence).toEqual(plain.evidence); expect(row).toEqual(before);
    const answer = v.objectiveEvidence!.activities[0].answers.find(a => a.questionId === "ec9708-2.2-lab-2-v1")!;
    expect(answer.task!.version).toBe(version);
    expect(answer.task!.secondary.includes("INTERPRET")).toBe(version === PILLAR_TAXONOMY_VERSION);
  });
  it("stores authoritative classifications only for an explicit version, without changing scores or original evidence", () => {
    const request = economicsEvidenceFixture(), original = validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z");
    request.economicsResponses!.taskClassificationVersion = PILLAR_TAXONOMY_VERSION;
    const classified = validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z");
    expect(classified.evidence).toEqual(original.evidence);
    expect(classified.objectiveEvidence!.activities[0].answers[0].task?.primary).toBe("INTERPRET");
    expect(original.objectiveEvidence).not.toHaveProperty("taskClassificationVersion");
    const row = { id: "session-" + request.sessionId, data: { evidence: classified.evidence, objectiveEvidence: classified.objectiveEvidence,
      requestHash: classified.requestHash, receipt: { schemaVersion: 2, status: "accepted", evidenceId: "session-" + request.sessionId,
        sessionId: request.sessionId, mode: request.mode, requestHash: classified.requestHash } } };
    expect(buildEconomicsObjectiveHistory("pillar-owner", [row, row]).sessions).toBe(1);
    row.data.objectiveEvidence!.activities[0].answers[0].task = { ...row.data.objectiveEvidence!.activities[0].answers[0].task!, primary: "CALCULATE" };
    expect(() => buildEconomicsObjectiveHistory("pillar-owner", [row])).toThrow();
  });
  it("rejects client-created pillars, wrong versions and extra correctness claims before acceptance", () => {
    const request = economicsEvidenceFixture();
    Object.assign(request.economicsResponses!, { taskClassificationVersion: "unreviewed" });
    expect(() => validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z")).toThrow();
    request.economicsResponses!.taskClassificationVersion = PILLAR_TAXONOMY_VERSION;
    Object.assign(request.economicsResponses!.activities[0].responses[0], { task: { primary: "REMEMBER" } });
    expect(() => validateCompletion("pillar-owner", request, "2026-11-05T10:00:00.000Z")).toThrow();
  });
});
