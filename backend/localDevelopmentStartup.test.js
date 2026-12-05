import { afterEach, expect, it, vi } from "vitest";
import { startDevelopment, developmentChatMode } from "../scripts/dev.mjs";
afterEach(() => { process.exitCode = 0; vi.restoreAllMocks(); });
function setup() {
  const vite = { listen: vi.fn(), close: vi.fn(), printUrls: vi.fn() };
  const alias = { activate: vi.fn(), close: vi.fn() };
  return { vite, alias, options: { args: [], aliasFactory: vi.fn(async () => alias), viteFactory: vi.fn(() => vite) } };
}
it("never launches a separate Chat service, including with stale trial configuration", async () => {
  expect(developmentChatMode({VITE_PROFILE_CHAT:"owner-approved-local"})).toBe("native");
  const s=setup(), dev=await startDevelopment(s.options); await dev.stop();
  expect(s.options.viteFactory).toHaveBeenCalledOnce(); expect(s.vite.listen).toHaveBeenCalledOnce();
  expect(s.options.viteFactory.mock.calls[0][0].server).toEqual({host:"127.0.0.1",port:5173,strictPort:true});
});
it("preserves loopback alias activation and idempotent shutdown", async () => {
  const s=setup(),dev=await startDevelopment(s.options);
  expect(s.alias.activate.mock.invocationCallOrder[0]).toBeGreaterThan(s.vite.listen.mock.invocationCallOrder[0]);
  await dev.stop(); await dev.stop(); expect(s.vite.close).toHaveBeenCalledOnce(); expect(s.alias.close).toHaveBeenCalledOnce();
});
it("releases its alias after startup failure and never replaces a conflicting frontend", async () => {
  const s=setup();s.vite.listen.mockRejectedValue(Error("Port 5173 is already in use"));
  await expect(startDevelopment(s.options)).rejects.toThrow("5173");expect(s.alias.close).toHaveBeenCalledOnce();expect(s.vite.close).toHaveBeenCalledOnce();
});
it("fails before startup when the other loopback address is occupied", async () => {
  const s=setup();s.options.aliasFactory.mockRejectedValue(Error("Another frontend owns IPv6 5173"));
  await expect(startDevelopment(s.options)).rejects.toThrow("Another frontend");expect(s.options.viteFactory).not.toHaveBeenCalled();
});
it.each([["--host","0.0.0.0"],["--port","80"]])("rejects nonisolated development options %j", async (...args) => {
  const s=setup();await expect(startDevelopment({...s.options,args})).rejects.toThrow();expect(s.options.viteFactory).not.toHaveBeenCalled();
});
