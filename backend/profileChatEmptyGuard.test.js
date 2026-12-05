import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { loadOrCreateInteractiveApproval, createInteractiveGuard } from "../scripts/profile-chat-interactive-guard.mjs";
import { prepareEmptyChatProposal, emptyChatPolicy, loadApprovedEmptySession } from "../scripts/profile-chat-empty-session.mjs";
const roots = [];
const backendParams = wire => Object.fromEntries(["model", "instructions", "input", "store", "max_output_tokens", "text"].map(k => [k, structuredClone(wire[k])]));
afterEach(async () => { for (const root of roots.splice(0)) {
  if (path.dirname(root) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith("edulience-empty-guard-test-")) throw new Error("Unsafe test cleanup");
  await rm(root, { recursive: true, force: true });
} });
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), "edulience-empty-guard-test-")); roots.push(root);
  const previousDirectory = path.join(root, "prior"), directory = path.join(root, "empty"); await mkdir(previousDirectory);
  const old = "edulience-profile-chat-live-2026-11-16-01", revised = "edulience-profile-chat-live-2026-11-17-02", post = "edulience-profile-chat-live-2026-11-17-03";
  const hash = "e2d18787122c36548d7b700a68bd786d411cbe09c5d99387ef5d711e1dced394";
  for (const id of [old, revised, post]) await writeFile(path.join(previousDirectory, `${id}.attempt.json`), JSON.stringify({ runId: id === post ? revised : id,
    ...(id === post ? { authorizationId: post } : {}), requestSha256: id === old ? "9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0" : hash,
    reservationMicrousd: 10000, attempts: 1, status: "consumed-before-any-provider-request" }));
  await writeFile(path.join(previousDirectory, `${post}.result.json`), JSON.stringify({ authorizationId: post, requestSha256: hash,
    provider: { model: "gpt-6-luna", httpStatus: 200 }, httpStatus: 200, preflights: 1, inferenceDispatches: 1 }));
  await loadOrCreateInteractiveApproval({ directory: path.join(previousDirectory, "edulience-profile-chat-interactive-2026-11-17-01"), previousDirectory, now: () => 100000 });
  const proposal = await prepareEmptyChatProposal({ previousDirectory }), policy = emptyChatPolicy(proposal);
  let time = Date.now();
  const now = () => time, ownerApproval = { status: "owner-approved", sessionId: proposal.id, proposalSha256: proposal.proposalSha256,
    maximumNewReservationMicrousd: 50000, approvedAt: time, expiresAt: time + 3600000 };
  const count = vi.fn(async () => ({ object: "response.input_tokens", input_tokens: 8192 }));
  const create = vi.fn(() => ({ withResponse: async () => ({ response: { status: 200 }, data: { id: "mock", model: "gpt-6-luna", output_text: "{}" } }) }));
  const client = { baseURL: "https://api.openai.com/v1", maxRetries: 0, responses: { inputTokens: { count }, create } };
  const activate = override => loadApprovedEmptySession({ proposal, ownerApproval: override ?? ownerApproval, directory, previousDirectory, now });
  const guard = approval => createInteractiveGuard({ client, preview: proposal.template, approval, directory, previousDirectory, now, policy });
  return { proposal, policy, directory, previousDirectory, ownerApproval, activate, guard, count, create, advance: ms => { time += ms; },
    send: approval => guard(approval).client.responses.create(backendParams(proposal.template.providerRequest), { timeout: 15000, maxRetries: 0 }).withResponse() };
}
it("does not issue an authorization, reserve money or dispatch when separate owner approval is absent", async () => {
  const s = await setup();
  expect(s.proposal).toMatchObject({ approvalStatus: "pending", liveEnabled: false, limits: { turns: 10, durationMs: 3600000, newReservationMicrousd: 50000 } });
  await expect(s.activate({ status: "pending" })).rejects.toThrow("Separate fresh owner approval");
  await expect(readFile(path.join(s.directory, "session.json"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(s.count).not.toHaveBeenCalled(); expect(s.create).not.toHaveBeenCalled();
});
it("enforces ten burned attempts and USD0.05 new reservations across process reconstruction", async () => {
  const s = await setup(), a = await s.activate();
  for (let n = 0; n < 10; n++) await s.send(a);
  expect(await s.guard(a).status()).toMatchObject({ available: false, turnsUsed: 10, turnsRemaining: 0, reservationMicrousd: 50000, cumulativeReservationMicrousd: 80000 });
  await expect(s.send(a)).rejects.toThrow(); expect(s.create).toHaveBeenCalledTimes(10); expect(s.count).toHaveBeenCalledTimes(10);
});
it("expires at sixty minutes without renewal and checks expiry again after token preflight", async () => {
  const s = await setup(), a = await s.activate();
  s.count.mockImplementation(async () => { s.advance(3600000); return { object: "response.input_tokens", input_tokens: 1000 }; });
  await expect(s.send(a)).rejects.toThrow("expired"); expect(s.create).not.toHaveBeenCalled();
  expect(await s.guard(a).status()).toMatchObject({ available: false, reason: "expired", turnsUsed: 1, reservationMicrousd: 5000 });
  await expect(s.activate()).rejects.toThrow();
  await expect(s.activate({ ...s.ownerApproval, approvedAt: s.ownerApproval.approvedAt + 3600000, expiresAt: s.ownerApproval.expiresAt + 3600000 })).rejects.toThrow("cannot be renewed");
});
it("rejects fabricated context, concurrent attempts and ambiguous outcomes without retries or refunds", async () => {
  const s = await setup(), a = await s.activate();
  const altered = backendParams(s.proposal.template.providerRequest), input = JSON.parse(altered.input);
  input.SERVER_PROFILE.facts.push({ value: .65 }); altered.input = JSON.stringify(input);
  await expect(s.guard(a).client.responses.create(altered, { timeout: 15000, maxRetries: 0 }).withResponse()).rejects.toThrow(); expect(s.count).not.toHaveBeenCalled();
  let finish;
  s.create.mockImplementation(() => ({ withResponse: () => new Promise((_, reject) => { finish = () => reject(new Error("ambiguous timeout")); }) }));
  const first = s.send(a); const outcome = first.catch(e => e);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await expect(s.send(a)).rejects.toMatchObject({ code: "EEXIST" }); finish(); expect((await outcome).message).toContain("timeout");
  expect((await s.guard(a).status()).available).toBe(false); await expect(s.send(a)).rejects.toMatchObject({ code: "EEXIST" });
  expect(s.create).toHaveBeenCalledTimes(1); expect(s.count).toHaveBeenCalledTimes(1);
});
it("burns an over-limit input attempt without inference and rejects altered historical reservations", async () => {
  const s = await setup(), a = await s.activate();
  s.count.mockResolvedValue({ object: "response.input_tokens", input_tokens: 8193 });
  await expect(s.send(a)).rejects.toThrow("ceiling"); expect(s.create).not.toHaveBeenCalled();
  expect((await s.guard(a).status()).reservationMicrousd).toBe(5000);
  await writeFile(path.join(s.previousDirectory, "edulience-profile-chat-live-2026-11-17-02.attempt.json"), "{}");
  expect((await s.guard(a).status()).available).toBe(false); await expect(s.send(a)).rejects.toThrow(); expect(s.count).toHaveBeenCalledTimes(1);
});
it("permanently closes an owner-finished authorization without changing its consumed ledger", async () => {
  const s = await setup(), a = await s.activate();
  await writeFile(path.join(s.previousDirectory, `${a.id}.closed.json`), JSON.stringify({ id: a.id, reason: "Owner finished" }));
  expect(await s.guard(a).status()).toMatchObject({ available: false, reason: "closed" });
  await expect(s.send(a)).rejects.toThrow("explicitly closed");
  await expect(s.activate()).rejects.toThrow("explicitly closed");
  expect(s.create).not.toHaveBeenCalled(); expect(s.count).not.toHaveBeenCalled();
  expect(JSON.parse(await readFile(path.join(s.directory, "session.json"), "utf8"))).toEqual(a);
});
it("blocks inference if the owner closes a session during token preflight, retaining the burned reservation", async () => {
  const s = await setup(), a = await s.activate();
  s.count.mockImplementation(async () => {
    await writeFile(path.join(s.previousDirectory, `${a.id}.closed.json`), JSON.stringify({ id: a.id }));
    return { object: "response.input_tokens", input_tokens: 1000 };
  });
  await expect(s.send(a)).rejects.toThrow("explicitly closed");
  expect(s.create).not.toHaveBeenCalled(); expect(s.count).toHaveBeenCalledTimes(1);
  const ticket = JSON.parse(await readFile(path.join(s.directory, "turn-01.attempt.json"), "utf8"));
  expect(ticket.reservationMicrousd).toBe(5000);
  expect(await s.guard(a).status()).toMatchObject({ available: false, reason: "closed" });
});
