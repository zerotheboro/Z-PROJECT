// Private synthetic research workspace only. Never imported by the public app.
import { requireEconomicsPack } from "../src/quiz/economics9708/packs";
import { classifyEconomicsQuestion, assessedQuestionObjectives } from "../src/quiz/economics9708/questionTasks";
import { LOCAL_ACADEMIC_TAXONOMY_VERSION } from "../src/quiz/economics9708/learningPillars";
import { freezeLearningPolicy } from "../src/quiz/economics9708/learningIntelligencePolicy";
import { recommendEconomicsStudy } from "../src/quiz/economics9708/studyRecommendations";
import { economicsMethodGap } from "../src/quiz/economics9708/methodContentMapping";
import { PILLAR_METHODS } from "../src/quiz/economics9708/learningIntelligencePolicy";
import { mapTopicLearningContent } from "../src/quiz/economics9708/objectives";
import { economicsLearningPassages } from "../src/quiz/economics9708/learningPassages";
import type { EconomicsLearningPassage } from "../src/quiz/economics9708/learningPassages";
import type { LearningPillar } from "../src/quiz/economics9708/learningPillars";
import type { EconomicsQuestion } from "../src/quiz/economics9708/types";
import type { TrainingMethodId } from "../src/quiz/type";

export const EXPERIMENT_MARKER = "EDULIENCE_PRIVATE_RESEARCH_SYNTHETIC_21D_V1";
export const protocolVersion = "integrated-v2-local-candidate";
export const researchTopics = [
  { id: "2.1", title: "Demand and supply", window: [2, 3, 8, 9] },
  { id: "2.4", title: "Market equilibrium", window: [4, 5, 10, 11] },
  { id: "2.2", title: "Price elasticity of demand (PED)", window: [6, 7, 12, 13] }
] as const;
export const researchPolicy = Object.freeze({ ...freezeLearningPolicy(true), taxonomy: LOCAL_ACADEMIC_TAXONOMY_VERSION });
export const assessmentReview = "DRAFT_EXISTING_ITEMS_NOT_INDEPENDENTLY_REVIEWED";
// Only Group A receives these existing procedures. No new method is invented.
export const researchMethods: TrainingMethodId[] = ["active-recall", "feynman", "one-sentence", "divide-steps", "capture-create"];
export function eligibleResearchMethods(topicId: string): TrainingMethodId[] {
  return researchMethods.filter(id => Object.values(PILLAR_METHODS).flat().includes(id) && !economicsMethodGap(id, topicId));
}
export function researchSchedule(group: "A" | "B") {
  const ids = group === "A" ? ["2.1", "2.4", "2.2", "2.1", "2.4", "2.2"] : ["2.1", "2.1", "2.4", "2.4", "2.2", "2.2"];
  return ids.map((topicId, index) => ({ slot: index + 1, topicId, encounter: ids.slice(0, index).filter(id => id === topicId).length + 1, opensDay: 2 + index * 2, closesDay: 3 + index * 2 }));
}
const topic = (id: string) => { if (!researchTopics.some(t => t.id === id)) throw new Error("Unsupported research topic"); return requireEconomicsPack(id); };
export function candidateForms(id: string) {
  const pack = topic(id);
  // These are reserved only inside this rehearsal. Their use in normal Training
  // and semantic/form equivalence require review before real research activation.
  // No new academic drafts, question wording or answer keys are activated.
  const pick = (phase: string, numbers: number[], pool: readonly EconomicsQuestion[]) => numbers.map(n => {
    const q = pool.find(q => q.id === `ec9708-${id}-${phase}-${n}-v1`); if (!q) throw new Error("Pinned research question is unavailable"); return q;
  });
  // Explicit PED items checked against their full source wording/keys, rather
  // than inferring PED scope from a keyword. Different cognitive/form demands
  // still require independent academic review; no equivalence is asserted.
  const initial = id === "2.2" ? [...pick("memory", [3], pack.baselineMemory), ...pick("understanding", [1, 3], pack.baselineUnderstanding), ...pick("lab", [3, 5, 11], pack.lab)] : [...pack.baselineMemory, ...pack.baselineUnderstanding];
  const immediate = id === "2.2" ? pick("verification", [1, 4, 7, 8], pack.verification) : pack.verification.slice(0, 4);
  const delayed = id === "2.2" ? pick("verification", [9, 5, 12, 15], pack.verification) : pack.verification.slice(4, 8);
  const mini = id === "2.2" ? [pick("lab", [23, 26], pack.lab), pick("lab", [14, 19], pack.lab)] : [pack.lab.slice(-4, -2), pack.lab.slice(-2)];
  const all = [...initial, ...mini.flat(), ...immediate, ...delayed];
  if ([initial, immediate, delayed, ...mini].some(a => a.length < 2) || new Set(all.map(q => q.id)).size !== all.length) throw new Error("Insufficient distinct candidate forms");
  return { initial, mini, immediate, delayed };
}
export function researchActivity(topicId: string, method: TrainingMethodId) {
  if (!eligibleResearchMethods(topicId).includes(method)) throw new Error("Unsupported research method");
  const questions = researchPractice(topicId);
  if (questions.length < 2) throw new Error("Insufficient held-out practice");
  return { methodId: method, contentSetId: `private-${protocolVersion}-${topicId}-${method}`, version: protocolVersion, sourceVersion: topic(topicId).version,
    limitation: "Task suitability, not established personal method effectiveness; research forms await academic approval." };
}
export function researchPractice(id: string): EconomicsQuestion[] {
  const pack = topic(id), heldOut = new Set(Object.values(candidateForms(id)).flat(2).map(q => q.id));
  const numbers = id === "2.2" ? [4, 6, 10, 17] : [1, 2, 3, 4];
  const questions = numbers.map(n => pack.lab.find(q => q.id === `ec9708-${id}-lab-${n}-v1`)!).filter(Boolean);
  if (questions.some(q => heldOut.has(q.id))) throw new Error("Practice/outcome collision");
  return questions;
}
// Scope the existing composite elasticity material to its PED sentences only.
// Original objective IDs are retained with partial-coverage limitations; normal
// source passages/questions are never changed. Both arms receive this same DTO.
export function researchPassages(id: string): EconomicsLearningPassage[] {
  const pack = topic(id), passages = economicsLearningPassages(id, mapTopicLearningContent(pack).objectives.map(o => o.id));
  if (id !== "2.2") return passages;
  return passages.map((p, index) => {
    if ([3, 4, 6].includes(index)) return p;
    const sentences = pack.notes[index].split(/(?<=[.!?])\s+(?=[A-Z])/);
    const text = index === 1 ? `${pack.notes[index]} ${p.blocks.filter(b => b.kind === "paragraph").map(b => b.text).find(t => t.includes("The diagram marks A")) ?? ""}`
      : index === 7 ? sentences.filter(s => !s.startsWith("Businesses")).join(" ") : sentences[0];
    return { ...p, title: index === 0 ? "Own-price responsiveness" : p.title, heading: index === 0 ? "Price elasticity of demand" : index === 2 ? "PED sign and magnitude" : p.heading,
      source: pack.notes[index], text, blocks: [{ kind: "paragraph" as const, text }], contextStart: -1,
      diagram: [1].includes(index) ? "ped-expenditure.svg" : undefined };
  });
}
export function researchClassification(id: string, questionId: string) {
  const pack = topic(id), question = [...pack.baselineMemory, ...pack.baselineUnderstanding, ...pack.lab, ...pack.verification].find(q => q.id === questionId);
  if (!question) throw new Error("Unknown canonical research question");
  return { task: classifyEconomicsQuestion(question.id, pack.version, researchPolicy.taxonomy), objectiveIds: assessedQuestionObjectives(question, researchPolicy.taxonomy) };
}
export function scoreResearchForm(topicId: string, questions: readonly EconomicsQuestion[], answers: Record<string, string>) {
  if (Object.keys(answers).length !== questions.length || questions.some(q => !q.options.includes(answers[q.id])) || Object.keys(answers).some(id => !questions.some(q => q.id === id))) throw new Error("Complete canonical answers required");
  return questions.map(q => ({ questionId: q.id, correct: q.correct === answers[q.id], ...researchClassification(topicId, q.id),
    provenance: "synthetic-research-answer-not-accepted-training-evidence", classificationVersion: researchPolicy.taxonomy }));
}
export type ResearchObservation = { questionId: string; correct: boolean; topicId: string; eventId: string; methodId?: string | null };
export function researchRecommendation(uid: string, topicId: string, observations: ResearchObservation[]) {
  const scopeLabel = <T extends { status: string; recommendation?: { objectiveLabel: string; objectiveId: string } }>(result: T): T => {
    if (topicId !== "2.2" || !result.recommendation) return result;
    const labels: Record<string, string> = { "1": "Define price elasticity of demand", "2": "Calculate PED using consistent percentage bases", "3": "Interpret the sign and magnitude of PED", "6": "Explain determinants of PED", "8": "Apply PED estimates with appropriate limits" };
    const label = labels[result.recommendation.objectiveId.split(".").at(-1)!];
    return label ? { ...result, recommendation: { ...result.recommendation, canonicalObjectiveLabel: result.recommendation.objectiveLabel, objectiveLabel: label, researchScope: "PED component only; no YED/XED achievement claim" } } : result;
  };
  const pack = topic(topicId), methods = eligibleResearchMethods(topicId).filter(method => { try { researchActivity(topicId, method); return true; } catch { return false; } });
  const scoped = observations.filter(o => o.topicId === topicId);
  // Only recorded primary task operations select the practice priority.
  // Do not manufacture accepted rows or interpret secondary pillars as marks.
  const latest = new Map(scoped.map(o => [o.questionId, o]));
  const errors = [...latest.values()].filter(o => !o.correct).reverse();
  for (const error of errors) {
    const classified = researchClassification(topicId, error.questionId);
    for (const objectiveId of classified.objectiveIds) {
      const result = recommendEconomicsStudy(uid, topicId, [], { policy: researchPolicy, source: "curriculum-only", objectiveId,
        taskPillar: classified.task.primary as LearningPillar, eligibleMethods: methods });
      if (result.status === "recommended") return { ...scopeLabel(result), researchBasis: "experimental-recorded-task-priority-plus-curriculum-fit",
        experimentalReferences: [error.eventId], researchExplanation: `An incorrect experimental answer on this learning task makes it a useful review focus. The existing curriculum engine matches a method to ${classified.task.primary.toLowerCase().replaceAll("_", " ")}; this is not proof of a lasting weakness or a method's effect.`, personalMethodEffectiveness: "not-established" };
    }
  }
  const assessed = new Set(scoped.flatMap(o => researchClassification(topicId, o.questionId).objectiveIds));
  const objectives = mapTopicLearningContent(pack).objectives;
  for (const objective of [...objectives.filter(o => !assessed.has(o.id)), ...objectives.filter(o => assessed.has(o.id))]) {
    const result = recommendEconomicsStudy(uid, topicId, [], { policy: researchPolicy, source: "curriculum-only", objectiveId: objective.id, eligibleMethods: methods });
    if (result.status === "recommended") return { ...scopeLabel(result), researchBasis: assessed.has(objective.id) ? "consolidation-task-suitability" : "unassessed-content-task-suitability",
      experimentalReferences: [], personalMethodEffectiveness: "not-established" };
  }
  return { status: "insufficient-evidence", reason: "No safe compatible research activity", personalMethodEffectiveness: "not-established" };
}
export function researchCatalog() {
  return { marker: EXPERIMENT_MARKER, protocolVersion, policy: researchPolicy, assessmentReview,
    topics: researchTopics.map(t => ({ ...t, methods: eligibleResearchMethods(t.id).flatMap(method => { try { return [researchActivity(t.id, method)]; } catch { return []; } }),
      forms: candidateForms(t.id), practice: researchPractice(t.id), passages: researchPassages(t.id), referenceSteps: [...topic(t.id).steps], objectives: mapTopicLearningContent(topic(t.id)).objectives.map(o => ({ id: o.id, label: o.label })) })) };
}
