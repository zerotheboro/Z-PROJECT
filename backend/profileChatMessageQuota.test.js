import { mkdtemp, rm, readFile, writeFile, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { createLocalChatMessageQuota, createLocalMockChatMessageQuota, initializeLocalChatMessageQuota } from "../scripts/profile-chat-message-quota.mjs";
import { createProfileChatService, createWithheldProfileChatReader } from "../profileChat.js";
import { createRecommendationApp, AI_RECOMMENDATION_STANDARD_MODEL as model } from "../server.js";
const roots = [], servers = [];
afterEach(async () => {
  for (const server of servers.splice(0)) { server.closeAllConnections(); await new Promise(done => server.close(done)); }
  for (const folder of roots.splice(0)) {
    if (path.dirname(folder) !== path.resolve(os.tmpdir()) || !path.basename(folder).startsWith("edulience-chat-allowance-test-")) throw new Error("Unsafe test cleanup");
    await rm(folder, { recursive: true, force: true });
  }
});
async function setup() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-chat-allowance-test-")); roots.push(directory);
  await initializeLocalChatMessageQuota(directory);
  return { directory, quota: createLocalChatMessageQuota({ directory }) };
}
const owner = { namespace: "demo-edulience-phase2a", uid: "synthetic-owner-a" };
const answer = () => Promise.resolve({ status: 200, body: { text: "A mocked answer, not a live inference.", facts: [], factIds: [] } });
const message = (requestId = randomUUID(), request = { question: "Explain opportunity cost", messages: [] }) => ({ ...owner, requestId, request });
it("counts only successfully processed user requests, persists across reconstruction and blocks the eleventh", async () => {
  const { quota, directory } = await setup(), generate = vi.fn(answer);
  expect(await quota.status(owner)).toEqual({ limit: 10, used: 0, remaining: 10, reset: "none" });
  expect((await quota.run(message(), async () => ({ status: 503, body: { error: "No answer" } }))).status).toBe(503);
  expect((await quota.status(owner)).remaining).toBe(10);
  for (let i = 0; i < 10; i++) expect((await quota.run(message(), generate)).body.messageAllowance.remaining).toBe(9 - i);
  const restored = createLocalChatMessageQuota({ directory });
  expect((await restored.status(owner)).remaining).toBe(0);
  expect((await restored.run(message(), generate)).status).toBe(429);
  expect(generate).toHaveBeenCalledTimes(10);
  expect((await restored.status({ ...owner, uid: "synthetic-owner-b" })).remaining).toBe(10);
  expect((await restored.status({ ...owner, namespace: "another-project" })).remaining).toBe(10);
});
it("replays lost responses without another provider call and rejects a conflicting reuse of a request ID", async () => {
  const { quota, directory } = await setup(), request = message(), generate = vi.fn(answer);
  expect((await quota.run(request, generate)).status).toBe(200);
  expect((await quota.run(request, generate)).body).toMatchObject({ replayed: true, messageAllowance: { remaining: 9 } });
  expect((await quota.run({ ...request, request: { question: "Different question" } }, generate)).status).toBe(409);
  expect(generate).toHaveBeenCalledTimes(1);
  const restarted = createLocalChatMessageQuota({ directory });
  expect((await restarted.run(request, generate)).body.code).toBe("chat_already_processed");
  expect(generate).toHaveBeenCalledTimes(1);
  expect((await restarted.status(owner)).remaining).toBe(9);
});
it("serializes per-account concurrent processing across manager instances", async () => {
  const { quota, directory } = await setup(); await quota.status(owner);
  let release, entered;
  const active = new Promise(done => { entered = done; });
  const first = quota.run(message(), async () => { entered(); await new Promise(done => { release = done; }); return answer(); });
  await active;
  const otherProcess = createLocalChatMessageQuota({ directory });
  expect((await otherProcess.run(message(), vi.fn(answer))).status).toBe(409);
  release(); await first;
  expect((await otherProcess.status(owner)).used).toBe(1);
});
it("blocks unresolved interrupted attempts instead of silently allowing a replacement request", async () => {
  const { quota, directory } = await setup(), generate = vi.fn(answer);
  await quota.run(message(), generate);
  const folder = (await readdir(directory)).find(n => /^[a-f0-9]{64}$/.test(n));
  const receipt = (await readdir(path.join(directory, folder))).find(n => n.endsWith(".receipt.json"));
  const target = path.resolve(directory, folder, receipt);
  if (!target.startsWith(directory + path.sep) || !target.endsWith(".receipt.json")) throw new Error("Unsafe test target");
  await unlink(target); // Leave the immutable pending marker to simulate interruption.
  expect((await quota.run(message(), generate)).body.code).toBe("chat_quota_unavailable");
  expect(generate).toHaveBeenCalledTimes(1);
});
it("fails closed on missing/corrupt policy or unresolved persisted attempts instead of resetting allowance", async () => {
  const { quota, directory } = await setup(); await quota.run(message(), answer);
  const folder = (await readdir(directory)).find(n => /^[a-f0-9]{64}$/.test(n));
  const receipt = (await readdir(path.join(directory, folder))).find(n => n.endsWith(".receipt.json"));
  await writeFile(path.join(directory, folder, receipt), "corrupt");
  expect((await quota.run(message(), answer)).status).toBe(503);
  await writeFile(path.join(directory, "policy.json"), JSON.stringify({ limit: 999 }));
  await expect(quota.status(owner)).rejects.toThrow();
  await expect(initializeLocalChatMessageQuota(directory)).rejects.toThrow();
});
it("does not store user questions and never replaces a missing established account directory", async () => {
  const { quota, directory } = await setup();
  await quota.run(message(undefined, { question: "PRIVATE_QUESTION_NOT_FOR_STORAGE", messages: [] }), answer);
  const folder = (await readdir(directory)).find(n => /^[a-f0-9]{64}$/.test(n));
  for (const file of (await readdir(path.join(directory, folder))).filter(n => n.endsWith(".json")))
    expect(await readFile(path.join(directory, folder, file), "utf8")).not.toMatch(/PRIVATE_QUESTION|mocked answer/);
  const target = path.resolve(directory, folder);
  if (path.dirname(target) !== directory || !/^[a-f0-9]{64}$/.test(path.basename(target))) throw new Error("Unsafe test cleanup");
  await rm(target, { recursive: true });
  await expect(quota.status(owner)).rejects.toThrow();
  expect((await quota.run(message(), answer)).status).toBe(503);
});
it("preserves provider failure, evidence validation and safety budgets separately from the successful-message allowance", async () => {
  const { quota } = await setup(), create = vi.fn(() => ({ withResponse: async () => { throw new Error("Provider unavailable"); } }));
  const service = createProfileChatService({ client: { responses: { create } }, model, enabled: true, conversationMode: "educational",
    readProfile: createWithheldProfileChatReader(), messageQuota: quota });
  const request = message();
  expect((await service.answer(owner.uid, request.request, { namespace: owner.namespace, requestId: request.requestId })).status).toBe(503);
  expect((await quota.status(owner)).remaining).toBe(10);
  expect(create).toHaveBeenCalledTimes(1);
  expect(create.mock.calls[0][1]).toEqual({ timeout: 15000, maxRetries: 0 });
});
it("enforces authentication and account-scoped allowance at the actual existing HTTP endpoints", async () => {
  const { quota } = await setup();
  let time = Date.now();
  const client = { responses: { create: () => ({ withResponse: async () => ({ data: { model, output_text: JSON.stringify({ answer: "Mock educational explanation.", factIds: [], supported: true, answerKind: "general-explanation" }) } }) }) } };
  const app = createRecommendationApp({ profileChatEnabled: true, profileChatConversationMode: "educational", profileChatReader: createWithheldProfileChatReader(),
    profileChatMessageQuota: quota, openAIClient: client, now: () => time, verifyFirebaseToken: async token => {
      if (!["synthetic-a", "synthetic-b"].includes(token)) throw new Error("Invalid test token");
      return { uid: token, aud: owner.namespace };
    }, logger: { log() {}, warn() {}, error() {}, info() {} } });
  const server = app.listen(0, "127.0.0.1"); servers.push(server); await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/profile-chat`;
  expect((await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message().request) })).status).toBe(401);
  const access = async who => (await fetch(base + "/access", { headers: { Authorization: `Bearer ${who}` } })).json();
  expect((await access("synthetic-a")).messageAllowance.remaining).toBe(10);
  const response = await fetch(base, { method: "POST", headers: { Authorization: "Bearer synthetic-a", "Content-Type": "application/json", "X-Edulience-Chat-Request-Id": randomUUID() }, body: JSON.stringify(message().request) });
  expect(response.status).toBe(200); expect((await response.json()).messageAllowance.remaining).toBe(9);
  expect((await access("synthetic-a")).messageAllowance.remaining).toBe(9);
  expect((await access("synthetic-b")).messageAllowance.remaining).toBe(10);
  for (let i = 0; i < 9; i++) {
    time += 61000; // Exercise the fixed allowance separately from minute-rate protection.
    const next = await fetch(base, { method: "POST", headers: { Authorization: "Bearer synthetic-a", "Content-Type": "application/json", "X-Edulience-Chat-Request-Id": randomUUID() }, body: JSON.stringify(message().request) });
    expect(next.status).toBe(200);
  }
  const denied = await fetch(base, { method: "POST", headers: { Authorization: "Bearer synthetic-a", "Content-Type": "application/json", "X-Edulience-Chat-Request-Id": randomUUID() }, body: JSON.stringify(message().request) });
  expect(denied.status).toBe(429); expect((await denied.json()).code).toBe("chat_message_quota_exhausted");
  expect((await access("synthetic-b")).messageAllowance.remaining).toBe(10);
});

it("preserves established mock balances and keeps failed/preview usage separate from a real-inference ledger", async () => {
  const existing = await setup(), real = await setup();
  await existing.quota.run(message(), answer);
  const preview = createLocalMockChatMessageQuota({ directory: existing.directory });
  expect(await preview.status(owner)).toMatchObject({ used: 1, remaining: 9, accounting: "mock-preview" });
  await preview.run(message(), async () => ({ status: 503, body: { error: "Preview failed" } }));
  expect((await preview.status(owner)).remaining).toBe(9);
  const successful = await preview.run(message(), answer);
  expect(successful.body.messageAllowance).toMatchObject({ used: 2, remaining: 8, accounting: "mock-preview" });
  expect((await real.quota.status(owner)).used).toBe(0);
  const restarted = createLocalMockChatMessageQuota({ directory: existing.directory });
  expect(await restarted.status(owner)).toMatchObject({ remaining: 8, reset: "none", accounting: "mock-preview" });
  for (let i = 0; i < 8; i++) expect((await restarted.run(message(), answer)).status).toBe(200);
  expect((await restarted.run(message(), answer)).status).toBe(429);
  expect((await real.quota.status(owner)).used).toBe(0);
  expect((await restarted.status({ ...owner, uid: "another-preview-owner" })).remaining).toBe(10);
});
