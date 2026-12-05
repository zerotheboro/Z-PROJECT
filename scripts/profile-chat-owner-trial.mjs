// Narrow extension of the existing local chat guard, not a new record reader.
// No SDK/key/network/activation side effects on import.
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile, readdir, mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { exclusiveJSON } from "./profile-chat-interactive-guard.mjs";
import { oneShotHash, oneShotWireRequest, oneShotCountRequest } from "./profile-chat-one-shot-guard.mjs";
import { prepareLocalRecordContext } from "./profile-chat-records.mjs";
import { educationalProfileInstructions, PROFILE_CHAT_EDUCATIONAL_SCHEMA } from "../profileChat.js";
export const OWNER_TRIAL_PROTOCOL = "authenticated-owner-records-1";
export const OWNER_TRIAL_ID = "owner-record-chat-2026-12-02-01";
export const OWNER_TRIAL_LIMITS = Object.freeze({ attempts: 10, durationMs: 3600000, inputTokens: 4096, outputTokens: 800, reservationMicrousd: 5000, totalReservationMicrousd: 50000 });
export const OWNER_TRIAL_ROOT = path.resolve(".local-profile-chat-state/owner-trials");
const read = async file => JSON.parse(await readFile(file, "utf8"));
const uidOK = uid => typeof uid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(uid);
export function assertOwnerTrialApproval(a) {
  if (a?.id !== OWNER_TRIAL_ID || a.protocol !== OWNER_TRIAL_PROTOCOL || a.status !== "owner-approved" || !uidOK(a.ownerUid) || a.projectId !== "edulience-920ba" ||
    a.model !== "gpt-6-luna" || oneShotHash(a.limits) !== oneShotHash(OWNER_TRIAL_LIMITS) || !Number.isSafeInteger(a.activatedAt) || a.expiresAt !== a.activatedAt + OWNER_TRIAL_LIMITS.durationMs ||
    a.recordsPolicy !== "explicit-per-request-owner-consent" || a.qualifiedEvidence !== "existing-authority-gates-only" || a.automaticRenewal !== false)
    throw new Error("Owner trial authorization mismatch");
}
export async function issueOwnerTrial({ ownerUid, directory = OWNER_TRIAL_ROOT, now = Date.now }) {
  if (!uidOK(ownerUid) || process.env.NODE_ENV === "production") throw new Error("Explicit local owner UID required");
  await mkdir(directory, { recursive: true });
  const activatedAt = now(), approval = { id: OWNER_TRIAL_ID, protocol: OWNER_TRIAL_PROTOCOL, status: "owner-approved", ownerUid, projectId: "edulience-920ba", model: "gpt-6-luna",
    limits: OWNER_TRIAL_LIMITS, activatedAt, expiresAt: activatedAt + OWNER_TRIAL_LIMITS.durationMs, recordsPolicy: "explicit-per-request-owner-consent", qualifiedEvidence: "existing-authority-gates-only", automaticRenewal: false };
  // Separate immutable issuance anchor. A deleted/missing session never renews.
  await exclusiveJSON(path.join(directory, `${OWNER_TRIAL_ID}.issued.json`), { approvalSha256: oneShotHash(approval), id: approval.id });
  await mkdir(path.join(directory, OWNER_TRIAL_ID));
  await exclusiveJSON(path.join(directory, OWNER_TRIAL_ID, "session.json"), approval);
  return approval;
}
export async function loadOwnerTrial(directory = OWNER_TRIAL_ROOT) {
  const approval = await read(path.join(directory, OWNER_TRIAL_ID, "session.json")); assertOwnerTrialApproval(approval);
  const anchor = await read(path.join(directory, `${OWNER_TRIAL_ID}.issued.json`));
  if (anchor.id !== approval.id || anchor.approvalSha256 !== oneShotHash(approval)) throw new Error("Owner issuance anchor unavailable or changed");
  return approval;
}
// Amend only the time condition of the original grant. Its issuance anchor,
// UID, ten attempt tickets, paid receipts and USD0.05 ceiling remain immutable.
export async function removeOwnerTrialExpiration({ ownerUid, directory = OWNER_TRIAL_ROOT, now = Date.now }) {
  if (process.env.NODE_ENV === "production") throw new Error("Local owner authorization only");
  const approval = await loadOwnerTrial(directory);
  if (ownerUid !== approval.ownerUid) throw new Error("Original approved owner required");
  const amendment = { id: approval.id, approvalSha256: oneShotHash(approval), ownerUid,
    change: "remove-wall-clock-expiration-only", authorizedAt: now(), expiresAt: null };
  await exclusiveJSON(path.join(directory, `${approval.id}.no-wall-clock.json`), amendment);
  return ownerTrialTimePolicy(approval, directory);
}
export async function ownerTrialTimePolicy(approval, directory = OWNER_TRIAL_ROOT) {
  let amendment;
  try { amendment = await read(path.join(directory, `${approval.id}.no-wall-clock.json`)); }
  catch (error) { if (error.code !== "ENOENT") throw error; return { expiresAt: approval.expiresAt, wallClockExpiration: "original" }; }
  if (amendment.id !== approval.id || amendment.approvalSha256 !== oneShotHash(approval) || amendment.ownerUid !== approval.ownerUid ||
    amendment.change !== "remove-wall-clock-expiration-only" || amendment.expiresAt !== null || !Number.isSafeInteger(amendment.authorizedAt) || amendment.authorizedAt < approval.activatedAt)
    throw new Error("Owner time amendment mismatch");
  return { expiresAt: null, wallClockExpiration: "owner-removed" };
}
export function createOwnerTrial({ approval, provider, directory = OWNER_TRIAL_ROOT, now = Date.now, allowance }) {
  assertOwnerTrialApproval(approval);
  if (provider && (provider.baseURL !== "https://api.openai.com/v1" || provider.maxRetries !== 0)) throw new Error("Pinned provider/retry configuration required");
  const folder = path.join(directory, approval.id), scope = new AsyncLocalStorage(), lock = path.join(folder, "inflight.lock");
  const attemptName = n => `attempt-${String(n).padStart(2, "0")}.json`;
  const receiptName = n => `receipt-${String(n).padStart(2, "0")}.json`;
  async function inspect(ownLock = false) {
    if (oneShotHash(await loadOwnerTrial(directory)) !== oneShotHash(approval)) throw new Error("Trial manifest changed");
    const timePolicy = await ownerTrialTimePolicy(approval, directory);
    try { await read(path.join(directory, `${approval.id}.revoked.json`)); return { available: false, reason: "revoked", turnsRemaining: 0, ...timePolicy }; }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    const names = await readdir(folder);
    if (names.some(n => n !== "session.json" && n !== "inflight.lock" && !/^(attempt|receipt)-(0[1-9]|10)\.json$/.test(n))) throw new Error("Unrecognized trial state");
    const attempts = names.filter(n => n.startsWith("attempt-")).sort();
    for (let i = 0; i < attempts.length; i++) {
      const a = await read(path.join(folder, attempts[i]));
      if (attempts[i] !== attemptName(i + 1) || a.id !== approval.id || a.number !== i + 1 || a.reservationMicrousd !== 5000 || !/^[a-f0-9]{64}$/.test(a.requestSha256) ||
        !Number.isSafeInteger(a.at) || a.at < approval.activatedAt || timePolicy.expiresAt !== null && a.at >= timePolicy.expiresAt) throw new Error("Trial ledger inconsistent");
      const receipt = await read(path.join(folder, receiptName(i + 1)));
      if (receipt.id !== approval.id || receipt.number !== a.number || receipt.requestSha256 !== a.requestSha256 || receipt.terminal !== true) throw new Error("Incomplete trial receipt");
    }
    if (names.filter(n => n.startsWith("receipt-")).length !== attempts.length) throw new Error("Orphan trial receipt");
    const expired = now() < approval.activatedAt || timePolicy.expiresAt !== null && now() >= timePolicy.expiresAt;
    return { available: !expired && attempts.length < 10 && (ownLock || !names.includes("inflight.lock")),
      reason: expired ? "expired" : attempts.length >= 10 ? "limit" : !ownLock && names.includes("inflight.lock") ? "busy" : "active",
      attemptsUsed: attempts.length, turnsRemaining: 10 - attempts.length, reservedMicrousd: attempts.length * 5000, remainingReservationMicrousd: 50000 - attempts.length * 5000, ...timePolicy };
  }
  async function status() { try { return await inspect(); } catch { return { available: false, reason: "ledger-unavailable", turnsRemaining: 0, expiresAt: approval.expiresAt }; } }
  function runWithConsent(identity, operation) {
    if (identity.uid !== approval.ownerUid || identity.namespace !== approval.projectId || identity.providerConsent !== true) throw new Error("Explicit approved-owner consent required");
    return scope.run({ identity, context: null }, operation);
  }
  function selectProfileContext(summary, question, request) {
    const current = scope.getStore(); if (!current) throw new Error("Authenticated context required");
    const selected = prepareLocalRecordContext(summary, question, request);
    selected.state.recordsShared = true;
    current.context = structuredClone(selected); return selected;
  }
  const client = { responses: { create(params, options) { return { async withResponse() {
    const current = scope.getStore(), wire = oneShotWireRequest(params), input = JSON.parse(wire.input);
    if (!current?.context || current.identity.uid !== approval.ownerUid || current.identity.namespace !== approval.projectId || current.identity.providerConsent !== true ||
      options?.maxRetries !== 0 || options?.timeout !== 15000 || Buffer.byteLength(wire.input) > 28000 ||
      wire.instructions !== educationalProfileInstructions(input.SERVER_PROFILE?.state ?? {}) ||
      oneShotHash(wire.text) !== oneShotHash({ format: { type: "json_schema", name: "edulience_profile_chat", schema: PROFILE_CHAT_EDUCATIONAL_SCHEMA, strict: true } }) ||
      Object.keys(input).sort().join(",") !== "SERVER_PROFILE,UNVERIFIED_CONVERSATION,question" ||
      typeof input.question !== "string" || input.question.length > 1200 || !Array.isArray(input.UNVERIFIED_CONVERSATION) || input.UNVERIFIED_CONVERSATION.length > 18 ||
      input.UNVERIFIED_CONVERSATION.some(m => !["user", "assistant"].includes(m.role) || Object.keys(m).sort().join(",") !== "role,text" || typeof m.text !== "string" || m.text.length > (m.role === "user" ? 1200 : 3000)) ||
      oneShotHash(input.SERVER_PROFILE.state) !== oneShotHash(current.context.state) || oneShotHash(input.SERVER_PROFILE.limitations) !== oneShotHash(current.context.limitations) ||
      !Array.isArray(input.SERVER_PROFILE.facts) || input.SERVER_PROFILE.facts.length > 12 || input.SERVER_PROFILE.facts.some(f => !current.context.facts.some(allowed => oneShotHash(f) === oneShotHash(allowed))))
      throw new Error("Unapproved owner/provider context");
    const nonce = randomUUID(); await exclusiveJSON(lock, { id: approval.id, nonce });
    let dispatched = false, uncertain = false, ticket, recorded = false;
    try {
      const state = await inspect(true); if (!state.available || !provider) throw new Error("Trial unavailable");
      if (allowance && !(await allowance(current.identity)).remaining) throw new Error("Existing message allowance exhausted");
      if (now() < approval.activatedAt || state.expiresAt !== null && now() >= state.expiresAt) throw new Error("Trial expired before dispatch");
      ticket = { id: approval.id, number: state.attemptsUsed + 1, at: now(), reservationMicrousd: 5000, requestSha256: oneShotHash(wire) };
      await exclusiveJSON(path.join(folder, attemptName(ticket.number)), ticket);
      const count = await provider.responses.inputTokens.count(oneShotCountRequest(wire), { timeout: 15000, maxRetries: 0 });
      // Conservative input rate above the documented Standard rate. No tools,
      // cache-write breakpoints, background mode, fast tier or paid fallback.
      if (count?.object !== "response.input_tokens" || !Number.isSafeInteger(count.input_tokens) || count.input_tokens < 1 || count.input_tokens > 4096 ||
        Math.ceil(count.input_tokens * .25 + 800 * .5) > 5000 || state.expiresAt !== null && now() >= state.expiresAt || now() < approval.activatedAt) throw new Error("Input/cost/expiry boundary failed");
      dispatched = true;
      const response = await provider.responses.create(wire, { timeout: 15000, maxRetries: 0 }).withResponse();
      // Persist neither student input nor output. The immutable reservation is
      // already durable; losing a response cannot authorize another dispatch.
      const usage = response.data?.usage, safeUsage = usage && [usage.input_tokens, usage.output_tokens, usage.total_tokens].every(n => Number.isSafeInteger(n) && n >= 0)
        ? { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens, total_tokens: usage.total_tokens } : null;
      await exclusiveJSON(path.join(folder, receiptName(ticket.number)), { id: approval.id, number: ticket.number, requestSha256: ticket.requestSha256, terminal: true,
        httpStatus: response.response?.status ?? 200, usage: safeUsage, finishedAt: now() }); recorded = true;
      return response;
    } catch (error) {
      uncertain = dispatched && !(Number.isInteger(error.status) && error.status >= 400 && error.status < 500 && error.status !== 408);
      if (ticket && !recorded) {
        const safeField = v => typeof v === "string" && /^[A-Za-z0-9_.\[\]-]{1,160}$/.test(v) ? v : null;
        await exclusiveJSON(path.join(folder, receiptName(ticket.number)), { id: approval.id, number: ticket.number, requestSha256: ticket.requestSha256, terminal: !uncertain,
          httpStatus: Number.isInteger(error.status) ? error.status : null, code: safeField(error.code ?? error.error?.code), param: safeField(error.param ?? error.error?.param), requestId: safeField(error.request_id), finishedAt: now() });
      }
      throw error;
    } finally {
      if (!uncertain) {
        const held = await read(lock); if (held.nonce !== nonce) throw new Error("Trial mutex changed"); await unlink(lock);
      }
    }
  } }; } } };
  return { approval, protocol: OWNER_TRIAL_PROTOCOL, ownerUid: approval.ownerUid, projectId: approval.projectId, client, status, runWithConsent, selectProfileContext };
}
