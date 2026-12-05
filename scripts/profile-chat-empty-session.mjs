// Empty-account policy for the existing chat and durable guard. No provider SDK,
// credentials, activation or network side effects on import.
import { readFile, readdir, mkdir } from "node:fs/promises";
import path from "node:path";
import { createFirebaseProfileChatReader, createProfileChatService } from "../profileChat.js";
import { ONE_SHOT_LEDGER_DIRECTORY, oneShotHash, oneShotWireRequest, oneShotCountRequest } from "./profile-chat-one-shot-guard.mjs";
import { INTERACTIVE_ID, INTERACTIVE_LIMITS, verifyPreviousReservations, exclusiveJSON, issuedRecord, assertChatSessionNotClosed } from "./profile-chat-interactive-guard.mjs";
export const EMPTY_CHAT_ID = "edulience-profile-chat-empty-2026-11-17-01";
export const EMPTY_CHAT_UID = "profile-chat-empty-synthetic-20261117-01";
export const EMPTY_CHAT_EMAIL = "profile-chat-empty-20261117@example.invalid";
export const EMPTY_CHAT_ROOT = Object.freeze({ syntheticProfileChatEmpty: EMPTY_CHAT_ID, learningProfile: null });
export const EMPTY_CHAT_DIRECTORY = path.join(ONE_SHOT_LEDGER_DIRECTORY, EMPTY_CHAT_ID);
export const EMPTY_CHAT_LOGIN_FILE = path.join(ONE_SHOT_LEDGER_DIRECTORY, `${EMPTY_CHAT_ID}.synthetic-local-login.json`);
export const EMPTY_CHAT_BASE_LIMITS = Object.freeze({ turns: 10, durationMs: 60 * 60_000, inputTokens: 8192, outputTokens: 800,
  turnReservationMicrousd: 5000, newReservationMicrousd: 50000 });
const json = async f => JSON.parse(await readFile(f, "utf8"));
export const emptyProposalHash = ({ proposalSha256: _ignored, ...value }) => oneShotHash(value);

export async function assertEmptyChatOwner(db, uid = EMPTY_CHAT_UID) {
  if (uid !== EMPTY_CHAT_UID) throw new Error("Wrong empty synthetic owner");
  const root = db.doc(`users/${uid}`), saved = await root.get();
  if (!saved.exists || oneShotHash(saved.data()) !== oneShotHash(EMPTY_CHAT_ROOT)) throw new Error("Empty account metadata changed");
  const collections = await root.listCollections();
  if (collections.length) throw new Error("This account is no longer empty; no learning data may enter this session");
  return { rootMetadataOnly: true, subcollections: 0, testMeRecords: 0, individualRecords: 0, cumulativeEvidenceRecords: 0, latestSnapshot: false };
}
export function createEmptyChatReader(db) {
  const project = createFirebaseProfileChatReader({ getFirestore: () => db });
  return async uid => {
    await assertEmptyChatOwner(db, uid);
    const result = await project(uid);
    if (result.facts.length || result.state.status !== "empty") throw new Error("Empty reader invariant failed");
    return { ...result, limitations: ["This synthetic account has no saved learning records. Scores, activities, progress and preferences are unknown, not zero.",
      "Conversation is unverified context. No accepted-evidence access or personal effectiveness claims are enabled."] };
  };
}
export function emptyOfflineStore() {
  const root = { get: async () => ({ exists: true, data: () => ({ ...EMPTY_CHAT_ROOT }) }), listCollections: async () => [], collection: name => {
    if (!["manualTrainingSessions", "assessments"].includes(name)) throw new Error("Unexpected empty reader path");
    const q = { orderBy: () => q, limit: () => q, get: async () => ({ docs: [] }) }; return q;
  } };
  return { doc: name => { if (name !== `users/${EMPTY_CHAT_UID}`) throw new Error("Wrong empty owner"); return root; }, collection: name => {
    if (name !== "users") throw new Error("Unexpected empty namespace");
    return { doc: uid => { if (uid !== EMPTY_CHAT_UID) throw new Error("Wrong empty owner"); return root; } };
  } };
}
export async function verifyClosedChatReservations(directory = ONE_SHOT_LEDGER_DIRECTORY, now = Date.now()) {
  const prior = await verifyPreviousReservations(directory);
  const folder = path.join(directory, INTERACTIVE_ID), old = await json(path.join(folder, "session.json"));
  if (old.id !== INTERACTIVE_ID || now < old.expiresAt || oneShotHash(old.limits) !== oneShotHash(INTERACTIVE_LIMITS) ||
    oneShotHash(await json(path.join(directory, `${INTERACTIVE_ID}.issued.json`))) !== oneShotHash(issuedRecord(old)))
    throw new Error("Previous paid session is not verifiably closed");
  const names = await readdir(folder);
  if (names.includes("inflight.lock")) throw new Error("Previous inference remains uncertain");
  const allowed = new Set(["session.json", ...Array.from({ length: 5 }, (_, n) => [`turn-${String(n + 1).padStart(2, "0")}.attempt.json`, `turn-${String(n + 1).padStart(2, "0")}.result.json`]).flat()]);
  if (names.some(n => !allowed.has(n))) throw new Error("Unexpected historical ledger file");
  const count = names.filter(n => /^turn-\d{2}\.attempt\.json$/.test(n)).length;
  if (count > 5 || names.filter(n => /^turn-\d{2}\.result\.json$/.test(n)).length !== count) throw new Error("Previous turn count invalid");
  const proofs = [...prior.proofs, { id: `${INTERACTIVE_ID}/session.json`, sha256: oneShotHash(old), reservationMicrousd: 0 }];
  for (let n = 1; n <= count; n++) {
    const base = `turn-${String(n).padStart(2, "0")}`;
    const ticket = await json(path.join(folder, `${base}.attempt.json`)), receipt = await json(path.join(folder, `${base}.result.json`));
    if (ticket.sessionId !== old.id || ticket.turn !== n || ticket.reservationMicrousd !== 4000 || !/^[a-f0-9]{64}$/.test(ticket.requestSha256) ||
      !Number.isSafeInteger(ticket.reservedAt) || ticket.reservedAt < old.approvedAt || ticket.reservedAt >= old.expiresAt ||
      receipt.sessionId !== old.id || receipt.turn !== n || receipt.terminal !== true || receipt.requestSha256 !== ticket.requestSha256)
      throw new Error("Previous paid turn cannot be confirmed");
    proofs.push({ id: `${INTERACTIVE_ID}/${base}`, sha256: oneShotHash({ ticket, receipt }), reservationMicrousd: 4000 });
  }
  return { priorReservationMicrousd: prior.priorReservationMicrousd + count * 4000, proofs };
}
export async function prepareEmptyChatProposal({ previousDirectory = ONE_SHOT_LEDGER_DIRECTORY } = {}) {
  const prior = await verifyClosedChatReservations(previousDirectory);
  let wire;
  const captureOnly = { responses: { create: body => { wire = oneShotWireRequest(body); return { withResponse: async () => { throw new Error("Offline preview only"); } }; } } };
  const service = createProfileChatService({ enabled: true, model: "gpt-6-luna", conversationMode: "educational", client: captureOnly,
    readProfile: createEmptyChatReader(emptyOfflineStore()) });
  await service.answer(EMPTY_CHAT_UID, { question: "Hello. What can you help me with when I have no learning history?", messages: [] });
  if (!wire || JSON.parse(wire.input).SERVER_PROFILE.facts.length) throw new Error("Empty preview could not be confirmed");
  const proposal = { id: EMPTY_CHAT_ID, syntheticUid: EMPTY_CHAT_UID, projectId: "demo-edulience-phase2a", model: "gpt-6-luna",
    approvalStatus: "pending", liveEnabled: false, conversationMode: "educational", deadlineStartsAfterSeparateApproval: true,
    frontendURL: "http://127.0.0.1:5174/#/training/profile?view=latest", chatEndpoint: "http://127.0.0.1:18086/api/profile-chat",
    limits: { ...EMPTY_CHAT_BASE_LIMITS, cumulativeReservationMicrousd: prior.priorReservationMicrousd + 50000 },
    priorReservationMicrousd: prior.priorReservationMicrousd, priorProofs: prior.proofs,
    rootMetadata: EMPTY_CHAT_ROOT, template: { syntheticUid: EMPTY_CHAT_UID, providerRequest: wire, requestSha256: oneShotHash(wire),
      tokenCountRequest: oneShotCountRequest(wire), readableInput: JSON.parse(wire.input) },
    scope: "Fresh empty synthetic account only. Conversation is unverified context, never saved evidence. New USD0.05 maximum; no retries, fallback or renewal." };
  return { ...proposal, proposalSha256: emptyProposalHash(proposal) };
}
export function emptyChatPolicy(proposal) {
  if (proposal?.id !== EMPTY_CHAT_ID || proposal.syntheticUid !== EMPTY_CHAT_UID || proposal.approvalStatus !== "pending" || proposal.liveEnabled !== false ||
    emptyProposalHash(proposal) !== proposal.proposalSha256 || oneShotHash(proposal.limits) !== oneShotHash({ ...EMPTY_CHAT_BASE_LIMITS, cumulativeReservationMicrousd: proposal.priorReservationMicrousd + 50000 }))
    throw new Error("Empty session proposal changed");
  return { id: EMPTY_CHAT_ID, ownerUid: EMPTY_CHAT_UID, limits: proposal.limits, priorReservationMicrousd: proposal.priorReservationMicrousd,
    priorProofCount: proposal.priorProofs.length, verifyPrior: verifyClosedChatReservations, expectedPreviewHash: proposal.template.requestSha256,
    conversationMode: "educational", validateInput: input => Object.keys(input).sort().join(",") === "SERVER_PROFILE,UNVERIFIED_CONVERSATION,question" &&
      Array.isArray(input.UNVERIFIED_CONVERSATION) && input.UNVERIFIED_CONVERSATION.length <= 18 &&
      input.UNVERIFIED_CONVERSATION.every(m => m && Object.keys(m).sort().join(",") === "role,text" && ["user", "assistant"].includes(m.role) &&
        typeof m.text === "string" && m.text.length <= (m.role === "assistant" ? 3000 : 1200)) };
}
/** Not called during preparation. A separate future owner approval is required. */
export async function loadApprovedEmptySession({ proposal, ownerApproval, directory = EMPTY_CHAT_DIRECTORY, previousDirectory = ONE_SHOT_LEDGER_DIRECTORY, now = Date.now }) {
  const policy = emptyChatPolicy(proposal);
  await assertChatSessionNotClosed(previousDirectory, proposal.id);
  if (ownerApproval?.status !== "owner-approved" || ownerApproval.sessionId !== proposal.id || ownerApproval.proposalSha256 !== proposal.proposalSha256 ||
    ownerApproval.maximumNewReservationMicrousd !== 50000 || !Number.isSafeInteger(ownerApproval.approvedAt) || !Number.isSafeInteger(ownerApproval.expiresAt) ||
    ownerApproval.expiresAt - ownerApproval.approvedAt !== policy.limits.durationMs || now() < ownerApproval.approvedAt || now() >= ownerApproval.expiresAt)
    throw new Error("Separate fresh owner approval is required; inference remains disabled");
  const prior = await verifyClosedChatReservations(previousDirectory, now());
  if (oneShotHash(prior.proofs) !== oneShotHash(proposal.priorProofs)) throw new Error("Historical reservations changed");
  const approval = { id: proposal.id, status: "owner-approved", ownerUid: EMPTY_CHAT_UID, model: "gpt-6-luna", limits: policy.limits,
    approvedAt: ownerApproval.approvedAt, expiresAt: ownerApproval.expiresAt, priorReservationMicrousd: prior.priorReservationMicrousd,
    priorProofs: prior.proofs, proposalSha256: proposal.proposalSha256 };
  try {
    const old = await json(path.join(directory, "session.json"));
    if (oneShotHash(old) !== oneShotHash(approval)) throw new Error("Existing approval cannot be renewed or replaced");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await mkdir(directory, { recursive: true });
    await exclusiveJSON(path.join(previousDirectory, `${proposal.id}.issued.json`), issuedRecord(approval));
    await exclusiveJSON(path.join(directory, "session.json"), approval);
  }
  return approval;
}
