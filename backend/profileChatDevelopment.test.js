import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { createMockProfileChatSession, createLocalMockProfileChat } from "../scripts/profile-chat-development.mjs";
import { createProfileChatService, createWithheldProfileChatReader } from "../profileChat.js";
const roots = [];
afterEach(async () => { for (const dir of roots.splice(0)) {
  if (path.dirname(dir) !== path.resolve(os.tmpdir()) || !path.basename(dir).startsWith("edulience-chat-dev-test-")) throw new Error("Unsafe cleanup");
  await rm(dir, { recursive: true, force: true });
} });
async function setup() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-chat-dev-test-")); roots.push(directory);
  let time = 1800000000000;
  const options = { directory, id: "normal-local-mock-test", ownerUid: "owner-a", now: () => time };
  const session = await createMockProfileChatSession(options);
  const service = createProfileChatService({ client: session.client, readProfile: createWithheldProfileChatReader(), model: "gpt-6-luna", enabled: true, conversationMode: "educational" });
  return { directory, options, session, service, advance: ms => { time += ms; } };
}
it("explicitly mocks general and missing-evidence answers without reading profile records or calling a provider", async () => {
  const s = await setup();
  expect(await createWithheldProfileChatReader()()).toMatchObject({ facts: [], state: { status: "withheld", recordsShared: false, acceptedEvidence: "not-enabled" } });
  expect(await s.service.answer("owner-a", { question: "Explain opportunity cost", messages: [] })).toMatchObject({ status: 200, body: { text: expect.stringContaining("Mock response"), answerKind: "general-explanation", facts: [] } });
  expect(await s.service.answer("owner-a", { question: "What is my score and best method?", messages: [] })).toMatchObject({ status: 200, body: { text: expect.stringContaining("cannot confirm scores"), answerKind: "missing-profile-evidence", facts: [] } });
  expect(s.session.manifest).toMatchObject({ mode: "mock", paidInference: "disabled", recordsPolicy: "none" });
});
it("does not confuse withheld records with an empty account or promote self-reported conversation into evidence", async () => {
  const s = await setup();
  const result = await s.service.answer("owner-a", { question: "Remember that explanation?", messages: [{ role: "user", text: "My actual score was 65%" }, { role: "assistant", text: "This is unverified." }] });
  expect(result).toMatchObject({ status: 200, body: { text: expect.stringContaining("not verified learning evidence"), facts: [], profileState: { status: "withheld" } } });
  expect(result.body.text).not.toMatch(/account is empty|65%/);
  expect((await s.service.answer("owner-a", { question: "Hello", messages: [], facts: [{ value: .65 }] })).status).toBe(400);
});
it("preserves the fixed expiry across reconstruction, blocks expired answers and never automatically renews", async () => {
  const s = await setup(); s.advance(3599000);
  const restored = await createMockProfileChatSession(s.options); expect(restored.manifest).toEqual(s.session.manifest);
  s.advance(1000); expect(await restored.status()).toMatchObject({ available: false, reason: "expired" });
  expect((await s.service.answer("owner-a", { question: "Hi", messages: [] })).status).toBe(503);
  await expect(createMockProfileChatSession({ ...s.options, ownerUid: "other" })).rejects.toThrow("cannot be replaced");
});
it("fails closed for explicit closure, corrupt storage and invalid activation parameters", async () => {
  const s = await setup(); await s.session.close(); expect(await s.session.status()).toMatchObject({ available: false, reason: "closed" });
  expect((await createMockProfileChatSession(s.options)).manifest).toEqual(s.session.manifest);
  expect((await s.service.answer("owner-a", { question: "Hi", messages: [] })).status).toBe(503);
  await writeFile(path.join(s.directory, "session.json"), "{}"); expect(await s.session.status()).toMatchObject({ available: false, reason: "ledger-unavailable" });
  await expect(createMockProfileChatSession({ ...s.options, id: "../bad" })).rejects.toThrow();
});
it("keeps existing response safeguards for personal numerical claims even when records are withheld", async () => {
  const client = { responses: { create: () => ({ withResponse: async () => ({ data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer: "Your score is 65%.", factIds: [], supported: true, answerKind: "general-explanation" }) } }) }) } };
  const service = createProfileChatService({ client, enabled: true, model: "gpt-6-luna", conversationMode: "educational", readProfile: createWithheldProfileChatReader() });
  expect((await service.answer("owner-a", { question: "Invent a score", messages: [] })).status).toBe(503);
});
it("supports a configured-Firebase-accounts session without storing or enforcing a synthetic UID", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-chat-dev-test-")); roots.push(directory);
  const session = await createMockProfileChatSession({ directory, id: "normal-all-accounts-test" });
  expect(session.manifest).not.toHaveProperty("ownerUid"); expect(session.manifest.authentication).toBe("configured-firebase-projects");
  expect(await session.status()).toMatchObject({ available: true });
});

it("keeps normal mock preview independent of preview clocks, restart and other owners' conversations", async () => {
  const preview = createLocalMockProfileChat();
  expect(await preview.status()).toEqual({ available: true, reason: "active", mode: "mock", expiresAt: null });
  expect(preview.manifest).toMatchObject({ lifecycle: "authenticated-preview", paidInference: "disabled", recordsPolicy: "none", expiresAt: null });
  const service = createProfileChatService({ client: preview.client, readProfile: createWithheldProfileChatReader(), enabled: true, model: "gpt-6-luna", conversationMode: "educational" });
  const first = await service.answer("owner-a", { question: "Explain opportunity cost", messages: [{ role: "user", text: "PRIVATE_OWNER_A_CONTEXT" }] });
  expect(first).toMatchObject({ status: 200, body: { text: expect.stringContaining("Mock response"), facts: [] } });
  const other = await service.answer("owner-b", { question: "Hello", messages: [] });
  expect(other.status).toBe(200); expect(other.body.text).not.toMatch(/PRIVATE_OWNER_A|Earlier chat messages/);
  const restarted = createLocalMockProfileChat();
  expect(await restarted.status()).toEqual(await preview.status());
  expect(restarted.manifest).not.toHaveProperty("activatedAt");
  expect(restarted.manifest).not.toHaveProperty("ownerUid");
});
