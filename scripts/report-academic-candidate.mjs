import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
if (process.env.NODE_ENV !== "test" || !process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) throw new Error("Use the sanitized offline runner.");
const compiled = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents:
  'export * from "./src/quiz/economics9708/questionTasks"; export * from "./src/quiz/economics9708/learningPillars"; export * from "./src/quiz/economics9708/packs";' },
  bundle: true, packages: "external", platform: "node", format: "esm", write: false });
await mkdir("dist-stage2", { recursive: true });
await writeFile("dist-stage2/academic-candidate-api.mjs", compiled.outputFiles[0].text);
const api = await import("../dist-stage2/academic-candidate-api.mjs");
const reviewBytes = await readFile("review/EDULIENCE_ACADEMIC_REVIEW_DECISIONS.json"), review = JSON.parse(reviewBytes);
const questions = api.economicsPacks.flatMap(p => [...p.baselineMemory, ...p.baselineUnderstanding, ...p.lab, ...p.verification]);
const byId = new Map(questions.map(q => [q.id, q]));
const hash = v => createHash("sha256").update(v).digest("hex");
const bankHash = hash(JSON.stringify(api.economicsPacks));
if (bankHash !== review.questionBankSha256 || bankHash !== "9a51db05abba373ec8482905c9e980d08c2809cc3649ba6d3c5350d1b77db7a2") throw new Error("Original question bank changed.");
const version = api.LOCAL_ACADEMIC_TAXONOMY_VERSION, previous = api.PILLAR_TAXONOMY_VERSION;
const records = review.questionReviews.map(r => {
  const q = byId.get(r.questionId), a = r.aiReview;
  if (!q || q.question !== r.question || JSON.stringify(q.options) !== JSON.stringify(r.options) || q.correct !== r.correctAnswer || r.decision.status !== "PENDING_HUMAN_REVIEW") throw new Error("Question/review snapshot mismatch: " + r.questionId);
  const task = api.classifyEconomicsQuestion(q.id, "2026-v2-pilot-1", version), objectives = api.assessedQuestionObjectives(q, version);
  if (a.disposition !== "NEEDS_CONTENT_REVISION" && (task.primary !== a.recommendedClassification.primary || JSON.stringify(task.secondary) !== JSON.stringify(a.recommendedClassification.secondary) || task.comparisonSubskill !== a.recommendedClassification.comparisonSubskill || JSON.stringify(objectives) !== JSON.stringify(a.recommendedObjectiveIds))) throw new Error("Candidate differs from checked aiReview metadata: " + q.id);
  return { questionId: q.id, disposition: a.disposition, humanDecision: r.decision.status,
    before: { task: api.classifyEconomicsQuestion(q.id, "2026-v2-pilot-1", previous), objectiveIds: api.assessedQuestionObjectives(q, previous) },
    candidate: { task, objectiveIds: objectives }, checkedAgainst: { question: q.question, correctAnswer: q.correct }, rationale: a.rationale };
});
const frozen = [api.LEGACY_PILLAR_TAXONOMY_VERSION, previous].map(version => ({ version,
  sha256: hash(JSON.stringify(questions.map(q => ({ id: q.id, task: api.classifyEconomicsQuestion(q.id, "2026-v2-pilot-1", version), objectives: api.assessedQuestionObjectives(q, version) })))) }));
if (frozen[0].sha256 !== "c55e78a64fd99e0476759944f06418e335708a7721b4cc8a103f28acbc21fd39" || frozen[1].sha256 !== "c48d8b51cff3142c27e650832e9c7f890a17aef14df93519124a6322b43cf98c") throw new Error("Historical classification changed.");
const reasoning = {
  "ec9708-2.2-lab-2-v1": "YED = -4 / 10 = -0.40. All options are negative and three have magnitude below one, so sign or magnitude category alone cannot select the coefficient. The reciprocal distractor tests numerator/denominator reversal.",
  "ec9708-2.2-verification-10-v1": "YED = -3 / 6 = -0.50. All options are negative; recognising a magnitude below one still leaves three alternatives. The exact coefficient must be discriminated.",
  "ec9708-2.3-lab-12-v1": "PES = 3 / 12 = 0.25. All alternatives are positive; three are below one, so sign and the inelastic category cannot identify the key alone.",
  "ec9708-1.5-lab-7-v1": "On an unchanged two-good frontier, producing more food sacrifices equipment output. Both outputs are now stated; no numerical sacrifice is given."
};
// Revision 2 changes inactive draft alternatives only. These are diagnostic
// error hypotheses for academic review, not empirically validated distractors.
const draftRevisions = {
  "ec9708-2.2-lab-2-v1": {
    options: ["-0.04", "-0.40", "-2.50", "-0.14"],
    distractorReview: [
      { option: "-0.04", hypothesizedError: "Reports the quantity-demanded percentage as a decimal, without dividing by the income percentage: -4/100." },
      { option: "-2.50", hypothesizedError: "Reverses the elasticity numerator and denominator: 10/(-4)." },
      { option: "-0.14", hypothesizedError: "Adds the percentage magnitudes instead of taking their ratio: -(10+4)/100." }
    ]
  },
  "ec9708-2.2-verification-10-v1": {
    options: ["-0.09", "-0.03", "-0.50", "-2.00"],
    distractorReview: [
      { option: "-0.09", hypothesizedError: "Adds the percentage magnitudes instead of taking their ratio: -(6+3)/100." },
      { option: "-0.03", hypothesizedError: "Reports the quantity-demanded percentage as a decimal, ignoring the income denominator: -3/100." },
      { option: "-2.00", hypothesizedError: "Reverses the elasticity numerator and denominator: 6/(-3)." }
    ]
  },
  "ec9708-2.3-lab-12-v1": {
    options: ["0.03", "4.00", "0.75", "0.25"],
    distractorReview: [
      { option: "0.03", hypothesizedError: "Reports the quantity-supplied percentage as a decimal without dividing by the price percentage: 3/100." },
      { option: "4.00", hypothesizedError: "Reverses the elasticity numerator and denominator: 12/3." },
      { option: "0.75", hypothesizedError: "Uses the difference in percentage changes as numerator: (12-3)/12." }
    ]
  },
  "ec9708-1.5-lab-7-v1": {
    options: ["Food production gained", "Equipment production forgone", "All equipment previously produced", "Both food and equipment production forgone"],
    distractorReview: [
      { option: "Food production gained", hypothesizedError: "Confuses the benefit obtained with the alternative output sacrificed." },
      { option: "All equipment previously produced", hypothesizedError: "Confuses the marginal sacrifice from the movement with all previous output." },
      { option: "Both food and equipment production forgone", hypothesizedError: "Treats the movement as a loss of both outputs, despite the stated increase in food." }
    ]
  }
};
const replacements = review.questionReviews.filter(r => r.aiReview.disposition === "NEEDS_CONTENT_REVISION").map(r => {
  const d = r.aiReview.draftContentRevision, revision = draftRevisions[r.questionId];
  return { questionId: r.questionId.replace(/-v1$/, "-v2-draft-2"), replacesQuestionId: r.questionId,
    supersedesDraftQuestionId: r.questionId.replace(/-v1$/, "-v2-draft-1"),
    contentVersion: "2026-academic-draft-2", status: "DRAFT_PENDING_HUMAN_REVIEW", activated: false,
    question: d.question, ...revision, correctAnswer: d.correctAnswer, classification: d.proposedClassification,
    objectiveIds: d.proposedObjectiveIds, expectedReasoning: reasoning[r.questionId], limitations: d.draftLimit,
    reviewRequired: ["Independent academic approval of wording, distractors, cognitive demand and objective alignment", "Owner approval before separate versioned activation; no form equivalence assumed"] };
});
const expenditure = questions.filter(q => q.coverage.includes("2.2.7"));
if (expenditure.length !== 5 || expenditure.some(q => !/expenditure/.test(q.question) || /elastic/i.test(q.question))) throw new Error("Recheck PED-expenditure gap before drafting.");
const newContent = [{ questionId: "ec9708-2.2-ped-expenditure-draft-2", supersedesDraftQuestionId: "ec9708-2.2-ped-expenditure-draft-1", contentVersion: "2026-academic-draft-2", status: "DRAFT_PENDING_HUMAN_REVIEW", activated: false,
  question: "A cinema with spare capacity estimates ticket PED at -1.5. It considers a small price reduction, with that estimate remaining relevant and other demand conditions unchanged. Which prediction and explanation about total consumer expenditure on tickets is consistent with this estimate?",
  options: ["It falls because quantity demanded increases proportionately less than price falls", "It rises because quantity demanded increases proportionately more than price falls", "It stays unchanged because quantity demanded increases by the same percentage as price falls", "It rises because quantity demanded increases proportionately less than price falls"],
  correctAnswer: "It rises because quantity demanded increases proportionately more than price falls",
  distractorReview: [
    { option: "It falls because quantity demanded increases proportionately less than price falls", hypothesizedError: "Treats absolute PED above one as inelastic, giving the inelastic-demand prediction." },
    { option: "It stays unchanged because quantity demanded increases by the same percentage as price falls", hypothesizedError: "Treats all price/quantity changes as unit-elastic and offsetting." },
    { option: "It rises because quantity demanded increases proportionately less than price falls", hypothesizedError: "Chooses higher expenditure despite a quantity response too small to offset the price fall; correct direction alone cannot distinguish this option from the key." }
  ],
  assessmentClaim: "Recognition of a supplied prediction-and-explanation pair, not independently constructed reasoning.",
  independentlyConstructedReasoning: false, independentSecondaryMarks: 0,
  classification: { primary: "APPLY", secondary: ["UNDERSTAND"], comparisonSubskill: null }, objectiveIds: ["ec9708-objective-2.2.7"],
  expectedReasoning: "Absolute PED exceeds one. For a sufficiently small price reduction, the proportional quantity response dominates, raising expenditure (ticket revenue). This does not establish profit.",
  limitations: "One paired prediction/reason response supplies one scoring opportunity, not two independent skills. Constant local conditions and applicability of the estimate are assumptions. Inelastic and unit-elastic cases still need deliberate reviewed coverage; this draft is not evidence or an approved equivalent form.",
  reviewRequired: ["Independent academic review of the small-change convention, paired distractors and demand assumptions", "Owner activation approval"] }];
for (const d of [...replacements, ...newContent]) if (d.options.length !== 4 || new Set(d.options).size !== 4 || d.options.filter(o => o === d.correctAnswer).length !== 1 || byId.has(d.questionId)) throw new Error("Invalid or active draft identity.");
const ownerDecision = { status: "CONDITIONALLY_APPROVED_FOR_LOCAL_TESTING_ONLY", independentHumanAcademicCertification: false,
  classificationApproval: "29 corrections, two restricted retained items, 11 surplus reassociations and the existing coverage prioritization; synthetic local testing only.",
  questions: "Inactive drafts only; revised distractors remain pending review and scored activation is not authorized.",
  restrictions: ["No production/public activation", "No historical rewriting", "No scoring/quota/architecture changes", "No paid inference or deployment"] };
await writeFile("review/LOCAL_ACADEMIC_QUESTION_DRAFTS.json", JSON.stringify({ schemaVersion: 1, draftRevision: 2, ownerDecision,
  purpose: "Inactive local content candidates, not an approved assessment pack", sourceReviewSha256: hash(reviewBytes),
  previousDraftPacket: { path: "review/LOCAL_ACADEMIC_QUESTION_DRAFTS_REVISION_1.json", sha256: hash(await readFile("review/LOCAL_ACADEMIC_QUESTION_DRAFTS_REVISION_1.json")) },
  distractorStatus: "Hypothesized student errors, not empirically validated misconceptions. Independent review and pilot item analysis remain necessary.", replacements, newContent,
  scoringAndActivation: "Not imported by runtime packs, allocation, renderer or acceptance. Existing marks, questions, keys and evidence remain unchanged." }, null, 2) + "\n");
const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
await writeFile("review/LOCAL_ACADEMIC_QUESTION_DRAFTS.html", `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Edulience — inactive academic drafts, revision 2</title>
<style>body{margin:2rem auto;padding:0 1rem;max-width:850px;font:16px/1.6 system-ui;color:#1a2634}h1,h2{color:#203e5f}article{border-top:2px solid #20b2aa;padding-top:1rem;margin-top:2rem}code{overflow-wrap:anywhere}li{margin:.4rem 0}.notice{border-left:5px solid #eec550;padding:1rem;background:#fffbe9}@media print{article{break-inside:avoid}body{margin:0;max-width:none}}</style>
<h1>Five inactive academic drafts · Revision 2</h1>
<p class="notice">Conditionally approved for local testing only. These revised drafts are NOT activated, independently human-certified or equivalent assessment forms. Original live questions and keys remain unchanged.</p>
${[...replacements, ...newContent].map((d, index) => `<article><h2>${index + 1}. ${escape(d.classification.primary)} · ${escape(d.objectiveIds.join(", "))}</h2>
<p><code>${escape(d.questionId)}</code></p><p>${escape(d.question)}</p><ol type="A">${d.options.map(o => `<li>${escape(o)}</li>`).join("")}</ol>
<p><strong>Key: ${escape(String.fromCharCode(65 + d.options.indexOf(d.correctAnswer)))} — ${escape(d.correctAnswer)}</strong></p>
<p>${escape(d.expectedReasoning)}</p><p><strong>Distractor hypotheses — review required:</strong></p><ul>${d.distractorReview.map(r => `<li>${escape(r.option)}: ${escape(r.hypothesizedError)}</li>`).join("")}</ul>
<p><strong>Evidence limits:</strong> ${escape(d.limitations)} ${escape(d.assessmentClaim ?? "Secondary tags add no separate marks.")}</p></article>`).join("\n")}
</html>\n`);
const checks = {
  "1.3.1": "Existing resource recognition is valid; enterprise also appears in memory-2 and business/uncertainty questions. No mandatory Apply addition.",
  "1.3.2": "Lab-2 and verification-9 concern acquired skills; lab-19 contrasts training and a drill. Narrow the four labour/land links, not the objective's scope.",
  "1.4.1": "Lab-3 explicitly identifies administrative allocation of steel through a national plan. It assesses a mechanism, not just a country/system label.",
  "1.5.2": "Understanding-2 already explains increasing opportunity cost through less-suitable transferred resources; lab-5 uses a bowed graph. A new production-choice Apply task is optional. Repair lab-7 separately.",
  "1.6.1": "Lab-23 explicitly supplies exclusion and rivalry for a private good; memory-1 distinguishes scarcity/free goods. Verification-2 samples zero-price/scarcity; password alone does not assess both distinctions.",
  "2.1.2": "Memory-2 states a common price; lab-14 sums two supply quantities at the same $3 price. Aggregation has direct evidence; a separately isolated conceptual explanation is optional.",
  "2.1.6": "Verification-4 actually shows S0 to S1 and asks for lower production costs. Diagram recognition is integrated with the causal task, not a second independently scored Interpret response.",
  "2.2.1": "Memory-1/2 and lab-7/11/1 distinguish income, own price and other-product price. Some evidence is formula/procedure-based; a separate explanation is optional, not mandatory pillar completion.",
  "2.2.2": "Existing demand-elasticity ratios use supplied percentages; none requires constructing both percentages from levels with an explicit common convention. PES lab-18 and verification-9 do test initial bases, under 2.3.2. Demand-specific base construction remains a genuine targeted review/content gap, not a missing Apply task.",
  "2.2.3": "Lab-18 directly interprets YED magnitude; lab-8 identifies complementarity but sign alone selects the key. Composite YED questions cannot isolate category and calculation. No mandatory Apply question follows.",
  "2.2.4": "Lab-5 recognises quantity fixed when price changes, fitting demand responsiveness classification; no primary Understand label is required to create coverage.",
  "2.2.7": "All five assigned questions compute price times quantity before/after. A targeted bank check found no direct PED-to-expenditure prediction/reason question. One inactive elastic-case draft is prepared; inelastic/unit-elastic cases remain planned for academic review, not automatically generated.",
  "2.3.1": "Lab-19 directly defines own-price supply responsiveness; lab-8 interprets PES 2. Direct definition and integrated understanding exist, not independently isolated explanations.",
  "2.3.2": "Lab-18 uses initial bases: (40/100)/(1/5)=2. Verification-9 similarly gives 0.5. Repair lab-12 distractors separately; no producer-decision question is mandated.",
  "2.4.3": "Lab-4 and lab-15 recognise derived demand; broader linked-market prediction is optional enrichment and must not silently replace the named distinction outcome."
};
const coverage = api.economicsPillarCoverage(version), surplus = coverage.objectives.find(o => o.objectiveId === "ec9708-objective-2.5.3");
await writeFile("review/LOCAL_ACADEMIC_IMPLEMENTATION_CANDIDATE.json", JSON.stringify({ schemaVersion: 1, status: "LOCAL_IMPLEMENTATION_CANDIDATE_PENDING_HUMAN_REVIEW", ownerDecision, classificationVersion: version,
  ownerAcceptanceRevisionFiles: ["scripts/report-academic-candidate.mjs", "review/LOCAL_ACADEMIC_QUESTION_DRAFTS.json", "review/LOCAL_ACADEMIC_QUESTION_DRAFTS.html",
    "review/LOCAL_ACADEMIC_QUESTION_DRAFTS_REVISION_1.json", "review/LOCAL_ACADEMIC_IMPLEMENTATION_CANDIDATE.json", "src/quiz/__tests__/academicCandidate.test.ts", "src/quiz/__tests__/academicDraftRenderer.test.tsx"],
  implementationFiles: ["src/quiz/economics9708/learningPillars.ts", "src/quiz/economics9708/academicCandidate.ts", "src/quiz/economics9708/questionTasks.ts", "src/quiz/economics9708/pillarProgress.ts",
    "src/quiz/economics9708/learningIntelligencePolicy.ts", "src/quiz/economics9708/studyRecommendations.ts", "src/quiz/economics9708/taskGuidance.ts", "src/quiz/economics9708/collectAssessmentResponses.ts",
    "src/services/learningIntelligenceConfig.ts", "src/quiz/__tests__/academicCandidate.test.ts", "src/components/YourStudyStrategy.pillars.test.tsx", "scripts/report-academic-candidate.mjs",
    "review/LOCAL_ACADEMIC_QUESTION_DRAFTS.json", "review/LOCAL_ACADEMIC_IMPLEMENTATION_CANDIDATE.json"],
  defaultClassificationUnchanged: previous, candidateOptIn: "DEV loopback + VITE_LEARNING_INTELLIGENCE=six-pillars-local + VITE_LEARNING_INTELLIGENCE_CLASSIFICATION=academic-candidate-3",
  inputHashes: { decisions: hash(reviewBytes), html: hash(await readFile("review/EDULIENCE_ACADEMIC_REVIEW.html")), originalQA: hash(await readFile("ECONOMICS_SIX_PILLAR_ACADEMIC_QA.json")), questionBank: bankHash },
  historicalReplay: frozen, reviewedRecords: records,
  coverageGapActions: review.coverageGapActions.map(g => ({ objectiveId: g.objectiveId, aiReviewAction: g.aiReview.recommendedActionClass, aiReviewRecommendation: g.aiReview.proposedAction,
    repositoryCheck: checks[g.objectiveId.replace("ec9708-objective-", "")], supportingQuestions: g.aiReview.supportingQuestionIds.map(id => { const q = byId.get(id); return { questionId: id, question: q.question, correctAnswer: q.correct, diagramPresent: Boolean(q.diagram) }; }) })),
  expenditureEvidenceRestriction: { questionIds: expenditure.map(q => q.id), scope: "limited-question", interpretation: "Keep all original arithmetic scores and objective context. In v3, these five responses cannot establish the PED-expenditure relationship, independently qualify a pillar or drive task-transfer advice. No replacement is activated." },
  surplusChangeCoverage: { objectiveId: surplus.objectiveId, questionIds: surplus.questionIds, assessedPrimaryPillars: surplus.assessedPrimaryPillars,
    numericBeforeAfterChangeQuestionIds: [], limitation: "The 11 single-surplus arithmetic responses no longer assess 2.5.3 in this candidate. Qualitative change questions remain, but no numerical before/after surplus-change calculation was found. Static area/height wording is not proof of an actual change. Wider reassessment is not silently applied." },
  nominalCoverageCells: coverage.objectives.filter(o => o.missingAssessmentPillars.length).map(o => ({ objectiveId: o.objectiveId, pillars: o.missingAssessmentPillars })),
  coverageInterpretation: "Generic missing pillar cells are not mandatory academic gaps. Keep reviewed task scope; no artificial marks, objectives, mastery or independent secondary operations.",
  activation: "No draft questions imported into runtime. Default taxonomy, existing policy pins, accepted records, scoring, quotas, UI and production gates unchanged." }, null, 2) + "\n");
console.log(JSON.stringify({ records: records.length, metadataRecommendations: records.filter(r => ["ENDORSE_PROPOSAL", "REVISE_PROPOSAL"].includes(r.disposition)).length, retainedWithLimits: 2,
  inactiveReplacements: replacements.length, inactiveNewContent: newContent.length, frozen, surplusChangePrimary: surplus.assessedPrimaryPillars, nominalGapObjectives: coverage.objectives.filter(o => o.missingAssessmentPillars.length).length }));
