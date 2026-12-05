import type { LearningPillar, TaskClassification } from "./learningPillars";

/** Manually checked against the existing question/key, then transcribed from
 * aiReview (not the superseded proposal). No runtime import of the review JSON.
 * Human decisions remain pending. Only an explicit local v3 pin uses this map. */
type Correction = Readonly<{ primary: LearningPillar; secondary: readonly LearningPillar[];
  objectives: readonly string[]; subskill: string; operation: string; limitation: string }>;
const understand = (objectives: readonly string[], limitation: string, secondary: readonly LearningPillar[] = ["REMEMBER"]): Correction =>
  ({ primary: "UNDERSTAND", secondary, objectives, subskill: "concept-membership", operation: "classify-concept", limitation });
const remember = (objective: string, limitation: string): Correction =>
  ({ primary: "REMEMBER", secondary: [], objectives: [objective], subskill: "concept-retrieval", operation: "retrieve", limitation });
const surplus = (objective: string): Correction => ({ primary: "CALCULATE", secondary: ["REMEMBER", "INTERPRET"], objectives: [objective],
  subskill: "triangle-area", operation: "calculate", limitation: "One numerical response on a single surplus level; no displayed graph, independent secondary-pillar marks or change-in-surplus evidence. Repeated templates do not establish broad independent coverage." });
const expenditureArithmetic = { scope: "limited-question" as const,
  limitation: "Expenditure arithmetic only: computing price times quantity does not establish the relationship between PED and expenditure direction." };
export const LOCAL_ACADEMIC_CORRECTIONS: Readonly<Record<string, Correction>> = {
  "ec9708-1.3-lab-23-v1": understand(["1.3.1"], "Labour recognition alone selects this paired answer; physical capital is not independently isolated and human capital is not assessed."),
  "ec9708-1.3-lab-9-v1": understand(["1.3.1"], "The nurse's work is labour, not evidence of acquired human capital. One paired answer supplies one scoring opportunity."),
  "ec9708-1.3-verification-13-v1": understand(["1.3.1"], "Recognising natural land alone selects the paired answer; neither human capital nor all factors are independently assessed."),
  "ec9708-1.3-verification-6-v1": understand(["1.3.1"], "Work hours distinguish labour from equipment, not labour from acquired human capital."),
  "ec9708-1.6-verification-2-v1": understand(["1.6.1"], "Only the zero-price versus scarcity distinction is sampled; no complete private/public-good classification or evaluation."),
  "ec9708-1.6-verification-5-v1": understand(["1.6.2"], "Password access establishes excludability only, not non-rivalry or the complete public/private-good distinction."),
  "ec9708-1.3-verification-9-v1": understand(["1.3.2"], "Acquired skill recognition is narrow distinction evidence, not an independently assessed comparison or explanation."),
  "ec9708-1.5-lab-11-v1": understand(["1.5.1"], "Movement along the frontier assumes unchanged resources and technology; no actual diagram or new production decision is assessed."),
  "ec9708-1.5-understanding-1-v1": { ...understand(["1.5.1", "1.5.4"], "One joint response recognises improved resource utilisation; no independent forecast, visual reading or separate objective marks.", []), subskill: "conceptual-relationship", operation: "explain-relationship" },
  "ec9708-1.6-lab-13-v1": remember("1.6.2", "Only non-rivalry recognition; non-excludability and the free-rider mechanism are not assessed."),
  "ec9708-1.6-verification-14-v1": remember("1.6.2", "Retrieves the meaning of non-rivalry, not a causal account of provision incentives or market failure."),
  "ec9708-2.2-verification-2-v1": { primary: "CALCULATE", secondary: ["REMEMBER", "INTERPRET"], objectives: ["2.2.2", "2.2.3"], subskill: "percentage-change-ratio", operation: "calculate", limitation: "Supplied percentages do not assess base construction. The unique coefficient and normal-good category form one composite response, not independent operations." },
  "ec9708-2.3-lab-15-v1": remember("2.3.3", "Definition recognition of unit elasticity, not calculation, novel proportional reasoning or supply change over time."),
  "ec9708-2.3-lab-3-v1": { ...understand(["2.3.3"], "Modest conceptual recognition, possibly recalled; no actual graph reading or independent interpretation mark."), subskill: "conceptual-relationship", operation: "explain-relationship" },
  "ec9708-2.5-lab-13-v1": surplus("2.5.1"),
  "ec9708-2.5-lab-14-v1": surplus("2.5.2"),
  "ec9708-2.5-lab-2-v1": surplus("2.5.1"),
  "ec9708-2.5-lab-25-v1": surplus("2.5.1"),
  "ec9708-2.5-lab-26-v1": surplus("2.5.2"),
  "ec9708-2.5-lab-3-v1": surplus("2.5.2"),
  "ec9708-2.5-verification-11-v1": surplus("2.5.1"),
  "ec9708-2.5-verification-12-v1": surplus("2.5.2"),
  "ec9708-2.5-verification-15-v1": surplus("2.5.1"),
  "ec9708-2.5-verification-2-v1": surplus("2.5.1"),
  "ec9708-2.5-verification-3-v1": surplus("2.5.2"),
  "ec9708-1.3-lab-19-v1": understand(["1.3.2"], "Recognises training as human capital versus equipment as physical capital; not evidence of evaluating an investment or all factor categories."),
  "ec9708-1.5-lab-20-v1": remember("1.5.2", "Retrieves the meaning of opportunity cost; no numerical trade-off, unfamiliar decision or resource-suitability explanation."),
  "ec9708-2.5-lab-20-v1": understand(["2.5.1"], "Recognises zero surplus on one marginal unit only; near-duplicate practice does not establish independent coverage or surplus changes."),
  "ec9708-2.5-lab-8-v1": understand(["2.5.1"], "Recognises zero surplus on one marginal unit only; no diagram, comparison or independent corroboration of the near-duplicate item.")
};
export const LOCAL_ACADEMIC_RESTRICTIONS: Readonly<Record<string, Readonly<{
  scope: NonNullable<TaskClassification["evidenceScope"]>; limitation: string; objectives?: readonly string[];
}>>> = {
  "ec9708-2.2-lab-8-v1": { scope: "limited-question", objectives: ["2.2.3"], limitation: "The negative sign alone selects complementarity; magnitude is not independently discriminated. No determinants, estimate-use or whole-objective conclusion." },
  "ec9708-1.6-verification-1-v1": { scope: "limited-question", limitation: "The stem supplies non-rivalry alone; non-excludability is unstated. Success does not establish both public-good characteristics." },
  "ec9708-2.2-lab-2-v1": { scope: "composite-question-only", limitation: "Intended calculation/interpretation is not separately identified: the category alone selects the answer. Supplied percentages do not test bases. Content repair pending." },
  "ec9708-2.2-verification-10-v1": { scope: "composite-question-only", limitation: "Category or unique coefficient alone selects the answer; no independently established calculation, interpretation or percentage-base construction. Content repair pending." },
  "ec9708-2.3-lab-12-v1": { scope: "composite-question-only", limitation: "Sign and relative percentage size can select the answer without exact division. No isolated calculation or interpretation evidence. Content repair pending." },
  "ec9708-1.5-lab-7-v1": { scope: "ambiguous-premise", limitation: "The other PPC output is missing from the stem. Keep the historical classification and key; the proposed Understand label belongs only to the inactive clarified replacement." },
  "ec9708-2.2-lab-4-v1": expenditureArithmetic,
  "ec9708-2.2-lab-19-v1": expenditureArithmetic,
  "ec9708-2.2-lab-26-v1": expenditureArithmetic,
  "ec9708-2.2-verification-7-v1": expenditureArithmetic,
  "ec9708-2.2-verification-12-v1": expenditureArithmetic
};
