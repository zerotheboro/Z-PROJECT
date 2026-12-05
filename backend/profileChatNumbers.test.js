// Offline replay only. The recorded response is synthetic; no model SDK,
// provider transport, Firebase connection or authorization is used here.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createFirebaseProfileChatReader, createProfileChatService } from "../profileChat.js";
import { offlineSyntheticProfileStore, PROFILE_CHAT_SYNTHETIC_UID, PROFILE_CHAT_LOCAL_REQUEST } from "../test-support/profileChatOneShotFixture.mjs";

const saved = JSON.parse(await readFile(new URL("../test-support/profileChatRecordedResponse.json", import.meta.url), "utf8"));
const fact = { id: "lab", label: "Active Recall Lab", value: .65, unit: "ratio", correct: 13, total: 20, date: null,
  source: "saved individual practice; legacy, not verified V2 evidence", definition: "Recorded task accuracy, not mastery." };
function replay(answer, { facts = [fact], ids = ["lab"] } = {}) {
  const create = vi.fn(() => ({ withResponse: async () => ({ data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer, factIds: ids, supported: true }) } }) }));
  const read = vi.fn(async () => ({ facts, limitations: [] }));
  const service = createProfileChatService({ client: { responses: { create } }, readProfile: read, model: "gpt-6-luna", enabled: true });
  return { answer: () => service.answer("synthetic-owner", { question: "Explain this task result", messages: [] }), create, read };
}

it("accepts the exact saved approved model answer without rewriting it", async () => {
  expect(createHash("sha256").update(saved.outputText).digest("hex")).toBe("bc0511246b472862f3f6c5e436d2b4738eef9e0a74e3420775c0b951aea0a288");
  const create = vi.fn(() => ({ withResponse: async () => ({ data: { model: saved.model, output_text: saved.outputText } }) }));
  const service = createProfileChatService({ enabled: true, model: "gpt-6-luna", client: { responses: { create } },
    readProfile: createFirebaseProfileChatReader({ getFirestore: offlineSyntheticProfileStore }) });
  const result = await service.answer(PROFILE_CHAT_SYNTHETIC_UID, PROFILE_CHAT_LOCAL_REQUEST);
  expect(result.status).toBe(200);
  expect(result.body.text).toBe(JSON.parse(saved.outputText).answer);
  expect(result.body.factIds).toEqual(JSON.parse(saved.outputText).factIds);
  expect(result.body.facts).toHaveLength(1);
  expect(result.body.facts[0]).toMatchObject({ correct: 13, total: 20, value: .65, date: null });
  expect(create).toHaveBeenCalledTimes(1); // in-memory replay stub only
});

describe("version identifiers versus personal numerical claims", () => {
  it.each(["This is legacy practice, not verified V2 evidence.", "This is legacy practice, not verified v2 evidence.",
    "The evidence schema is V2.", "The schema version is V2."])("accepts a known version label: %s", async answer => {
    expect((await replay(answer).answer()).status).toBe(200);
  });
  it("supports a version found in the cited server source without granting its digits to score claims", async () => {
    const source = { ...fact, source: "legacy v3.4 schema" };
    expect((await replay("The source uses v3.4 schema.", { facts: [source] }).answer()).status).toBe(200);
    expect((await replay("Your score is 3.4%.", { facts: [source] }).answer()).status).toBe(503);
  });
  it.each(["Your result is 99%. This is not verified V2 evidence.", "This uses V99 evidence.", "Your result is V2%.",
    "You scored V2/20.", "You answered V2 questions correctly.", "Your score is V2.", "Your result is CV99.",
    "Your result is abc99.", "Your result is V2score.", "The schema is V2%.", "The version is V2/20.",
    "The version is V2 percent."])("still rejects unsupported numbers: %s", async answer => {
    expect((await replay(answer).answer()).status).toBe(503);
  });
  it("can name the general evidence version without inventing any personal metric", async () => {
    expect((await replay("There is no verified V2 evidence available.", { facts: [], ids: [] }).answer()).status).toBe(200);
    expect((await replay("Your result is 65%; there is no verified V2 evidence available.", { facts: [], ids: [] }).answer()).status).toBe(503);
  });
});

describe("existing numerical grounding", () => {
  it.each(["The saved accuracy is 65%.", "The task score is 0.65.", "The result is 13/20.", "You answered 13 out of 20 correctly.",
    "The saved score is 65%, not proof of mastery or a best method; this is not verified V2 evidence."])("retains supported percentages and scores: %s", async answer => {
    expect((await replay(answer).answer()).status).toBe(200);
  });
  it.each(["Your accuracy is 66%.", "Your accuracy is 65.5%.", "Your result is 14/20.", "Your result is 13/21.",
    "Your task score is 0.66."])("retains rejection of fabricated percentages and scores: %s", async answer => {
    expect((await replay(answer).answer()).status).toBe(503);
  });
  it("requires score citations and does not invent missing numerator/denominator data", async () => {
    expect((await replay("Your score is 65%.", { ids: [] }).answer()).status).toBe(503);
    expect((await replay("You answered 13/20 correctly.", { facts: [{ ...fact, correct: null, total: null }] }).answer()).status).toBe(503);
    expect((await replay("Your recorded score is 65%; the question count is unavailable.", { facts: [{ ...fact, correct: null, total: null }] }).answer()).status).toBe(200);
  });
  it("does not let a known version label authorize uncited or other-owner evidence", async () => {
    expect((await replay("Your score is 65%, not verified V2 evidence.", { ids: [] }).answer()).status).toBe(503);
    expect((await replay("This is V2 evidence.", { ids: ["other-owner"] }).answer()).status).toBe(503);
  });
  it("keeps an exact cited date supported and rejects dates with absent numeric evidence", async () => {
    const dated = { ...fact, date: "2026-11-15T10:00:00.000Z" };
    expect((await replay("This task was recorded on 2026-11-15.", { facts: [dated] }).answer()).status).toBe(200);
    expect((await replay("This task was recorded on 2027-12-19.", { facts: [dated] }).answer()).status).toBe(503);
    expect((await replay("This task was recorded on 2026-11-15.").answer()).status).toBe(503);
    expect((await replay("No date is recorded; this is not verified V2 evidence.").answer()).status).toBe(200);
  });
});
