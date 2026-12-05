import { mkdtemp, readFile, rm, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { afterEach, expect, it, vi } from "vitest";
import { prepareProfileChatOneShot } from "../scripts/prepare-profile-chat-one-shot.mjs";
import { createOneShotClient, oneShotHash, oneShotManifestHash, REVISED_PROFILE_CHAT_RUN_ID, POST_REPAIR_AUTHORIZATION_ID } from "../scripts/profile-chat-one-shot-guard.mjs";
import { PROFILE_CHAT_RUN_ID } from "../test-support/profileChatOneShotFixture.mjs";
import { createApprovedOneShotBackend } from "../scripts/profile-chat-one-shot-backend.mjs";
const dirs = [];
afterEach(async () => { for (const dir of dirs.splice(0)) {
  const relative = path.relative(path.resolve(os.tmpdir()), path.resolve(dir));
  if (!relative.startsWith("edulience-one-shot-guard-test-") || relative.includes(path.sep)) throw new Error("Unsafe test cleanup target");
  await rm(path.resolve(dir), { recursive: true, force: true });
} });
const requestParams = preview => Object.fromEntries(["model", "instructions", "input", "store", "max_output_tokens", "text"].map(k => [k, preview.providerRequest[k]]));
async function setup({ approved = true, tokens = 1000 } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "edulience-one-shot-guard-test-")); dirs.push(dir);
  const preview = { ...await prepareProfileChatOneShot(), ledgerDirectory: dir };
  preview.approvalManifestSha256 = oneShotManifestHash(preview);
  const time = Date.now();
  const approval = { status: approved ? "owner-approved" : "pending", runId: preview.runId, requestSha256: preview.requestSha256,
    manifestSha256: preview.approvalManifestSha256,
    reservationMicrousd: 10000, approvedAt: time - 100, expiresAt: time + 60000 };
  const count = vi.fn(async () => ({ object: "response.input_tokens", input_tokens: tokens }));
  const create = vi.fn(() => ({ withResponse: async () => ({ data: { model: "gpt-6-luna" } }) }));
  const client = { baseURL: "https://api.openai.com/v1", maxRetries: 0, responses: { inputTokens: { count }, create } };
  return { dir, preview, approval, client, count, create, guard: () => createOneShotClient({ client, preview, approval, ledgerDirectory: dir }),
    params: requestParams(preview), options: { timeout: 15000, maxRetries: 0 } };
}
it("builds deterministic exact backend previews offline without loading credentials or making requests", async () => {
  const a = await prepareProfileChatOneShot(), b = await prepareProfileChatOneShot();
  expect(a.requestSha256).toBe(b.requestSha256); expect(oneShotHash(a.providerRequest)).toBe(a.requestSha256);
  expect(a.liveEnabled).toBe(false); expect(a.approvalStatus).toBe("pending");
  expect(a.providerRequest).toMatchObject({ model: "gpt-6-luna", max_output_tokens: 800, reasoning: { effort: "none" }, service_tier: "default", prompt_cache_options: { mode: "explicit" }, tools: [], parallel_tool_calls: false, store: false });
  expect(a.providerRequest).not.toHaveProperty("prompt_cache_retention");
  expect(a.readableInput.SERVER_PROFILE.facts).toHaveLength(1);
  expect(a.readableInput.SERVER_PROFILE.facts[0]).toMatchObject({ value: .65, correct: 13, total: 20, date: null });
  expect(a.readableInput.question).toContain("synthetic test profile");
});
it("makes zero provider requests and creates no reservation before exact approval", async () => {
  const s = await setup({ approved: false });
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow("not owner-approved");
  expect(s.count).not.toHaveBeenCalled(); expect(s.create).not.toHaveBeenCalled();
  await expect(access(path.join(s.dir, `${PROFILE_CHAT_RUN_ID}.attempt.json`))).rejects.toThrow();
  await expect(createApprovedOneShotBackend({ preview: s.preview, approval: s.approval, client: s.client })).rejects.toThrow("not owner-approved");
});
it("requires the reviewed hash, budget, ledger path, deadline and zero-retry controls", async () => {
  const s = await setup();
  for (const [params, opts] of [[{ ...s.params, model: "another-model" }, s.options], [s.params, { ...s.options, maxRetries: 1 }], [{ ...s.params, input: "changed" }, s.options]])
    await expect(s.guard().responses.create(params, opts).withResponse()).rejects.toThrow();
  const budget = s.approval.reservationMicrousd; s.approval.reservationMicrousd = 9999;
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow(); s.approval.reservationMicrousd = budget;
  s.preview.ledgerDirectory += "-changed"; await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow(); s.preview.ledgerDirectory = s.dir;
  s.client.baseURL = "https://example.invalid/v1"; expect(s.guard).toThrow("Exact provider endpoint"); s.client.baseURL = "https://api.openai.com/v1";
  s.approval.expiresAt = Date.now() - 1; await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow();
  expect(s.count).not.toHaveBeenCalled(); expect(s.create).not.toHaveBeenCalled();
});
it("counts first, then permits exactly one inference across independent guard instances/restarts", async () => {
  const s = await setup();
  await s.guard().responses.create(s.params, s.options).withResponse();
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow();
  expect(s.count).toHaveBeenCalledTimes(1); expect(s.create).toHaveBeenCalledTimes(1);
  expect(s.count.mock.invocationCallOrder[0]).toBeLessThan(s.create.mock.invocationCallOrder[0]);
  expect(s.create.mock.calls[0]).toEqual([s.preview.providerRequest, s.options]);
  const ledger = JSON.parse(await readFile(path.join(s.dir, `${PROFILE_CHAT_RUN_ID}.attempt.json`), "utf8"));
  expect(ledger).toMatchObject({ reservationMicrousd: 10000, attempts: 1, status: "consumed-before-any-provider-request" });
});
it("binds the newly approved run to its own durable marker without renewing or replacing the consumed original", async () => {
  const s = await setup();
  await s.guard().responses.create(s.params, s.options).withResponse();
  const oldPath = path.join(s.dir, `${PROFILE_CHAT_RUN_ID}.attempt.json`), oldBytes = await readFile(oldPath, "utf8");
  const oldApproval = structuredClone(s.approval);
  s.preview.runId = REVISED_PROFILE_CHAT_RUN_ID; s.preview.approvalManifestSha256 = oneShotManifestHash(s.preview);
  await expect(createOneShotClient({ client: s.client, preview: s.preview, approval: oldApproval, ledgerDirectory: s.dir })
    .responses.create(s.params, s.options).withResponse()).rejects.toThrow("not owner-approved");
  s.approval.runId = REVISED_PROFILE_CHAT_RUN_ID; s.approval.manifestSha256 = s.preview.approvalManifestSha256;
  await s.guard().responses.create(s.params, s.options).withResponse();
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow();
  expect(s.count).toHaveBeenCalledTimes(2); expect(s.create).toHaveBeenCalledTimes(2);
  expect(await readFile(oldPath, "utf8")).toBe(oldBytes);
  expect(JSON.parse(await readFile(path.join(s.dir, `${REVISED_PROFILE_CHAT_RUN_ID}.attempt.json`), "utf8"))).toMatchObject({ runId: REVISED_PROFILE_CHAT_RUN_ID, attempts: 1, reservationMicrousd: 10000 });
});
it("binds a fresh approval to the unchanged revised preview without reusing its consumed authorization", async () => {
  const s = await setup();
  s.preview.runId = REVISED_PROFILE_CHAT_RUN_ID; s.preview.approvalManifestSha256 = oneShotManifestHash(s.preview);
  s.approval.runId = s.preview.runId; s.approval.manifestSha256 = s.preview.approvalManifestSha256;
  await s.guard().responses.create(s.params, s.options).withResponse();
  const oldPath = path.join(s.dir, `${REVISED_PROFILE_CHAT_RUN_ID}.attempt.json`), oldBytes = await readFile(oldPath, "utf8");
  const originalPreviewBytes = JSON.stringify(s.preview);
  s.approval.authorizationId = POST_REPAIR_AUTHORIZATION_ID;
  await s.guard().responses.create(s.params, s.options).withResponse();
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow();
  expect(JSON.stringify(s.preview)).toBe(originalPreviewBytes); expect(await readFile(oldPath, "utf8")).toBe(oldBytes);
  expect(s.create).toHaveBeenCalledTimes(2); expect(s.count).toHaveBeenCalledTimes(2);
  expect(JSON.parse(await readFile(path.join(s.dir, `${POST_REPAIR_AUTHORIZATION_ID}.attempt.json`), "utf8")))
    .toMatchObject({ runId: REVISED_PROFILE_CHAT_RUN_ID, authorizationId: POST_REPAIR_AUTHORIZATION_ID, attempts: 1 });
  s.approval.authorizationId = "unapproved-arbitrary-identity";
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow("not owner-approved");
});
it.each([4097, null, -1])("blocks inference for unconfirmed/excess input count %s and consumes the attempt", async tokens => {
  const s = await setup({ tokens });
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow("cost ceiling");
  expect(s.create).not.toHaveBeenCalled();
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow(); expect(s.count).toHaveBeenCalledTimes(1);
});
it("never retries or refunds an uncertain provider timeout", async () => {
  const s = await setup(); s.create.mockImplementation(() => ({ withResponse: async () => { throw new Error("timeout"); } }));
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow("timeout");
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow(); expect(s.create).toHaveBeenCalledTimes(1);
});
it("cannot start in the existing Training process or dispatch after approval expires during preflight", async () => {
  const s = await setup();
  await expect(createApprovedOneShotBackend({ preview: s.preview, approval: s.approval, client: s.client })).rejects.toThrow("separate chat-only");
  s.count.mockImplementation(async () => { s.approval.expiresAt = Date.now() - 1; return { object: "response.input_tokens", input_tokens: 1000 }; });
  await expect(s.guard().responses.create(s.params, s.options).withResponse()).rejects.toThrow("not owner-approved");
  expect(s.create).not.toHaveBeenCalled();
});
it("allows only one dispatch when two OS processes race for the same durable approval", async () => {
  const s = await setup(), moduleURL = pathToFileURL(path.resolve("scripts/profile-chat-one-shot-guard.mjs")).href;
  const code = `import {readFile,appendFile} from 'node:fs/promises';
    const {createOneShotClient}=await import(process.argv[1]);const s=JSON.parse(process.argv[2]);
    const client={baseURL:'https://api.openai.com/v1',maxRetries:0,responses:{inputTokens:{count:async()=>({object:'response.input_tokens',input_tokens:1000})},create:()=>({withResponse:async()=>{await appendFile(s.log,'dispatch\\n');return {data:{model:'gpt-6-luna'}};}})}};
    try{await createOneShotClient({...s,client,ledgerDirectory:s.dir}).responses.create(s.params,s.options).withResponse();process.exitCode=0;}catch{process.exitCode=3;}`;
  const state = JSON.stringify({ dir: s.dir, preview: s.preview, approval: s.approval, params: s.params, options: s.options, log: path.join(s.dir, "dispatch.log") });
  const run = () => new Promise((resolve, reject) => { const p = spawn(process.execPath, ["--input-type=module", "-e", code, moduleURL, state], { stdio: "ignore", windowsHide: true }); p.once("error", reject); p.once("exit", resolve); });
  expect((await Promise.all([run(), run()])).sort()).toEqual([0, 3]);
  expect((await readFile(path.join(s.dir, "dispatch.log"), "utf8")).trim().split("\n")).toHaveLength(1);
}, 15000);
