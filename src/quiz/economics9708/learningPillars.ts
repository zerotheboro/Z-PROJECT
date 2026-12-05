import type { LearningContentType } from "./objectives";

export const LEGACY_PILLAR_TAXONOMY_VERSION = "ec9708-task-classification-1" as const;
export const PILLAR_TAXONOMY_VERSION = "ec9708-task-classification-2" as const;
/** Local implementation candidate, NOT independent human academic approval.
 * The default and previously frozen pins remain v2. */
export const LOCAL_ACADEMIC_TAXONOMY_VERSION = "ec9708-task-classification-3-local-draft" as const;
export type PillarClassificationVersion = typeof LEGACY_PILLAR_TAXONOMY_VERSION | typeof PILLAR_TAXONOMY_VERSION | typeof LOCAL_ACADEMIC_TAXONOMY_VERSION;
export const isPillarClassificationVersion = (v: unknown): v is PillarClassificationVersion =>
  v === LEGACY_PILLAR_TAXONOMY_VERSION || v === PILLAR_TAXONOMY_VERSION || v === LOCAL_ACADEMIC_TAXONOMY_VERSION;
export const PILLARS = {
  REMEMBER: { label: "Remember", meaning: "Retrieve a fact, definition, term or formula." },
  UNDERSTAND: { label: "Understand", meaning: "Explain or recognise a concept, mechanism or causal relationship." },
  CALCULATE: { label: "Calculate", meaning: "Execute quantitative reasoning or a mathematical procedure." },
  INTERPRET: { label: "Interpret", meaning: "Extract meaning from a diagram, data or a calculated result." },
  APPLY: { label: "Apply", meaning: "Use knowledge to predict or address a specified situation." },
  COMPARE_EVALUATE: { label: "Compare & Evaluate", meaning: "Distinguish alternatives or judge a claim using relevant criteria." }
} as const;
export type LearningPillar = keyof typeof PILLARS;
export type ComparisonSubskill = "compare" | "evaluate";
export const isLearningPillar = (value: unknown): value is LearningPillar => typeof value === "string" && Object.hasOwn(PILLARS, value);

/** Curriculum requirements only. Question-level operation always takes priority.
 * In particular, recalling a formula is not calculation, and conceptual prose
 * about curves is not automatically interpretation of an actual diagram. */
export const CONTENT_PILLAR_BRIDGE: Readonly<Record<LearningContentType, readonly LearningPillar[]>> = {
  recall: ["REMEMBER"], "conceptual-explanation": ["UNDERSTAND"], formula: ["REMEMBER"],
  calculation: ["CALCULATE"], "diagram-interpretation": ["INTERPRET"], relationship: ["UNDERSTAND"],
  "causal-explanation": ["UNDERSTAND"], application: ["APPLY"]
};
export type TaskClassification = Readonly<{
  version: PillarClassificationVersion;
  primary: LearningPillar; secondary: readonly LearningPillar[];
  subskill: string; operation: string; knowledgeFamily: string;
  comparisonSubskill: ComparisonSubskill | null;
  responseFormat: "single-choice-four-options";
  prerequisites: "not-documented";
  comparabilityReview: "not-reviewed";
  comparisonGroup: null;
  evidenceScope?: "limited-question" | "composite-question-only" | "ambiguous-premise";
  evidenceLimitations?: readonly string[];
}>;
export function assertTaskClassification(value: unknown): asserts value is TaskClassification {
  if (!value || typeof value !== "object") throw new Error("Invalid canonical task classification.");
  const v = value as Partial<TaskClassification>;
  if (!isPillarClassificationVersion(v.version) || !isLearningPillar(v.primary) || !Array.isArray(v.secondary) ||
    v.secondary.some(p => !isLearningPillar(p) || p === v.primary) || new Set(v.secondary).size !== v.secondary.length ||
    !v.subskill || !v.operation || !v.knowledgeFamily || v.responseFormat !== "single-choice-four-options" ||
    v.prerequisites !== "not-documented" || v.comparabilityReview !== "not-reviewed" || v.comparisonGroup !== null ||
    ((v.evidenceScope !== undefined || v.evidenceLimitations !== undefined) && v.version !== LOCAL_ACADEMIC_TAXONOMY_VERSION) ||
    (v.evidenceScope !== undefined && !["limited-question", "composite-question-only", "ambiguous-premise"].includes(v.evidenceScope)) ||
    (v.evidenceLimitations !== undefined && (!Array.isArray(v.evidenceLimitations) || !v.evidenceLimitations.length || v.evidenceLimitations.some(s => typeof s !== "string" || !s.trim()))) ||
    (v.primary === "COMPARE_EVALUATE" ? !["compare", "evaluate"].includes(v.comparisonSubskill ?? "") : v.comparisonSubskill !== null))
    throw new Error("Invalid canonical task classification.");
}
