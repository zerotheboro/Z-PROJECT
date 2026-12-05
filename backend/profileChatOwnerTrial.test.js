import { expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { issueOwnerTrial, loadOwnerTrial, createOwnerTrial, OWNER_TRIAL_ID, removeOwnerTrialExpiration } from "../scripts/profile-chat-owner-trial.mjs";
import { createProfileChatService } from "../profileChat.js";
import { ownerTrialMessageQuota } from "../scripts/run-owner-profile-chat.mjs";
import { initializeLocalChatMessageQuota, createLocalMockChatMessageQuota } from "../scripts/profile-chat-message-quota.mjs";
const ownerUid = "authorized-owner-only", identity = { uid: ownerUid, namespace: "edulience-920ba", token: "verified-owner-token", providerConsent: true };
const summary = { facts: [{ id: "loaded-history-observations", label: "Task observations in loaded history", value: 3, unit: "count", source: "historical observations; not qualified evidence", definition: "Validated loaded history count", date: null }], limitations: ["Not mastery or personal effectiveness"], state: { status: "available", acceptedEvidence: "not-enabled", qualifiedPillars: "not-authorized", suggestions: [] } };
async function setup() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-owner-trial-test-")); let time = 2000000000000;
  const now = () => time, approval = await issueOwnerTrial({ directory, ownerUid, now });
  const count = vi.fn(async () => ({ object: "response.input_tokens", input_tokens: 1000 }));
  const create = vi.fn(() => ({ withResponse: async () => ({ data: { model: "gpt-6-luna", usage: { input_tokens: 1000, output_tokens: 20, total_tokens: 1020 }, output_text: JSON.stringify({ answer: "There are 3 historical Task observations.", supported: true, factIds: [summary.facts[0].id], answerKind: "profile-evidence" }) }, response: { status: 200 } }) }));
  const provider = { baseURL: "https://api.openai.com/v1", maxRetries: 0, responses: { inputTokens: { count }, create } };
  const trial = createOwnerTrial({ approval, directory, now, provider });
  const service = createProfileChatService({ enabled: true, model: "gpt-6-luna", conversationMode: "educational", now, client: trial.client, readProfile: async () => summary, selectProfileContext: trial.selectProfileContext });
  return { directory, approval, count, create, provider, trial, now, advance: ms => { time += ms; },
    ask: () => trial.runWithConsent(identity, () => service.answer(ownerUid, { question: "How many Task observations are in loaded history?", messages: [] }, identity)) };
}
it("pins owner, explicit consent, minimized server projection and the exact no-retry provider request", async () => {
  const f = await setup();
  expect(() => f.trial.runWithConsent({ ...identity, uid: "other-student" }, f.ask)).toThrow();
  expect(() => f.trial.runWithConsent({ ...identity, providerConsent: false }, f.ask)).toThrow();
  expect(f.count).not.toHaveBeenCalled();
  const result = await f.ask(); expect(result.status).toBe(200);
  expect(f.count).toHaveBeenCalledTimes(1); expect(f.create).toHaveBeenCalledTimes(1);
  const [wire, options] = f.create.mock.calls[0];
  expect(wire).toMatchObject({ model: "gpt-6-luna", max_output_tokens: 800, reasoning: { effort: "none" }, service_tier: "default", store: false, tools: [], stream: false, background: false, prompt_cache_options: { mode: "explicit" } });
  expect(options).toEqual({ timeout: 15000, maxRetries: 0 });
  expect(wire.input).not.toContain("verified-owner-token");
  const receipt = await readFile(path.join(f.directory, OWNER_TRIAL_ID, "receipt-01.json"), "utf8");
  expect(receipt).not.toMatch(/output_text|historical Task|verified-owner-token/);
  expect(await f.trial.status()).toMatchObject({ attemptsUsed: 1, turnsRemaining: 9, reservedMicrousd: 5000 });
});
it("enforces ten durable attempts and USD0.05 across reconstruction without renewal", async () => {
  const f = await setup();
  for (let i = 0; i < 10; i++) { f.advance(61000); expect((await f.ask()).status).toBe(200); }
  const rebuilt = createOwnerTrial({ approval: await loadOwnerTrial(f.directory), directory: f.directory, provider: f.provider, now: f.now });
  expect(await rebuilt.status()).toMatchObject({ available: false, attemptsUsed: 10, turnsRemaining: 0, reservedMicrousd: 50000 });
  expect((await f.ask()).status).toBe(503); expect(f.create).toHaveBeenCalledTimes(10);
  await expect(issueOwnerTrial({ directory: f.directory, ownerUid, now: f.now })).rejects.toThrow();
});
it("blocks expired sessions and excessive token preflights without inference or refunds", async () => {
  const f = await setup(); f.count.mockResolvedValue({ object: "response.input_tokens", input_tokens: 4097 });
  expect((await f.ask()).status).toBe(503); expect(f.create).not.toHaveBeenCalled();
  expect(await f.trial.status()).toMatchObject({ turnsRemaining: 9, reservedMicrousd: 5000 });
  f.advance(3600000); expect((await f.ask()).status).toBe(503);
  expect(f.count).toHaveBeenCalledTimes(1); expect((await f.trial.status()).reason).toBe("expired");
});
it("amends only the existing owner's expiry, preserving consumed tickets, receipts and budget through restarts", async () => {
  const f = await setup(); expect((await f.ask()).status).toBe(200);
  const original = await readFile(path.join(f.directory, OWNER_TRIAL_ID, "session.json"), "utf8");
  const receipt = await readFile(path.join(f.directory, OWNER_TRIAL_ID, "receipt-01.json"), "utf8");
  await expect(removeOwnerTrialExpiration({ directory: f.directory, ownerUid: "other-student", now: f.now })).rejects.toThrow();
  f.advance(3600001); expect((await f.trial.status()).reason).toBe("expired");
  await removeOwnerTrialExpiration({ directory: f.directory, ownerUid, now: f.now });
  f.advance(86400000);
  const rebuilt = createOwnerTrial({ approval: await loadOwnerTrial(f.directory), directory: f.directory, provider: f.provider, now: f.now });
  expect(await rebuilt.status()).toMatchObject({ available: true, expiresAt: null, wallClockExpiration: "owner-removed", attemptsUsed: 1, reservedMicrousd: 5000, turnsRemaining: 9 });
  expect(await readFile(path.join(f.directory, OWNER_TRIAL_ID, "session.json"), "utf8")).toBe(original);
  expect(await readFile(path.join(f.directory, OWNER_TRIAL_ID, "receipt-01.json"), "utf8")).toBe(receipt);
  expect((await f.ask()).status).toBe(200);
  for (let n = 2; n < 10; n++) { f.advance(61000); expect((await f.ask()).status).toBe(200); }
  expect(await rebuilt.status()).toMatchObject({ available: false, reason: "limit", reservedMicrousd: 50000, turnsRemaining: 0 });
  expect((await f.ask()).status).toBe(503); expect(f.create).toHaveBeenCalledTimes(10);
  await expect(removeOwnerTrialExpiration({ directory: f.directory, ownerUid, now: f.now })).rejects.toThrow();
});
it("retains the mutex and burned reservation after an ambiguous provider failure", async () => {
  const f = await setup(); f.create.mockReturnValue({ withResponse: async () => { throw new Error("uncertain transport failure"); } });
  expect((await f.ask()).status).toBe(503);
  expect(await readdir(path.join(f.directory, OWNER_TRIAL_ID))).toContain("inflight.lock");
  expect((await f.trial.status()).available).toBe(false);
  expect((await f.ask()).status).toBe(503); expect(f.create).toHaveBeenCalledTimes(1);
});
it("serializes concurrent messages before any second preflight or inference", async () => {
  const f = await setup(); let release;
  const hold = new Promise(done => { release = done; });
  f.create.mockReturnValue({ withResponse: async () => { await hold; return { data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer: "There are 3 historical Task observations.", factIds: [summary.facts[0].id], supported: true, answerKind: "profile-evidence" }) } }; } });
  const first = f.ask();
  await vi.waitFor(() => expect(f.create).toHaveBeenCalledTimes(1));
  expect((await f.ask()).status).toBe(503);
  expect(f.count).toHaveBeenCalledTimes(1); release();
  expect((await first).status).toBe(200);
  expect((await f.trial.status()).attemptsUsed).toBe(1);
});
it("preserves prior allowance files, accounts live replies separately and replays without charging twice", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-owner-quota-test-"));
  const priorDirectory = path.join(directory, "prior"), liveDirectory = path.join(directory, "live");
  await initializeLocalChatMessageQuota(priorDirectory); await initializeLocalChatMessageQuota(liveDirectory);
  const prior = createLocalMockChatMessageQuota({ directory: priorDirectory });
  const request = n => ({ namespace: identity.namespace, uid: ownerUid, requestId: `test-request-number-${n}`, request: { question: `Question ${n}` } });
  await prior.run(request(0), async () => ({ status: 200, body: { text: "Prior preview" } }));
  const quota = ownerTrialMessageQuota({ priorDirectory, liveDirectory }), operation = vi.fn(async () => ({ status: 200, body: { text: "Model response" } }));
  expect((await quota.status(identity)).remaining).toBe(9);
  for (let n = 1; n <= 9; n++) expect((await quota.run(request(n), operation)).status).toBe(200);
  expect((await quota.status(identity)).remaining).toBe(0);
  expect((await quota.run(request(9), operation)).body.replayed).toBe(true);
  expect((await quota.run(request(10), operation)).status).toBe(429);
  expect(operation).toHaveBeenCalledTimes(9); expect((await prior.status(identity)).used).toBe(1);
});
