import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { createMockProfileChatSession } from "../scripts/profile-chat-development.mjs";
import { resumeLocalMockSession } from "../scripts/profile-chat-resume.mjs";
const folders = [];
afterEach(async () => { for (const folder of folders.splice(0)) {
  if (path.dirname(folder) !== path.resolve(os.tmpdir()) || !path.basename(folder).startsWith("edulience-chat-resume-test-")) throw new Error("Unsafe cleanup");
  await rm(folder, { recursive: true, force: true });
} });
async function root() { const folder = await mkdtemp(path.join(os.tmpdir(), "edulience-chat-resume-test-")); folders.push(folder); return folder; }
it("serves an unavailable transport when no authorization exists, without creating one", async () => {
  const folder = await root(), s = await resumeLocalMockSession(folder);
  expect(await s.status()).toMatchObject({ available: false, reason: "disabled" });
  expect(() => s.client.responses.create()).toThrow("No mock session");
});
it("preserves expired/closed sessions byte-for-byte and never falls back to an older active session", async () => {
  const folder = await root(), id = "latest-expired-session";
  await createMockProfileChatSession({ directory: path.join(folder, "older-active-session"), id: "older-active-session", now: () => Date.now() - 10000 });
  const latest = await createMockProfileChatSession({ directory: path.join(folder, id), id, now: () => Date.now() - 1000, durationMs: 60000 });
  await latest.close();
  const file = path.join(folder, id, "session.json"), before = await readFile(file, "utf8");
  expect(await (await resumeLocalMockSession(folder)).status()).toMatchObject({ available: false, reason: "closed" });
  expect(await readFile(file, "utf8")).toBe(before);
  const expiredRoot = await root();
  await createMockProfileChatSession({ directory: path.join(expiredRoot, id), id, now: () => Date.now() - 7200000 });
  expect(await (await resumeLocalMockSession(expiredRoot)).status()).toMatchObject({ available: false, reason: "expired" });
});
it("does not broaden owner-only approval or create a missing session during resume", async () => {
  const folder = await root();
  await createMockProfileChatSession({ directory: path.join(folder, "restricted-session"), id: "restricted-session", ownerUid: "only-owner" });
  expect(await (await resumeLocalMockSession(folder)).status()).toMatchObject({ available: false, reason: "disabled" });
  const directory = path.join(folder, "missing-session"); await mkdir(directory);
  await expect(createMockProfileChatSession({ directory, id: "missing-session", allowCreate: false })).rejects.toMatchObject({ code: "ENOENT" });
});
