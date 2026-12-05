import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
if (process.env.NODE_ENV !== "test" || !process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) throw new Error("Use the sanitized offline runner.");
const compiled = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: [
  'export * from "./src/quiz/economics9708/questionTasks";', 'export * from "./src/quiz/economics9708/learningIntelligencePolicy";',
  'export * from "./src/quiz/economics9708/studyRecommendations";', 'export * from "./src/quiz/economics9708/packs";',
  'export * from "./backend/trainingCompletionContract";', 'export * from "./test-support/economicsEvidenceFixtures";'
].join("\n") }, bundle: true, packages: "external", platform: "node", format: "esm", write: false });
await mkdir("dist-stage2", { recursive: true }); await writeFile("dist-stage2/pillar-report-api.mjs", compiled.outputFiles[0].text);
const api = await import("../dist-stage2/pillar-report-api.mjs"), coverage = api.economicsPillarCoverage();
const hash = createHash("sha256").update(JSON.stringify(api.economicsPacks)).digest("hex");
if (hash !== "9a51db05abba373ec8482905c9e980d08c2809cc3649ba6d3c5350d1b77db7a2" || coverage.orphanQuestionIds.length) throw new Error("Original content or canonical coverage changed.");
const recommendationAvailability = coverage.objectives.map(o => {
  const r = api.recommendEconomicsStudy("synthetic-coverage-owner", o.topicId, [], { policy: api.conservativeLearningPolicy(), source: "curriculum-only", objectiveId: o.objectiveId });
  return { objectiveId: o.objectiveId, status: r.status, ...(r.status === "recommended" ? { methodId: r.recommendation.methodId, primaryTask: r.recommendation.intelligence.task.primary, questionId: r.recommendation.intelligence.questionId } : { reason: r.reason }) };
});
const uniqueQuestions = new Map(coverage.objectives.flatMap(o => o.questions.map(q => [q.questionId, q])));
const normalizedCoverage = { ...coverage, objectives: coverage.objectives.map(({ questions, ...objective }) => objective), questions: [...uniqueQuestions.values()] };
await writeFile("LEARNING_INTELLIGENCE_COVERAGE.json", JSON.stringify({ schemaVersion: 1, ...normalizedCoverage, sourceCatalogSha256: hash, recommendationAvailability,
  meaning: "Curriculum/question classification coverage. Not student performance, mastery or academic equivalence approval.",
  review: "explicit-engineering-review-of-existing-question-and-answer-operation; independent-academic-validation-not-claimed",
  missingAssessmentCoverage: coverage.objectives.filter(o => o.missingAssessmentPillars.length).map(o => ({ objectiveId: o.objectiveId, pillars: o.missingAssessmentPillars })),
  strongerComparisonBlockers: ["No reviewed cross-topic equivalence groups", "No independent pre-study baseline in ordinary Training", "No controlled method attribution or assignment", "Study timestamps are client-reported"] }, null, 2) + "\n");
const uid = "synthetic-report-owner";
let revision = 0;
function row(id, wrong = false) {
  const input = api.economicsEvidenceFixture({ methods: ["one-sentence"], sessionId: id }); input.economicsResponses.taskClassificationVersion = coverage.version;
  if (wrong) { const a = input.economicsResponses.activities[0].responses[0]; a.answerOptionId = a.answerOptionId.replace("option-0", "option-1");
    const lab = input.methodLab.experiments[0]; lab.correct--; lab.score = lab.correct / lab.total; input.methodMatch.methods[0].firstScore = lab.score; }
  const v = api.validateCompletion(uid, input, "2026-11-05T10:00:00.000Z"), evidenceId = "session-" + api.digest(id);
  return { id: evidenceId, data: { schemaVersion: 1, evidence: v.evidence, objectiveEvidence: v.objectiveEvidence, requestHash: v.requestHash,
    receipt: { schemaVersion: 2, status: "accepted", sessionId: id, mode: input.mode, evidenceId, requestHash: v.requestHash,
      recordedAt: "2026-11-05T10:00:00.000Z", lifecycleEpoch: 1, acceptedRevision: ++revision, legacyAssessmentId: null, legacyProfileUpdated: false } } };
}
const good = row("pillar-report-good"), bad = row("pillar-report-bad", true);
const specs = [
  ["no-history", "2.2", "2.2.2", [], false], ["same-topic-performance", "1.5", "1.5.4", [good], false],
  ["related-eligible-exploration", "2.5", "2.5.1", [good], false], ["related-but-ineligible-method", "2.1", "2.1.5", [good], false],
  ["incomparable", "2.3", "2.3.2", [good], false], ["contradictory", "2.5", "2.5.1", [good, bad], false],
  ["research-frozen", "2.5", "2.5.1", [good], true]
];
const examples = specs.map(([name, topic, objective, rows, research]) => {
  const result = api.recommendEconomicsStudy(uid, topic, rows, { policy: api.freezeLearningPolicy(research), source: rows.length ? "authorized-local-accepted" : "curriculum-only", objectiveId: "ec9708-objective-" + objective });
  if (result.status !== "recommended") throw new Error("Example failed: " + name);
  return { name, ...result, fixtureAuthority: "synthetic-offline-validator-fixture-not-live-user-records" };
});
await writeFile("LEARNING_INTELLIGENCE_EXAMPLES.json", JSON.stringify({ schemaVersion: 1, examples }, null, 2) + "\n");
console.log(JSON.stringify({ objectives: coverage.objectives.length, questions: coverage.questionCount, orphanQuestions: coverage.orphanQuestionIds.length,
  coverageGaps: coverage.objectives.filter(o => o.missingAssessmentPillars.length).length,
  examples: examples.map(e => ({ name: e.name, method: e.recommendation.methodId, primary: e.recommendation.intelligence.task.primary,
    changed: e.recommendation.intelligence.crossTopic.changedMethod, influence: e.recommendation.intelligence.crossTopic.influence })) }));
