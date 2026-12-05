// Server-side curriculum projection. Explicit topic mention only; historical
// legacy task ratios never become accepted objective or pillar evidence.
import { economicsCoverageManifest } from "../quiz/economics9708/packs";
import { recommendEconomicsStudy } from "../quiz/economics9708/studyRecommendations";
import { freezeLearningPolicy } from "../quiz/economics9708/learningIntelligencePolicy";
import { LOCAL_ACADEMIC_TAXONOMY_VERSION } from "../quiz/economics9708/learningPillars";
export function profileChatCurriculumGuidance(question: string) {
  if (!/recommend|suggest|practi[cs]e|method|study next/i.test(question)) return null;
  const direct = economicsCoverageManifest.filter(t => t.status === "playable" && (new RegExp(`(?:^|[^0-9])${t.id.replace(".", "\\.")}(?![0-9])`).test(question) || question.toLowerCase().includes(t.title.toLowerCase())));
  const aliases = [ [/\bPPC\b|production possibility/i, "1.5"], [/\bPED\b|price elasticity of demand/i, "2.2"], [/\bPES\b|price elasticity of supply/i, "2.3"] ] as const;
  const ids = new Set([...direct.map(t => t.id), ...aliases.filter(([pattern]) => pattern.test(question)).map(([, id]) => id)]);
  if (ids.size !== 1) return null; // Ask for a whole topic; do not infer a weakness.
  const topicId = [...ids][0];
  const result = recommendEconomicsStudy("server-curriculum-only", topicId, [], { source: "curriculum-only", policy: { ...freezeLearningPolicy(), taxonomy: LOCAL_ACADEMIC_TAXONOMY_VERSION, crossTopic: "disabled" } });
  if (result.status !== "recommended") return null;
  const r = result.recommendation;
  return { topicId, objectiveLabel: r.objectiveLabel, methodId: r.methodId, action: r.action, explanation: r.explanation,
    primaryPillar: r.intelligence?.task.primary ?? null, secondaryPillars: r.intelligence?.task.secondary ?? [],
    basis: "curriculum-only-not-personal-method-effectiveness", acceptedEvidenceUsed: false,
    limitations: r.limitations, trainingHref: `#/training/choose?economics=${encodeURIComponent(topicId)}` };
}
