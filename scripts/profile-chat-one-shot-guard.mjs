// No API key loading, network implementation, CLI or activation side effect.
// A future explicitly approved chat-only caller may inject the real SDK client.
import { createHash } from "node:crypto";
import { mkdir, open } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { PROFILE_CHAT_RUN_ID } from "../test-support/profileChatOneShotFixture.mjs";

export const ONE_SHOT_LIMITS = Object.freeze({ inputTokens: 4096, outputTokens: 800, reservationMicrousd: 10000, attempts: 1, timeoutMs: 15000 });
export const REVISED_PROFILE_CHAT_RUN_ID = "edulience-profile-chat-live-2026-11-17-02";
export const POST_REPAIR_AUTHORIZATION_ID = "edulience-profile-chat-live-2026-11-17-03";
export const ONE_SHOT_LEDGER_DIRECTORY = path.join(os.tmpdir(), "edulience-profile-chat-one-shot");
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const oneShotHash = value => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
export const oneShotManifestHash = ({ approvalManifestSha256: _ignored, ...preview }) => oneShotHash(preview);
export function assertOneShotApproval(preview, approval, now = Date.now()) {
  if (approval?.status !== "owner-approved" || ![PROFILE_CHAT_RUN_ID, REVISED_PROFILE_CHAT_RUN_ID].includes(preview?.runId) || approval.runId !== preview.runId ||
    approval.authorizationId !== undefined && (preview.runId !== REVISED_PROFILE_CHAT_RUN_ID || approval.authorizationId !== POST_REPAIR_AUTHORIZATION_ID) ||
    approval.manifestSha256 !== preview.approvalManifestSha256 || oneShotManifestHash(preview) !== preview.approvalManifestSha256 ||
    approval.requestSha256 !== preview.requestSha256 || approval.reservationMicrousd !== ONE_SHOT_LIMITS.reservationMicrousd ||
    !Number.isSafeInteger(approval.approvedAt) || !Number.isSafeInteger(approval.expiresAt) || now < approval.approvedAt || now >= approval.expiresAt ||
    approval.expiresAt - approval.approvedAt > 30 * 60_000 || approval.expiresAt <= approval.approvedAt || preview.approvalStatus !== "pending" ||
    preview.limits.inputTokens !== ONE_SHOT_LIMITS.inputTokens || preview.limits.outputTokens !== ONE_SHOT_LIMITS.outputTokens ||
    preview.limits.reservationMicrousd !== ONE_SHOT_LIMITS.reservationMicrousd || preview.limits.attempts !== ONE_SHOT_LIMITS.attempts ||
    preview.limits.timeoutMs !== ONE_SHOT_LIMITS.timeoutMs) throw new Error("Exact request and reservation are not owner-approved");
}

export function oneShotWireRequest(backendRequest) {
  const allowed = ["model", "instructions", "input", "store", "max_output_tokens", "text"];
  if (Object.keys(backendRequest).some(k => !allowed.includes(k)) || backendRequest.model !== "gpt-6-luna" || backendRequest.store !== false ||
    backendRequest.max_output_tokens !== ONE_SHOT_LIMITS.outputTokens || typeof backendRequest.instructions !== "string" || typeof backendRequest.input !== "string")
    throw new Error("Unreviewed backend request");
  // Luna does not support the legacy in_memory retention value. With explicit
  // mode and no breakpoints in this string-only request, no prompt cache is used.
  return { ...structuredClone(backendRequest), reasoning: { effort: "none" }, service_tier: "default", prompt_cache_options: { mode: "explicit" },
    tools: [], tool_choice: "none", parallel_tool_calls: false, stream: false, background: false, truncation: "disabled" };
}
export function oneShotCountRequest(wire) {
  return Object.fromEntries(["model", "instructions", "input", "text", "reasoning", "tools", "tool_choice", "parallel_tool_calls", "truncation"].map(k => [k, structuredClone(wire[k])]));
}

/** Crash-safe single-host exclusive claim. Never deleted/refunded on any exit.
 * All callers must share the same fixed ledger directory and run ID. This does
 * not constrain other programs holding the same provider key. */
export function createOneShotClient({ client, preview, approval, ledgerDirectory, now = Date.now }) {
  if (!client || !preview || !path.isAbsolute(ledgerDirectory)) throw new Error("Explicit one-shot configuration required");
  if (client.baseURL !== "https://api.openai.com/v1" || client.maxRetries !== 0) throw new Error("Exact provider endpoint and retry controls required");
  let used = false;
  return { responses: { create(params, options) { return { async withResponse() {
    assertOneShotApproval(preview, approval, now());
    if (path.resolve(ledgerDirectory) !== path.resolve(preview.ledgerDirectory)) throw new Error("Approved ledger path changed");
    const wire = oneShotWireRequest(params), countBody = oneShotCountRequest(wire);
    if (oneShotHash(wire) !== preview.requestSha256 || oneShotHash(preview.providerRequest) !== preview.requestSha256 ||
      oneShotHash(countBody) !== oneShotHash(preview.tokenCountRequest) || options?.maxRetries !== 0 || options.timeout !== ONE_SHOT_LIMITS.timeoutMs)
      throw new Error("Request or dispatch controls changed; new approval required");
    if (used) throw new Error("One-shot attempt already consumed"); used = true;
    await mkdir(ledgerDirectory, { recursive: true });
    const authorizationId = approval.authorizationId ?? preview.runId;
    const file = await open(path.join(ledgerDirectory, `${authorizationId}.attempt.json`), "wx", 0o600);
    try {
      await file.writeFile(JSON.stringify({ runId: preview.runId, ...(approval.authorizationId ? { authorizationId } : {}), requestSha256: preview.requestSha256,
        reservationMicrousd: ONE_SHOT_LIMITS.reservationMicrousd, attempts: 1, status: "consumed-before-any-provider-request" }) + "\n");
      await file.sync();
    } finally { await file.close(); }
    // Free preflight is sequential and also needs approval to share this exact
    // synthetic context. Failure, unknown count or an excess burns the attempt.
    const count = await client.responses.inputTokens.count(countBody, { timeout: ONE_SHOT_LIMITS.timeoutMs, maxRetries: 0 });
    if (count?.object !== "response.input_tokens" || !Number.isSafeInteger(count.input_tokens) || count.input_tokens < 1 || count.input_tokens > ONE_SHOT_LIMITS.inputTokens)
      throw new Error("Input cost ceiling cannot be confirmed; inference blocked");
    // Reserve conservatively at the highest listed cache-write input rate.
    const microusd = count.input_tokens * .25 + ONE_SHOT_LIMITS.outputTokens * .5;
    if (Math.ceil(microusd) > ONE_SHOT_LIMITS.reservationMicrousd) throw new Error("Reservation exceeded");
    assertOneShotApproval(preview, approval, now());
    return await client.responses.create(wire, { timeout: ONE_SHOT_LIMITS.timeoutMs, maxRetries: 0 }).withResponse();
  } }; } } };
}
