import { mkdtemp, mkdir, writeFile, readFile, rm, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { loadOrCreateInteractiveApproval, createInteractiveGuard } from "../scripts/profile-chat-interactive-guard.mjs";
const roots = [];
const preview = JSON.parse(await readFile(new URL("../PROFILE_CHAT_ONE_SHOT_REVISED_PREVIEW.json", import.meta.url), "utf8"));
const params = () => Object.fromEntries(["model", "instructions", "input", "store", "max_output_tokens", "text"].map(k => [k, structuredClone(preview.providerRequest[k])]));
const opts = { timeout: 15000, maxRetries: 0 };
afterEach(async () => { for (const dir of roots.splice(0)) {
  const relative = path.relative(path.resolve(os.tmpdir()), path.resolve(dir));
  if (!relative.startsWith("edulience-chat-interactive-test-") || relative.includes(path.sep)) throw new Error("Unsafe cleanup target");
  await rm(dir, { recursive: true, force: true });
} });
async function setup({ tokens = 1000 } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "edulience-chat-interactive-test-")); roots.push(root);
  const previousDirectory = path.join(root, "prior"), directory = path.join(root, "session"); await mkdir(previousDirectory);
  const old = "edulience-profile-chat-live-2026-11-16-01", revised = "edulience-profile-chat-live-2026-11-17-02", post = "edulience-profile-chat-live-2026-11-17-03";
  for (const id of [old, revised, post]) await writeFile(path.join(previousDirectory, `${id}.attempt.json`), JSON.stringify({
    runId: id === post ? revised : id, ...(id === post ? { authorizationId: post } : {}),
    requestSha256: id === old ? "9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0" : preview.requestSha256,
    reservationMicrousd: 10000, attempts: 1, status: "consumed-before-any-provider-request" }));
  await writeFile(path.join(previousDirectory, `${post}.result.json`), JSON.stringify({ authorizationId: post, requestSha256: preview.requestSha256,
    provider: { model: "gpt-6-luna", httpStatus: 200 }, httpStatus: 200, preflights: 1, inferenceDispatches: 1 }));
  let time = 1_800_000_000_000;
  const now = () => time;
  const approval = await loadOrCreateInteractiveApproval({ directory, previousDirectory, now });
  const count = vi.fn(async () => ({ object: "response.input_tokens", input_tokens: tokens }));
  const create = vi.fn(() => ({ withResponse: async () => ({ response: { status: 200 }, request_id: "req_mock", data: {
    id: "resp_mock", model: "gpt-6-luna", status: "completed", usage: { input_tokens: tokens, output_tokens: 50 }, output_text: "{}" } }) }));
  const client = { baseURL: "https://api.openai.com/v1", maxRetries: 0, responses: { inputTokens: { count }, create } };
  const guard = () => createInteractiveGuard({ client, preview, approval, directory, previousDirectory, now });
  return { directory, previousDirectory, approval, client, guard, count, create, now, advance: ms => { time += ms; },
    send: () => guard().client.responses.create(params(), opts).withResponse() };
}
it("allows five sequential turns across reconstructed guards, never exceeds USD0.02 new/USD0.05 cumulative, and never renews", async () => {
  const s = await setup();
  for (let i = 0; i < 5; i++) await s.send();
  expect(await s.guard().status()).toMatchObject({ available: false, reason: "limit", turnsUsed: 5, turnsRemaining: 0, reservationMicrousd: 20000, cumulativeReservationMicrousd: 50000 });
  await expect(s.send()).rejects.toThrow(); expect(s.count).toHaveBeenCalledTimes(5); expect(s.create).toHaveBeenCalledTimes(5);
  s.advance(1000); expect(await loadOrCreateInteractiveApproval({ directory: s.directory, previousDirectory: s.previousDirectory, now: s.now })).toEqual(s.approval);
  expect(s.create.mock.calls.every(([, o]) => o.maxRetries === 0 && o.timeout === 15000)).toBe(true);
});
it("blocks concurrent guards using the same exclusive durable mutex", async () => {
  const s = await setup(); let finish;
  s.count.mockImplementation(() => new Promise(resolve => { finish = () => resolve({ object: "response.input_tokens", input_tokens: 1000 }); }));
  const first = s.send(); await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await expect(s.send()).rejects.toMatchObject({ code: "EEXIST" }); finish(); await first;
  expect(s.create).toHaveBeenCalledTimes(1); expect((await s.guard().status()).turnsRemaining).toBe(4);
});
it("fails closed after expiry and does not reset the 30-minute deadline on restart", async () => {
  const s = await setup(); s.advance(30 * 60_000);
  expect(await s.guard().status()).toMatchObject({ available: false, reason: "expired" });
  await expect(s.send()).rejects.toThrow(); expect(s.count).not.toHaveBeenCalled();
  await expect(loadOrCreateInteractiveApproval({ directory: s.directory, previousDirectory: s.previousDirectory, now: s.now })).rejects.toThrow("expired");
});
it("never dispatches inference if expiry or input cost checks fail after preflight, and never refunds", async () => {
  const s = await setup({ tokens: 4097 }); await expect(s.send()).rejects.toThrow("ceiling");
  expect(s.create).not.toHaveBeenCalled(); expect(await s.guard().status()).toMatchObject({ turnsUsed: 1, reservationMicrousd: 4000 });
  s.count.mockImplementation(async () => { s.advance(30 * 60_000); return { object: "response.input_tokens", input_tokens: 1000 }; });
  await expect(s.send()).rejects.toThrow("expired"); expect(s.create).not.toHaveBeenCalled();
});
it("retains the mutex and consumed slot after an ambiguous paid timeout, including restart", async () => {
  const s = await setup(); s.create.mockImplementation(() => ({ withResponse: async () => { throw new Error("ambiguous timeout"); } }));
  await expect(s.send()).rejects.toThrow("timeout"); expect((await s.guard().status()).available).toBe(false);
  await expect(s.send()).rejects.toMatchObject({ code: "EEXIST" }); expect(s.create).toHaveBeenCalledTimes(1); expect(s.count).toHaveBeenCalledTimes(1);
});
it("retains the reservation and sanitized diagnostics for a definitive provider rejection", async () => {
  const s = await setup(); s.create.mockImplementation(() => ({ withResponse: async () => { throw Object.assign(new Error("mock field error"), { status: 400, param: "input", code: "invalid_parameter", requestID: "req_mock" }); } }));
  await expect(s.send()).rejects.toThrow(); expect(await s.guard().status()).toMatchObject({ available: true, turnsUsed: 1, reservationMicrousd: 4000 });
  expect(JSON.parse(await readFile(path.join(s.directory, "turn-01.result.json"), "utf8")).providerError).toMatchObject({ status: 400, param: "input", requestId: "req_mock" });
});
it("rejects altered profile context, provider controls or model before reserving or calling the provider", async () => {
  const s = await setup(), altered = params(); const input = JSON.parse(altered.input); input.SERVER_PROFILE.facts[0].value = .99; altered.input = JSON.stringify(input);
  for (const [body, options] of [[altered, opts], [{ ...params(), model: "other" }, opts], [params(), { ...opts, maxRetries: 1 }]])
    await expect(s.guard().client.responses.create(body, options).withResponse()).rejects.toThrow();
  expect(s.count).not.toHaveBeenCalled(); expect((await s.guard().status()).turnsUsed).toBe(0);
});
it("fails closed for corrupted manifests, unexpected records or unreceipted attempts", async () => {
  const s = await setup(); await writeFile(path.join(s.directory, "unexpected.json"), "{}");
  expect((await s.guard().status()).available).toBe(false); await expect(s.send()).rejects.toThrow(); expect(s.count).not.toHaveBeenCalled();
  const t = await setup(); await writeFile(path.join(t.directory, "turn-01.attempt.json"), "{}");
  expect((await t.guard().status()).available).toBe(false); await expect(t.send()).rejects.toThrow(); expect(t.count).not.toHaveBeenCalled();
  const u = await setup(); await writeFile(path.join(u.directory, "session.json"), "{}");
  expect((await u.guard().status()).available).toBe(false); await expect(u.send()).rejects.toThrow(); expect(u.count).not.toHaveBeenCalled();
});
it("fails closed if a prior consumed reservation is missing or altered", async () => {
  const s = await setup(); await writeFile(path.join(s.previousDirectory, "edulience-profile-chat-live-2026-11-16-01.attempt.json"), "{}");
  expect((await s.guard().status()).available).toBe(false); await expect(s.send()).rejects.toThrow(); expect(s.count).not.toHaveBeenCalled();
});
it("does not reissue an approval when its session manifest is lost", async () => {
  const s = await setup(); await unlink(path.join(s.directory, "session.json")); s.advance(60000);
  await expect(loadOrCreateInteractiveApproval({ directory: s.directory, previousDirectory: s.previousDirectory, now: s.now })).rejects.toMatchObject({ code: "EEXIST" });
  expect((await s.guard().status()).available).toBe(false); expect(s.count).not.toHaveBeenCalled();
});
