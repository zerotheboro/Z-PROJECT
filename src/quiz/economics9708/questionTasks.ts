import { economicsPacks, requireEconomicsPack } from "./packs";
import { mapTopicLearningContent } from "./objectives";
import { CONTENT_PILLAR_BRIDGE, PILLAR_TAXONOMY_VERSION, LEGACY_PILLAR_TAXONOMY_VERSION, LOCAL_ACADEMIC_TAXONOMY_VERSION, isPillarClassificationVersion, assertTaskClassification } from "./learningPillars";
import { LOCAL_ACADEMIC_CORRECTIONS, LOCAL_ACADEMIC_RESTRICTIONS } from "./academicCandidate";
import type { PillarClassificationVersion } from "./learningPillars";
import type { LearningPillar, TaskClassification } from "./learningPillars";

// Explicit review annotations of the assessed operation, using question + key,
// not keyword matching, objective names, diagram presence or stage labels.
// Within each row: memory(4), understanding(3), Lab(26), verification(15).
// The numbered source IDs are stable and checked against the complete catalog.
// R/Rf: retrieve concept/formula. U/Uk/Uc/Ug: relationship, classification,
// causal explanation, diagram-supported explanation. I*: interpret an actual
// graph, number or area. C*: perform sum/difference, ratio, product or area.
// A/Ag: predict a specified scenario, optionally from a diagram. K/E explicitly
// distinguish comparison from evaluating the limits of a claim. Selected-choice
// evaluation is NOT evidence of constructing an independent justified essay.
const reviewed: Readonly<Record<string, readonly [string, string, string, string]>> = {
  "1.3": ["R R Uk R", "Uk Uc Uk",
    "Uk Uk R Uc Uk Uk Uc U K Uc Uk R Uk Uk Uc Uk Uc R K Uc Uc Uk K R Uc Uk",
    "Uk Uk R Uc Uk K Uc Uk K R A Uk K R Uc"],
  "1.4": ["R R R R", "Uk A Uc",
    "Uk U Uk U Uc U K K Uk Uk Uk U Uk Uc U K E Uc Uk U Uc E Uk Uk U R",
    "Uk Uk Uc Uk U U Uc E Uk A U U R Uk Uc"],
  "1.5": ["R U U U", "A Uc A",
    "Ip Cr A U Ug A R K Cr K Uk A Uc A Cr R A E Uc Uk In A A Cr K Uc",
    "Ip Cr U Ip U A Uc U Uk Cr A Uc U Cr K"],
  "1.6": ["R K U U", "E Uk Uk",
    "Uk Uk A R Uc Uk U Uk K A Uk E Uk Uc Uc K Uk R Uk Uk Uk U Uk Uc U Uk",
    "Uk E A Uk Uk K Uc K E R A A E Uc E"],
  "2.1": ["R R U R", "A A Uk",
    "Cs A A Is A A K Uk Cs A A A A Cs R Uk Uc A U Uk K Cs A Cs K A",
    "Cs A A Ag A K A Uk A Uk Uk Cs Cs A K"],
  "2.2": ["Rf In R R", "Ce Ce K",
    "Ce Ce Uc Cp R Uc R In Ce A Ce Ce Ce In R R A In Cp Uc U K Ce Ce Ce Cp",
    "Ce Ce Ce R U Uc Cp E Ce Ce Ce Cp Ce Ce Uc"],
  "2.3": ["R Rf In R", "Ce Uc Uc",
    "Ce A U Uk Uk Ce Uc In Ce K Ce Ce U Uc U Uk A Ce K Uc Ce A Ce Uc Uk Ce",
    "Ce In A Uk Ce Uc K A Ce Uk Uc Ce Ce Uk In"],
  "2.4": ["R R Uk R", "A A Uc",
    "Cs Is A Uk Uk U A R In A A Cs A Uk Uk Uc R Uk A Uk Uc U Cs A Uk A",
    "Cs Is A Uk Uk A Uk Uc Cs A Uk U Cs A Uk"],
  "2.5": ["R R Rf R", "Cs Cs Uc",
    "Ia Cg Cg A Uc Cs E In Cs Uc Cs Cs Cg Cg A R Uc U U In Uc Uc Cs Cs Cg Cg",
    "Ia Cg Cg Cs A E K Uc Cs Cs Cg Cg Cs Cs Cg"]
};
type Code = "R" | "Rf" | "U" | "Uk" | "Uc" | "Ug" | "Ip" | "Is" | "Ia" | "In" | "Cs" | "Cr" | "Ce" | "Cp" | "Cg" | "A" | "Ag" | "K" | "E";
type Definition = readonly [LearningPillar, string, string, readonly LearningPillar[]];
const definitions: Record<Code, Definition> = {
  R: ["REMEMBER", "concept-retrieval", "retrieve", []], Rf: ["REMEMBER", "formula-retrieval", "retrieve", []],
  U: ["UNDERSTAND", "conceptual-relationship", "explain-relationship", []],
  Uk: ["UNDERSTAND", "concept-membership", "classify-concept", ["REMEMBER"]],
  Uc: ["UNDERSTAND", "causal-mechanism", "explain-cause", []],
  Ug: ["UNDERSTAND", "graph-causal-explanation", "explain-cause", ["INTERPRET"]],
  Ip: ["INTERPRET", "graph-point-reading", "read-economic-diagram", ["UNDERSTAND"]],
  Is: ["INTERPRET", "graph-shift-reading", "read-economic-diagram", ["UNDERSTAND"]],
  Ia: ["INTERPRET", "graph-area-reading", "read-economic-diagram", ["UNDERSTAND"]],
  In: ["INTERPRET", "coefficient-or-value-meaning", "interpret-quantity", ["UNDERSTAND"]],
  Cs: ["CALCULATE", "sum-or-difference", "calculate", []],
  Cr: ["CALCULATE", "opportunity-cost-ratio", "calculate", ["REMEMBER"]],
  Ce: ["CALCULATE", "percentage-change-ratio", "calculate", ["REMEMBER"]],
  Cp: ["CALCULATE", "price-times-quantity", "calculate", ["REMEMBER"]],
  Cg: ["CALCULATE", "triangle-area", "calculate", ["REMEMBER", "INTERPRET"]],
  A: ["APPLY", "economic-scenario-prediction", "predict-specified-outcome", ["UNDERSTAND"]],
  Ag: ["APPLY", "diagram-scenario-prediction", "predict-specified-outcome", ["UNDERSTAND", "INTERPRET"]],
  K: ["COMPARE_EVALUATE", "compare", "distinguish-alternatives", ["UNDERSTAND"]],
  E: ["COMPARE_EVALUATE", "evaluate", "judge-claim-limits", ["UNDERSTAND"]]
};
const phases = ["memory", "understanding", "lab", "verification"] as const;
const assignments = new Map<string, TaskClassification>();
for (const pack of economicsPacks) {
  const rows = reviewed[pack.topicId];
  if (!rows) throw new Error("Missing reviewed topic classification.");
  const pools = [pack.baselineMemory, pack.baselineUnderstanding, pack.lab, pack.verification];
  rows.forEach((row, phase) => {
    const codes = row.split(" ");
    if (codes.length !== pools[phase].length) throw new Error(`Incomplete task classifications: ${pack.topicId}/${phases[phase]}`);
    codes.forEach((code, i) => {
      if (!Object.hasOwn(definitions, code)) throw new Error("Unknown reviewed task code.");
      const [primary, subskill, operation, secondary] = definitions[code as Code];
      const q = pools[phase][i], id = `ec9708-${pack.topicId}-${phases[phase]}-${i + 1}-v1`;
      if (q.id !== id || assignments.has(id) || q.options.length !== 4 || q.options.filter(o => o === q.correct).length !== 1)
        throw new Error("Question task source mismatch.");
      if (["Ip", "Is", "Ia", "Ug", "Ag"].includes(code) && !q.diagram) throw new Error("A reviewed diagram task is missing its figure.");
      const knowledgeFamily = ["Ip", "Is", "Ia", "Ug", "Ag"].includes(code) ? "economic-diagram-relations"
        : code === "Ce" ? "elasticity-percentage-ratios" : `${pack.topicId}:${subskill}`;
      const task: TaskClassification = { version: PILLAR_TAXONOMY_VERSION, primary, secondary: [...secondary], subskill, operation, knowledgeFamily,
        comparisonSubskill: primary === "COMPARE_EVALUATE" ? code === "K" ? "compare" : "evaluate" : null,
        responseFormat: "single-choice-four-options", prerequisites: "not-documented", comparabilityReview: "not-reviewed", comparisonGroup: null };
      assertTaskClassification(task); assignments.set(id, Object.freeze({ ...task, secondary: Object.freeze([...secondary]) }));
    });
  });
}
// Frozen v1 annotations above remain byte-compatible with accepted sidecars.
// These reviewed corrections affect only explicit v2 classifications.
export const ACADEMIC_TASK_CORRECTIONS = {
  "ec9708-1.6-verification-8-v1": { primary: "REMEMBER", secondary: [], subskill: "concept-retrieval", operation: "retrieve", comparisonSubskill: null,
    reason: "The key retrieves the definition of rivalry; no two cases or alternatives are compared." },
  "ec9708-2.3-lab-19-v1": { primary: "REMEMBER", secondary: [], subskill: "concept-retrieval", operation: "retrieve", comparisonSubskill: null,
    reason: "The key states the definition of PES; avoiding a confusable distractor does not itself assess comparison." },
  "ec9708-1.6-verification-15-v1": { primary: "APPLY", secondary: ["UNDERSTAND"], subskill: "economic-scenario-prediction", operation: "predict-specified-outcome", comparisonSubskill: null,
    reason: "The key predicts consumption under underestimated harm, without weighing criteria or judging competing policies." }
} as const;
const interpretedCalculations = new Set(["ec9708-2.2-lab-2-v1", "ec9708-2.2-verification-2-v1", "ec9708-2.2-verification-10-v1", "ec9708-2.3-lab-12-v1"]);
export function assessedQuestionObjectives(question: { id: string; coverage: readonly string[] }, version: PillarClassificationVersion) {
  if (version === LOCAL_ACADEMIC_TAXONOMY_VERSION && LOCAL_ACADEMIC_CORRECTIONS[question.id])
    return LOCAL_ACADEMIC_CORRECTIONS[question.id].objectives.map(id => `ec9708-objective-${id}`);
  if (version === LOCAL_ACADEMIC_TAXONOMY_VERSION && LOCAL_ACADEMIC_RESTRICTIONS[question.id]?.objectives)
    return LOCAL_ACADEMIC_RESTRICTIONS[question.id].objectives!.map(id => `ec9708-objective-${id}`);
  const excluded = version !== LEGACY_PILLAR_TAXONOMY_VERSION
    ? question.id === "ec9708-1.6-verification-6-v1" ? "1.6.4"
      : ["ec9708-2.2-lab-9-v1", "ec9708-2.2-lab-18-v1"].includes(question.id) ? "2.2.6" : null
    : null;
  return question.coverage.filter(id => id !== excluded).map(id => `ec9708-objective-${id}`);
}
export function classifyEconomicsQuestion(questionId: string, contentVersion: string, version: PillarClassificationVersion = PILLAR_TAXONOMY_VERSION): TaskClassification {
  const task = assignments.get(questionId);
  if (!task || contentVersion !== "2026-v2-pilot-1" || !isPillarClassificationVersion(version)) throw new Error("Unreviewed question or task content version.");
  if (version === LEGACY_PILLAR_TAXONOMY_VERSION) return { ...task, version, secondary: [...task.secondary] };
  if (version === LOCAL_ACADEMIC_TAXONOMY_VERSION) {
    const previous = classifyEconomicsQuestion(questionId, contentVersion, PILLAR_TAXONOMY_VERSION);
    const fields = LOCAL_ACADEMIC_CORRECTIONS[questionId], restriction = LOCAL_ACADEMIC_RESTRICTIONS[questionId];
    const result: TaskClassification = { ...previous, version,
      ...(fields ? { primary: fields.primary, secondary: [...fields.secondary], subskill: fields.subskill, operation: fields.operation,
        comparisonSubskill: null, knowledgeFamily: fields.subskill === "percentage-change-ratio" ? "elasticity-percentage-ratios" : `${questionId.split("-")[1]}:${fields.subskill}` } : {}),
      ...(restriction ? { evidenceScope: restriction.scope } : {}),
      ...(fields || restriction ? { evidenceLimitations: [fields?.limitation, restriction?.limitation].filter((s): s is string => Boolean(s)) } : {}) };
    assertTaskClassification(result); return result;
  }
  const correction = ACADEMIC_TASK_CORRECTIONS[questionId as keyof typeof ACADEMIC_TASK_CORRECTIONS];
  if (correction) {
    const { reason: _reason, ...fields } = correction;
    return { ...task, ...fields, version, secondary: [...fields.secondary], knowledgeFamily: `${questionId.split("-")[1]}:${fields.subskill}` };
  }
  return { ...task, version, secondary: [...task.secondary, ...(interpretedCalculations.has(questionId) ? ["INTERPRET" as const] : [])] };
}

/** Availability in the curriculum is separate from an individual student's
 * observed performance. Multiple memberships never create additional marks. */
export function economicsPillarCoverage(version: PillarClassificationVersion = PILLAR_TAXONOMY_VERSION) {
  const objectives = economicsPacks.flatMap(pack => {
    const topic = mapTopicLearningContent(requireEconomicsPack(pack.topicId));
    return topic.objectives.map(objective => {
      const source = [...pack.baselineMemory, ...pack.baselineUnderstanding, ...pack.lab, ...pack.verification];
      const questions = topic.questions.map(q => ({ ...q, objectiveIds: assessedQuestionObjectives(source.find(s => s.id === q.questionId)!, version),
        task: classifyEconomicsQuestion(q.questionId, pack.version, version) })).filter(q => q.objectiveIds.includes(objective.id));
      const required = [...new Set([...objective.contentTypes.flatMap(type => CONTENT_PILLAR_BRIDGE[type]), ...questions.map(q => q.task.primary)])];
      const assessed = [...new Set(questions.map(q => q.task.primary))];
      return { objectiveId: objective.id, topicId: pack.topicId, label: objective.label, contentTags: [...objective.contentTypes],
        primaryPillars: required, secondaryPillars: [...new Set(questions.flatMap(q => q.task.secondary))],
        classificationVersion: version, questionIds: questions.map(q => q.questionId), questions,
        assessedPrimaryPillars: assessed, missingAssessmentPillars: required.filter(p => !assessed.includes(p)),
        status: "curriculum-coverage-not-student-achievement" as const };
    });
  });
  if (objectives.length !== 43 || new Set(objectives.map(o => o.objectiveId)).size !== 43 || assignments.size !== 432)
    throw new Error("Canonical objective/question coverage changed; classification review required.");
  return { version, objectives, questionCount: assignments.size,
    orphanQuestionIds: [...assignments.keys()].filter(id => !objectives.some(o => o.questionIds.includes(id))) };
}
