// PREVIEW ONLY. No provider import, API credential, Firebase or remote request.
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createFirebaseProfileChatReader, createProfileChatService } from "../profileChat.js";
import { PROFILE_CHAT_RUN_ID, PROFILE_CHAT_SYNTHETIC_UID, PROFILE_CHAT_SYNTHETIC_DOCUMENTS,
  PROFILE_CHAT_LOCAL_REQUEST, offlineSyntheticProfileStore } from "../test-support/profileChatOneShotFixture.mjs";
import { ONE_SHOT_LIMITS, ONE_SHOT_LEDGER_DIRECTORY, oneShotHash, oneShotManifestHash, oneShotWireRequest, oneShotCountRequest } from "./profile-chat-one-shot-guard.mjs";

export async function prepareProfileChatOneShot() {
  let providerRequest;
  const captureOnly = { responses: { create(params) { providerRequest = oneShotWireRequest(params); return { async withResponse() { throw new Error("Preview only; no inference"); } }; } } };
  const service = createProfileChatService({ client: captureOnly, enabled: true, model: "gpt-6-luna",
    readProfile: createFirebaseProfileChatReader({ getFirestore: offlineSyntheticProfileStore }) });
  await service.answer(PROFILE_CHAT_SYNTHETIC_UID, PROFILE_CHAT_LOCAL_REQUEST);
  if (!providerRequest) throw new Error("Backend did not produce a reviewable request");
  const preview = { runId: PROFILE_CHAT_RUN_ID, approvalStatus: "pending", liveEnabled: false,
    localEndpoint: "http://127.0.0.1:18085/api/profile-chat", providerEndpoint: "https://api.openai.com/v1/responses",
    tokenCountEndpoint: "https://api.openai.com/v1/responses/input_tokens", syntheticUid: PROFILE_CHAT_SYNTHETIC_UID,
    localRequest: PROFILE_CHAT_LOCAL_REQUEST, syntheticDocuments: PROFILE_CHAT_SYNTHETIC_DOCUMENTS,
    limits: ONE_SHOT_LIMITS, ledgerDirectory: ONE_SHOT_LEDGER_DIRECTORY, approvalValidityMinutes: 30, requestSha256: oneShotHash(providerRequest),
    providerRequest, tokenCountRequest: oneShotCountRequest(providerRequest),
    readableInput: JSON.parse(providerRequest.input), providerRequestBytes: Buffer.byteLength(JSON.stringify(providerRequest)),
    pricing: { checkedOn: "2026-11-16", currency: "USD", standardInputPerMillion: .10, conservativeInputPerMillion: .25, outputPerMillion: .50,
      standardCeilingBeforeTax: .0008096, conservativeCeilingBeforeTax: .001424, proposedReservationBeforeTax: .01,
      reservationState: "proposed-only-not-approved-or-debited", source: "https://developers.openai.com/api/docs/pricing" } };
  return { ...preview, approvalManifestSha256: oneShotManifestHash(preview) };
}

/** A new review artifact only. Does not renew the consumed run or its approval.
 * The original runner remains bound to the old preview and cannot run this. */
export async function prepareRevisedProfileChatOneShot() {
  const { approvalManifestSha256: _old, ...preview } = await prepareProfileChatOneShot();
  const revised = { ...preview, runId: "edulience-profile-chat-live-2026-11-17-02", preparedOn: "2026-11-17",
    supersedes: { runId: PROFILE_CHAT_RUN_ID, requestSha256: "9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0",
      manifestSha256: "ce76a1d14a127a7b6e5a141f81bb4a0eab0db1d38ff3dacc599417bb29f31a67", authorization: "consumed; never reset or reuse" },
    executionStatus: "disabled; requires separate owner approval and explicit new-run binding",
    changes: [{ removed: { prompt_cache_retention: "in_memory" }, added: { prompt_cache_options: { mode: "explicit" } },
      reason: "Legacy in_memory is unsupported for this model. Explicit mode without breakpoints avoids implicit prompt caching." }],
    serializedRequestSha256: createHash("sha256").update(JSON.stringify(preview.providerRequest)).digest("hex") };
  return { ...revised, approvalManifestSha256: oneShotManifestHash(revised) };
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("/prepare-profile-chat-one-shot.mjs")) {
  const preview = await prepareRevisedProfileChatOneShot();
  // Preserve the original approved JSON and its consumed authorization.
  await writeFile(new URL("../PROFILE_CHAT_ONE_SHOT_REVISED_PREVIEW.json", import.meta.url), JSON.stringify(preview, null, 2) + "\n");
  console.log(JSON.stringify({ liveEnabled: false, requestSha256: preview.requestSha256, approvalManifestSha256: preview.approvalManifestSha256, providerRequestBytes: preview.providerRequestBytes,
    serializedRequestSha256: preview.serializedRequestSha256, proposedReservationUSD: preview.pricing.proposedReservationBeforeTax, preview: "PROFILE_CHAT_ONE_SHOT_REVISED_PREVIEW.json" }));
}
