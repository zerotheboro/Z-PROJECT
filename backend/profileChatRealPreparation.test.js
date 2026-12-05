import { expect, it, vi } from "vitest";
import { createProfileChatService } from "../profileChat.js";
import { prepareLocalRecordContext } from "../scripts/profile-chat-records.mjs";
import { profileChatCurriculumGuidance } from "../src/services/profileChatGuidance.ts";
const summary = { facts: [
  { id: "loaded-history-observations", label: "Task observations in loaded history", value: 10, unit: "count", source: "validated historical records, not accepted evidence", definition: "Count of authorized loaded observations", date: null },
  { id: "other-result", label: "Another result", value: .5, unit: "ratio", source: "legacy practice", definition: "Task accuracy", date: null }
], limitations: ["Historical observations do not establish personal method effectiveness."], state: { status: "available", acceptedEvidence: "not-enabled", qualifiedPillars: "not-authorized", suggestions: [], privateExtra: "DO_NOT_SEND" } };
it("prepares the existing genuine provider payload from minimized authenticated data without invoking a model", async () => {
  const create = vi.fn(() => ({ withResponse: async () => ({ data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer: "There are 10 historical Task observations in loaded history, not qualified evidence.", factIds: ["loaded-history-observations"], supported: true, answerKind: "profile-evidence" }) } }) }));
  const readProfile = vi.fn(async () => summary), identity = { uid: "owner", namespace: "approved-project", token: "verified-owner-token" };
  const service = createProfileChatService({ client: { responses: { create } }, readProfile, model: "gpt-6-luna", enabled: true, conversationMode: "educational", selectProfileContext: prepareLocalRecordContext });
  const result = await service.answer("owner", { question: "How many Task observations are in loaded history?", messages: [] }, identity);
  expect(result.status).toBe(200); expect(readProfile).toHaveBeenCalledWith("owner", identity, { question: "How many Task observations are in loaded history?", messages: [], checkpoint: undefined });
  const [payload, options] = create.mock.calls[0];
  expect(payload).toMatchObject({ model: "gpt-6-luna", store: false, max_output_tokens: 800 });
  expect(options).toMatchObject({ timeout: 15000, maxRetries: 0 });
  expect(payload.input).not.toMatch(/DO_NOT_SEND|verified-owner-token|other-result/);
  expect(JSON.parse(payload.input).SERVER_PROFILE.state.acceptedEvidence).toBe("not-enabled");
});
it("uses the existing deterministic eligible curriculum method only for an explicit topic, without personal evidence claims", () => {
  for (const question of ["Which method should I try for PPC?", "Suggest a method for PED", "Recommend study for PES"]) {
    const guidance = profileChatCurriculumGuidance(question);
    expect(guidance).toMatchObject({ acceptedEvidenceUsed: false, basis: "curriculum-only-not-personal-method-effectiveness" });
    expect(guidance.methodId).toBeTruthy(); expect(guidance.trainingHref).toMatch(/^#\/training\/choose\?economics=/);
  }
  expect(profileChatCurriculumGuidance("Which method is best for my weakest pillar?")).toBeNull();
  expect(profileChatCurriculumGuidance("Recommend a method for PPC and PED")).toBeNull();
});
it("does not turn counts into percentage evidence or permit unsupported numerical claims", async () => {
  const service = createProfileChatService({ client: { responses: { create: () => ({ withResponse: async () => ({ data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer: "Your score was 1000%.", factIds: ["loaded-history-observations"], supported: true, answerKind: "profile-evidence" }) } }) }) } },
    readProfile: async () => summary, model: "gpt-6-luna", enabled: true, conversationMode: "educational", selectProfileContext: prepareLocalRecordContext });
  expect((await service.answer("owner", { question: "Explain Task observations", messages: [] })).status).toBe(503);
});
