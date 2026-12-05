import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { chatChildEnvironment, startDevelopment, verifyChatHealth } from "../scripts/dev.mjs";
afterEach(() => { process.exitCode = 0; vi.restoreAllMocks(); });
const healthy = { service: "edulience-profile-chat", protocolVersion: 1, connected: true, transportMode: "mock", paidInference: "disabled", recordsPolicy: "none" };
function setup() {
  const child = Object.assign(new EventEmitter(), { pid: 123456, exitCode: null, signalCode: null, connected: true,
    send: vi.fn(() => { child.exitCode = 0; queueMicrotask(() => child.emit("exit", 0)); }), kill: vi.fn() });
  const vite = { listen: vi.fn(), close: vi.fn(), printUrls: vi.fn() };
  const alias = { activate: vi.fn(), close: vi.fn() };
  return { child, vite, alias, options: { args: [], aliasFactory: vi.fn(async () => alias), isListening: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    checkHealth: vi.fn(), spawnChat: vi.fn(() => child), viteFactory: vi.fn(() => vite) } };
}
it("strips provider keys, credentials, inherited activation flags and emulator overrides from the chat child", () => {
  expect(chatChildEnvironment({ PATH: "os-path", OPENAI_API_KEY: "SECRET", NODE_OPTIONS: "unsafe", PROFILE_CHAT_MODE: "owner-approved-local", FIREBASE_AUTH_EMULATOR_HOST: "wrong", GOOGLE_APPLICATION_CREDENTIALS: "private" }))
    .toEqual({ PATH: "os-path", NODE_ENV: "development", DOTENV_CONFIG_QUIET: "true", METADATA_SERVER_DETECTION: "none" });
});
it("accepts only the expected healthy mock-only records-withheld transport on an occupied port", async () => {
  const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => healthy }));
  await verifyChatHealth(fetchImpl);
  for (const changed of [{ service: "other" }, { transportMode: "live" }, { recordsPolicy: "accepted" }, { paidInference: "enabled" }])
    await expect(verifyChatHealth(async () => ({ ok: true, json: async () => ({ ...healthy, ...changed }) }))).rejects.toThrow("unexpected service");
});
it("starts and verifies chat before Vite, and stops only its own child without creating a session", async () => {
  const s = setup(), dev = await startDevelopment(s.options);
  expect(s.options.spawnChat.mock.calls[0][1]).toEqual(expect.arrayContaining(["--serve", "--local-auth-child"]));
  expect(s.options.spawnChat.mock.calls[0][1]).not.toContain("--session-id");
  expect(s.options.viteFactory.mock.invocationCallOrder[0]).toBeGreaterThan(s.options.checkHealth.mock.invocationCallOrder[0]);
  expect(s.options.viteFactory.mock.calls[0][0].server).toEqual({ host: "127.0.0.1", port: 5173, strictPort: true });
  expect(s.options.aliasFactory).toHaveBeenCalledWith(5173);
  expect(s.alias.activate.mock.invocationCallOrder[0]).toBeGreaterThan(s.vite.listen.mock.invocationCallOrder[0]);
  await dev.stop(); await dev.stop(); expect(s.child.send).toHaveBeenCalledTimes(1); expect(s.vite.close).toHaveBeenCalledTimes(1);
  expect(s.alias.close).toHaveBeenCalledTimes(1);
});
it("reuses a verified existing service without spawning or killing a duplicate", async () => {
  const s = setup(); s.options.isListening = vi.fn(async () => true);
  const dev = await startDevelopment(s.options); await dev.stop();
  expect(s.options.spawnChat).not.toHaveBeenCalled(); expect(s.child.kill).not.toHaveBeenCalled();
});
it("reports a conflicting chat port and never starts the frontend", async () => {
  const s = setup(); s.options.isListening = vi.fn(async () => true); s.options.checkHealth = vi.fn(async () => { throw new Error("unexpected service"); });
  await expect(startDevelopment(s.options)).rejects.toThrow("unexpected service");
  expect(s.options.spawnChat).not.toHaveBeenCalled(); expect(s.options.viteFactory).not.toHaveBeenCalled();
});
it("cleans up its chat child when frontend startup fails rather than leaving an orphan", async () => {
  const s = setup(); s.vite.listen.mockRejectedValue(new Error("Port 5173 is already in use"));
  await expect(startDevelopment(s.options)).rejects.toThrow("5173"); expect(s.child.send).toHaveBeenCalledTimes(1);
});
it("reports a backend exit and shuts down the frontend instead of silently leaving a broken site", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const s = setup(), dev = await startDevelopment(s.options);
  s.child.exitCode = 1; s.child.emit("exit", 1); await dev.stop();
  expect(process.exitCode).toBe(1); expect(s.vite.close).toHaveBeenCalledTimes(1);
});
it("fails before starting any service if a different frontend owns the other localhost address", async () => {
  const s = setup(); s.options.aliasFactory.mockRejectedValue(new Error("Another frontend owns IPv6 5173"));
  await expect(startDevelopment(s.options)).rejects.toThrow("Another frontend");
  expect(s.options.spawnChat).not.toHaveBeenCalled(); expect(s.options.viteFactory).not.toHaveBeenCalled();
});
