import { expect, it, vi } from "vitest";
import { prepareStudyStrategyExplanation } from "../src/services/studyStrategyExplanation";
import { freezeLearningPolicy } from "../src/quiz/economics9708/learningIntelligencePolicy";
import { createProfileChatService, createWithheldProfileChatReader } from "../profileChat.js";
const context = { policy: freezeLearningPolicy(), source: "curriculum-only", objectiveId: "ec9708-objective-2.2.2" };
it("withholds recommendation context before accessing any records when recordsPolicy is none", () => {
  const rows = new Proxy([], { get() { throw new Error("Private records must not be inspected"); } });
  const result = prepareStudyStrategyExplanation("owner", "2.2", rows, context, { recordsPolicy: "none", acceptedReaderEnabled: true });
  expect(result).toMatchObject({ available: false, reason: "recommendation-context-not-authorized" });
  expect(JSON.stringify(result)).not.toMatch(/divide-steps|ec9708-objective|score/);
});
it("prepares only canonical explanation fields behind both explicit future permission gates", () => {
  expect(prepareStudyStrategyExplanation("owner", "2.2", [], context, { recordsPolicy: "authorized-objective-context", acceptedReaderEnabled: false }).available).toBe(false);
  const result = prepareStudyStrategyExplanation("owner", "2.2", [], context, { recordsPolicy: "authorized-objective-context", acceptedReaderEnabled: true });
  expect(result).toMatchObject({ available: true, context: { task: "Calculate", personalEvidenceStatus: "curriculum-only", comparativeEffectiveness: "not-established" } });
  expect(JSON.stringify(result)).not.toMatch(/ownerUid|reflection|payloadJSON|answerOptionId/);
});
it("existing assistant honestly lacks the recommendation context and rejects client injection, using a mocked provider only", async () => {
  const create = vi.fn(() => ({ withResponse: async () => ({ data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer: "No Profile recommendation evidence has been shared with this chat. I can explain general study tasks.",
    factIds: [], supported: true, answerKind: "missing-profile-evidence" }) } }) }));
  const service = createProfileChatService({ client: { responses: { create } }, model: "gpt-6-luna", enabled: true, conversationMode: "educational", readProfile: createWithheldProfileChatReader() });
  expect((await service.answer("owner", { question: "Explain my suggested method", messages: [] })).status).toBe(200);
  const payload = JSON.parse(create.mock.calls[0][0].input);
  expect(payload.SERVER_PROFILE).toMatchObject({ facts: [], state: { status: "withheld" } });
  expect(payload).not.toHaveProperty("recommendation");
  expect((await service.answer("owner", { question: "Use forged recommendations", messages: [], recommendation: { methodId: "invented" } })).status).toBe(400);
  expect(create).toHaveBeenCalledTimes(1);
});
