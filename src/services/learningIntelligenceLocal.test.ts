// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { localLearningClassificationVersion, localLearningDecisionContext, localLearningIntelligenceEnabled } from "./learningIntelligenceConfig";
import { LOCAL_ACADEMIC_TAXONOMY_VERSION as V3, PILLAR_TAXONOMY_VERSION as V2 } from "../quiz/economics9708/learningPillars";
import { conservativeLearningPolicy } from "../quiz/economics9708/learningIntelligencePolicy";
import { createTrainingDraft } from "../quiz/trainingProgress";
import { collectEconomicsResponses } from "../quiz/economics9708/collectAssessmentResponses";
import { economicsAssignments } from "../quiz/economics9708/allocation";

afterEach(() => vi.unstubAllEnvs());
function normalDevelopment() {
  const flags = Object.fromEntries(readFileSync(".env.development", "utf8").split(/\r?\n/)
    .filter(line => line.startsWith("VITE_LEARNING_INTELLIGENCE")).map(line => line.split("=", 2)));
  vi.stubEnv("DEV", true); vi.stubEnv("PROD", false);
  vi.stubEnv("VITE_LEARNING_INTELLIGENCE", flags.VITE_LEARNING_INTELLIGENCE);
  vi.stubEnv("VITE_LEARNING_INTELLIGENCE_CLASSIFICATION", flags.VITE_LEARNING_INTELLIGENCE_CLASSIFICATION);
  vi.stubEnv("VITE_TRAINING_COMPLETION_PHASE2B", "");
  return { VITE_LEARNING_INTELLIGENCE: flags.VITE_LEARNING_INTELLIGENCE,
    VITE_LEARNING_INTELLIGENCE_CLASSIFICATION: flags.VITE_LEARNING_INTELLIGENCE_CLASSIFICATION, DEV: true, PROD: false };
}
it("enables the existing v3 advisory mechanism through normal Vite development defaults", () => {
  const env = normalDevelopment();
  expect(env.VITE_LEARNING_INTELLIGENCE).toBe("six-pillars-local");
  expect(env.VITE_LEARNING_INTELLIGENCE_CLASSIFICATION).toBe("academic-candidate-3");
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    expect(localLearningIntelligenceEnabled(env, host)).toBe(true);
    expect(localLearningClassificationVersion(env, host)).toBe(V3);
  }
  const context = localLearningDecisionContext(undefined)!;
  expect(context.policy.taxonomy).toBe(V3); expect(context.source).toBe("curriculum-only");
  expect(context.policy.crossTopic).toBe("disabled");
});
it("keeps production, preview and non-loopback hosts outside the candidate regardless of supplied flags", () => {
  const env = normalDevelopment();
  for (const blocked of [{ ...env, DEV: false, PROD: true }, { ...env, DEV: false, PROD: false }, { ...env, DEV: true, PROD: true }]) {
    expect(localLearningIntelligenceEnabled(blocked, "localhost")).toBe(false);
    expect(localLearningClassificationVersion(blocked, "localhost")).toBe(V2);
  }
  expect(localLearningClassificationVersion(env, "edulience.example")).toBe(V2);
  vi.stubEnv("DEV", false); vi.stubEnv("PROD", true);
  expect(localLearningDecisionContext(undefined)).toBeUndefined();
});
it("keeps a frozen v2 policy pin intact under the v3 development default", () => {
  normalDevelopment();
  const pin = conservativeLearningPolicy();
  expect(localLearningDecisionContext(undefined, pin)?.policy).toBe(pin);
  expect(pin.taxonomy).toBe(V2);
});
it("preserves normal persisted completion payloads while allowing explicit isolated Emulator metadata", () => {
  normalDevelopment();
  const draft = createTrainingDraft({ owner: { kind: "guest" }, mode: "manual", selectedMethods: ["active-recall"], economicsTopicId: "1.5", economicsActivityVersion: "mapped-1" });
  draft.labContentSetIds = economicsAssignments(draft.selectedMethods, "lab", "1.5", "mapped-1");
  const before = structuredClone(draft);
  const ordinary = collectEconomicsResponses(draft)!;
  expect(ordinary).toBeDefined(); expect(ordinary).not.toHaveProperty("taskClassificationVersion");
  expect(draft).toEqual(before);
  vi.stubEnv("VITE_TRAINING_COMPLETION_PHASE2B", "emulator-only");
  vi.stubEnv("VITE_TRAINING_COMPLETION_PROJECT_ID", "demo-edulience-phase2a");
  vi.stubEnv("VITE_API_BASE_URL", "http://127.0.0.1:18084");
  const isolated = collectEconomicsResponses(draft)!;
  expect(isolated.taskClassificationVersion).toBe(V3);
  const { taskClassificationVersion: _version, ...answers } = isolated;
  expect(answers).toEqual(ordinary); expect(draft).toEqual(before);
});
