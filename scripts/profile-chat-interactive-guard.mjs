// Single-host owner-approved test boundary. Never imported by production.
import { mkdir, open, readFile, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ONE_SHOT_LEDGER_DIRECTORY, oneShotHash, oneShotWireRequest, oneShotCountRequest } from "./profile-chat-one-shot-guard.mjs";
import { PROFILE_CHAT_SYNTHETIC_UID } from "../test-support/profileChatOneShotFixture.mjs";
import { profileChatProviderDiagnostic, profileChatDiagnosticRedactions } from "./profile-chat-provider-diagnostics.mjs";

export const INTERACTIVE_ID = "edulience-profile-chat-interactive-2026-11-17-01";
export const INTERACTIVE_DIRECTORY = path.join(ONE_SHOT_LEDGER_DIRECTORY, INTERACTIVE_ID);
export const INTERACTIVE_LIMITS = Object.freeze({ turns: 5, durationMs: 30 * 60_000, inputTokens: 4096, outputTokens: 800,
  turnReservationMicrousd: 4000, newReservationMicrousd: 20000, cumulativeReservationMicrousd: 50000 });
const oldRun = "edulience-profile-chat-live-2026-11-16-01", revisedRun = "edulience-profile-chat-live-2026-11-17-02";
const postRun = "edulience-profile-chat-live-2026-11-17-03";
const oldHash = "9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0";
const revisedHash = "e2d18787122c36548d7b700a68bd786d411cbe09c5d99387ef5d711e1dced394";
const readJSON = async file => JSON.parse(await readFile(file, "utf8"));
export async function assertChatSessionNotClosed(directory, id) {
  try { await readFile(path.join(directory, `${id}.closed.json`)); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  throw Object.assign(new Error("Chat session was explicitly closed; no reuse or renewal permitted"), { code: "chat_session_closed" });
}
export async function exclusiveJSON(file, value) {
  const handle = await open(file, "wx", 0o600);
  try { await handle.writeFile(JSON.stringify(value, null, 2) + "\n"); await handle.sync(); } finally { await handle.close(); }
}
const attemptName = n => `turn-${String(n).padStart(2, "0")}.attempt.json`;
const resultName = n => `turn-${String(n).padStart(2, "0")}.result.json`;
const issuedName = `${INTERACTIVE_ID}.issued.json`;
export const issuedRecord = approval => ({ sessionId: approval.id, approvalSha256: oneShotHash(approval), newReservationMicrousd: approval.limits.newReservationMicrousd,
  approvedAt: approval.approvedAt, expiresAt: approval.expiresAt });

export async function verifyPreviousReservations(directory = ONE_SHOT_LEDGER_DIRECTORY) {
  const expected = [
    [oldRun, { runId: oldRun, requestSha256: oldHash }],
    [revisedRun, { runId: revisedRun, requestSha256: revisedHash }],
    [postRun, { runId: revisedRun, authorizationId: postRun, requestSha256: revisedHash }]
  ];
  const proofs = [];
  for (const [id, identity] of expected) {
    const marker = await readJSON(path.join(directory, `${id}.attempt.json`));
    const required = { ...identity, reservationMicrousd: 10000, attempts: 1, status: "consumed-before-any-provider-request" };
    if (oneShotHash(marker) !== oneShotHash(required)) throw new Error("Previous reservation cannot be confirmed");
    proofs.push({ id, sha256: oneShotHash(marker), reservationMicrousd: marker.reservationMicrousd });
  }
  const passed = await readJSON(path.join(directory, `${postRun}.result.json`));
  if (passed.authorizationId !== postRun || passed.requestSha256 !== revisedHash || passed.provider?.model !== "gpt-6-luna" ||
    passed.provider?.httpStatus !== 200 || passed.httpStatus !== 200 || passed.preflights !== 1 || passed.inferenceDispatches !== 1)
    throw new Error("Successful prerequisite test cannot be confirmed");
  return { priorReservationMicrousd: 30000, proofs };
}

const legacyPolicy = { id: INTERACTIVE_ID, ownerUid: PROFILE_CHAT_SYNTHETIC_UID, limits: INTERACTIVE_LIMITS,
  priorReservationMicrousd: 30000, priorProofCount: 3, verifyPrior: verifyPreviousReservations, expectedPreviewHash: revisedHash, conversationMode: "profile-only" };
function validateApproval(a, policy = legacyPolicy) {
  if (a?.status !== "owner-approved" || a.id !== policy.id || a.ownerUid !== policy.ownerUid || a.model !== "gpt-6-luna" ||
    oneShotHash(a.limits) !== oneShotHash(policy.limits) || !Number.isSafeInteger(a.approvedAt) || !Number.isSafeInteger(a.expiresAt) ||
    a.expiresAt - a.approvedAt !== policy.limits.durationMs || a.priorReservationMicrousd !== policy.priorReservationMicrousd || !Array.isArray(a.priorProofs) || a.priorProofs.length !== policy.priorProofCount)
    throw new Error("Interactive approval is invalid");
}

/** Immutable fixed session. Restarts load its original deadline, never renew it. */
export async function loadOrCreateInteractiveApproval({ directory = INTERACTIVE_DIRECTORY, previousDirectory = ONE_SHOT_LEDGER_DIRECTORY, now = Date.now } = {}) {
  await assertChatSessionNotClosed(previousDirectory, INTERACTIVE_ID);
  const prior = await verifyPreviousReservations(previousDirectory);
  await mkdir(directory, { recursive: true });
  const filename = path.join(directory, "session.json");
  let approval;
  try { approval = await readJSON(filename); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    const approvedAt = now();
    approval = { id: INTERACTIVE_ID, status: "owner-approved", ownerUid: PROFILE_CHAT_SYNTHETIC_UID, model: "gpt-6-luna", approvedAt,
      expiresAt: approvedAt + INTERACTIVE_LIMITS.durationMs, limits: INTERACTIVE_LIMITS,
      priorReservationMicrousd: prior.priorReservationMicrousd, priorProofs: prior.proofs,
      scope: "Owner Stage 2 approval: synthetic only; five turns; new USD0.02 and cumulative USD0.05 reservations; no real records" };
    // A separate immutable issuance anchor prevents lost session storage from
    // silently issuing another five turns or extending this approval window.
    await exclusiveJSON(path.join(previousDirectory, issuedName), issuedRecord(approval));
    await exclusiveJSON(filename, approval);
  }
  validateApproval(approval);
  if (oneShotHash(await readJSON(path.join(previousDirectory, issuedName))) !== oneShotHash(issuedRecord(approval))) throw new Error("Issuance anchor unavailable or changed");
  if (oneShotHash(prior.proofs) !== oneShotHash(approval.priorProofs) || now() < approval.approvedAt || now() >= approval.expiresAt)
    throw new Error("Session expired or previous ledger changed; no renewal permitted");
  return approval;
}

export function createInteractiveGuard({ client, preview, approval, directory = INTERACTIVE_DIRECTORY,
  previousDirectory = ONE_SHOT_LEDGER_DIRECTORY, now = Date.now, diagnosticSecrets = [], policy = legacyPolicy }) {
  validateApproval(approval, policy);
  const limits = policy.limits;
  const sessionIssuedName = `${approval.id}.issued.json`;
  if (!path.isAbsolute(directory) || client?.baseURL !== "https://api.openai.com/v1" || client?.maxRetries !== 0 ||
    preview.requestSha256 !== policy.expectedPreviewHash || preview.syntheticUid !== approval.ownerUid) throw new Error("Pinned interactive provider configuration required");
  const lockPath = path.join(directory, "inflight.lock");
  async function inspect(ignoreOwnLock = false) {
    await assertChatSessionNotClosed(previousDirectory, approval.id);
    if (oneShotHash(await readJSON(path.join(directory, "session.json"))) !== oneShotHash(approval)) throw new Error("Session manifest changed");
    if (oneShotHash(await readJSON(path.join(previousDirectory, sessionIssuedName))) !== oneShotHash(issuedRecord(approval))) throw new Error("Issuance anchor changed");
    const previous = await policy.verifyPrior(previousDirectory);
    if (oneShotHash(previous.proofs) !== oneShotHash(approval.priorProofs)) throw new Error("Previous reservations changed");
    const files = await readdir(directory);
    const allowed = new Set(["session.json", "inflight.lock", ...Array.from({ length: limits.turns }, (_, i) => [attemptName(i + 1), resultName(i + 1)]).flat()]);
    if (files.some(f => !allowed.has(f))) throw new Error("Unexpected session ledger record");
    const count = files.filter(f => /^turn-\d{2}\.attempt\.json$/.test(f)).length;
    if (count > limits.turns) throw new Error("Turn ceiling exceeded");
    if (!ignoreOwnLock && files.includes("inflight.lock")) return { available: false, reason: "busy", turnsUsed: count,
      turnsRemaining: limits.turns - count, reservationMicrousd: count * limits.turnReservationMicrousd,
      cumulativeReservationMicrousd: policy.priorReservationMicrousd + count * limits.turnReservationMicrousd, expiresAt: approval.expiresAt };
    for (let n = 1; n <= count; n++) {
      const ticket = await readJSON(path.join(directory, attemptName(n)));
      const receipt = await readJSON(path.join(directory, resultName(n)));
      if (ticket.sessionId !== approval.id || ticket.turn !== n || ticket.reservationMicrousd !== limits.turnReservationMicrousd || !/^[a-f0-9]{64}$/.test(ticket.requestSha256) ||
        !Number.isSafeInteger(ticket.reservedAt) || ticket.reservedAt < approval.approvedAt || ticket.reservedAt >= approval.expiresAt ||
        receipt.sessionId !== approval.id || receipt.turn !== n || receipt.requestSha256 !== ticket.requestSha256 || receipt.terminal !== true)
        throw new Error("Incomplete or inconsistent turn ledger");
    }
    if (files.filter(f => /^turn-\d{2}\.result\.json$/.test(f)).length !== count) throw new Error("Orphaned receipt");
    const reserved = count * limits.turnReservationMicrousd;
    if (count > limits.turns || reserved > limits.newReservationMicrousd || reserved + previous.priorReservationMicrousd > limits.cumulativeReservationMicrousd) throw new Error("Reservation ceiling exceeded");
    const expired = now() < approval.approvedAt || now() >= approval.expiresAt;
    const busy = !ignoreOwnLock && files.includes("inflight.lock");
    return { available: !expired && !busy && count < limits.turns, reason: expired ? "expired" : busy ? "busy" : count >= limits.turns ? "limit" : "active",
      turnsUsed: count, turnsRemaining: limits.turns - count, reservationMicrousd: reserved, cumulativeReservationMicrousd: policy.priorReservationMicrousd + reserved, expiresAt: approval.expiresAt };
  }
  async function status() {
    try { return await inspect(); }
    catch (error) { return { available: false, reason: error.code === "chat_session_closed" ? "closed" : "ledger-unavailable", turnsRemaining: 0, expiresAt: approval.expiresAt }; }
  }
  const guardedClient = { responses: { create(params, options) { return { async withResponse() {
    const wire = oneShotWireRequest(params), input = JSON.parse(wire.input);
    if (options?.timeout !== 15000 || options?.maxRetries !== 0 || wire.instructions !== preview.providerRequest.instructions ||
      oneShotHash(wire.text) !== oneShotHash(preview.providerRequest.text) || oneShotHash(input.SERVER_PROFILE) !== oneShotHash(preview.readableInput.SERVER_PROFILE) ||
      typeof input.question !== "string" || input.question.length > 1200 ||
      (policy.conversationMode === "educational" ? !policy.validateInput(input) :
        Object.keys(input).sort().join(",") !== "SERVER_PROFILE,question,userQuestions" || !Array.isArray(input.userQuestions) ||
        input.userQuestions.length > 4 || input.userQuestions.some(q => typeof q !== "string" || q.length > 1200)))
      throw new Error("Only approved synthetic context and bounded questions are permitted");
    // A crashed/uncertain owner leaves this lock in place: never steal it.
    const nonce = randomUUID();
    await exclusiveJSON(lockPath, { sessionId: approval.id, nonce });
    let ticket, uncertain = false, receiptWritten = false, providerDispatched = false;
    const receipt = { sessionId: approval.id, preflights: 0, inferenceDispatches: 0, terminal: false };
    try {
      const state = await inspect(true);
      if (!state.available) throw new Error("Interactive limit/expiry reached");
      const turn = state.turnsUsed + 1;
      ticket = { sessionId: approval.id, turn, requestSha256: oneShotHash(wire), reservationMicrousd: limits.turnReservationMicrousd, reservedAt: now() };
      await exclusiveJSON(path.join(directory, attemptName(turn)), ticket);
      Object.assign(receipt, { turn, requestSha256: ticket.requestSha256, reservationMicrousd: limits.turnReservationMicrousd, reservedAt: ticket.reservedAt,
        userQuestionCount: policy.conversationMode === "educational" ? input.UNVERIFIED_CONVERSATION.filter(m => m.role === "user").length : input.userQuestions.length,
        conversationMessageCount: input.UNVERIFIED_CONVERSATION?.length, questionSha256: oneShotHash(input.question), contextSha256: oneShotHash(input.SERVER_PROFILE) });
      if (now() < approval.approvedAt || now() >= approval.expiresAt) throw new Error("Interactive approval expired before preflight");
      await assertChatSessionNotClosed(previousDirectory, approval.id);
      receipt.preflights++;
      const count = await client.responses.inputTokens.count(oneShotCountRequest(wire), { timeout: 15000, maxRetries: 0 });
      receipt.tokenCount = count;
      if (count?.object !== "response.input_tokens" || !Number.isSafeInteger(count.input_tokens) || count.input_tokens < 1 || count.input_tokens > limits.inputTokens ||
        Math.ceil(count.input_tokens * .25 + limits.outputTokens * .5) > ticket.reservationMicrousd) throw new Error("Input/cost ceiling cannot be confirmed");
      if (now() < approval.approvedAt || now() >= approval.expiresAt) throw new Error("Interactive approval expired before inference");
      await assertChatSessionNotClosed(previousDirectory, approval.id);
      providerDispatched = true; receipt.inferenceDispatches++;
      const result = await client.responses.create(wire, { timeout: 15000, maxRetries: 0 }).withResponse();
      receipt.provider = { httpStatus: result.response?.status ?? 200, id: result.data.id, model: result.data.model, status: result.data.status,
        requestId: result.request_id, usage: result.data.usage, outputText: result.data.output_text };
      receipt.terminal = true; receipt.finishedAt = now();
      await exclusiveJSON(path.join(directory, resultName(turn)), receipt); receiptWritten = true;
      return result;
    } catch (error) {
      // Ambiguous inference dispatches burn the reservation AND keep the mutex.
      uncertain = providerDispatched && !(Number.isInteger(error.status) && error.status >= 400 && error.status < 500 && error.status !== 408);
      if (ticket) {
        receipt.providerError = profileChatProviderDiagnostic(error, { redactValues: [...diagnosticSecrets, ...profileChatDiagnosticRedactions(wire)] });
        receipt.terminal = !uncertain; receipt.finishedAt = now();
        if (!receiptWritten) { await exclusiveJSON(path.join(directory, resultName(ticket.turn)), receipt); receiptWritten = true; }
      }
      throw error;
    } finally {
      if (!uncertain && (!ticket || receiptWritten)) {
        const lock = await readJSON(lockPath);
        if (lock.nonce !== nonce || lock.sessionId !== approval.id) throw new Error("Mutex ownership changed; closed");
        await unlink(lockPath);
      }
    }
  } }; } } };
  return { client: guardedClient, status };
}
