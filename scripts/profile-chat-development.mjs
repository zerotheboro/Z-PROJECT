// Local mock session configuration only. No provider SDK, keys or paid authority.
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { exclusiveJSON } from "./profile-chat-interactive-guard.mjs";
import { oneShotHash } from "./profile-chat-one-shot-guard.mjs";
const read = async file => JSON.parse(await readFile(file, "utf8"));
export async function createMockProfileChatSession({ directory, id, ownerUid, now = Date.now, durationMs = 3600000, allowCreate = true }) {
  if (!path.isAbsolute(directory) || !/^[a-zA-Z0-9_-]{8,100}$/.test(id ?? "") || ownerUid !== undefined && (typeof ownerUid !== "string" || !ownerUid || ownerUid.length > 128 || /[\/\u0000-\u001f]/.test(ownerUid)) ||
    typeof allowCreate !== "boolean" || !Number.isSafeInteger(durationMs) || durationMs < 60000 || durationMs > 3600000) throw new Error("Explicit bounded mock-session configuration required");
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, "session.json"); let manifest;
  try { manifest = await read(file); }
  catch (e) {
    if (e.code !== "ENOENT" || !allowCreate) throw e;
    const activatedAt = now();
    manifest = { id, ...(ownerUid === undefined ? { authentication: "configured-firebase-projects" } : { ownerUid }), mode: "mock", paidInference: "disabled", recordsPolicy: "none", activatedAt, expiresAt: activatedAt + durationMs, durationMs };
    await exclusiveJSON(file, manifest);
  }
  if (manifest.id !== id || manifest.ownerUid !== ownerUid || manifest.mode !== "mock" || manifest.paidInference !== "disabled" || manifest.recordsPolicy !== "none" ||
    ownerUid === undefined && manifest.authentication !== "configured-firebase-projects" ||
    !Number.isSafeInteger(manifest.activatedAt) || manifest.expiresAt - manifest.activatedAt !== durationMs || manifest.durationMs !== durationMs) throw new Error("Mock session cannot be replaced or renewed");
  const status = async () => {
    try {
      if (oneShotHash(await read(file)) !== oneShotHash(manifest)) throw new Error("Mock session changed");
      try { await readFile(path.join(directory, "closed.json")); return { available: false, reason: "closed", mode: "mock", expiresAt: manifest.expiresAt }; }
      catch (e) { if (e.code !== "ENOENT") throw e; }
      const expired = now() < manifest.activatedAt || now() >= manifest.expiresAt;
      return { available: !expired, reason: expired ? "expired" : "active", mode: "mock", expiresAt: manifest.expiresAt };
    } catch { return { available: false, reason: "ledger-unavailable", mode: "mock", expiresAt: manifest.expiresAt }; }
  };
  const client = createLocalMockProfileChat(status).client;
  return { manifest, status, client, close: () => exclusiveJSON(path.join(directory, "closed.json"), { id, closedAt: now(), reason: "Explicit local mock-session closure" }) };
}

/** Normal local preview is not model-inference authorization. It stores no
 * conversation/owner state; Firebase and the durable preview allowance are
 * independently enforced on every HTTP request by the existing backend. The
 * optional status is retained only for legacy bounded mock-session replays. */
export function createLocalMockProfileChat(status = async () => ({ available: true, reason: "active", mode: "mock", expiresAt: null })) {
  const client = { responses: { create({ input }) { return { async withResponse() {
    if (!(await status()).available) throw new Error("Mock session unavailable");
    const body = JSON.parse(input);
    if (body.SERVER_PROFILE.facts.length || body.SERVER_PROFILE.state.status !== "withheld") throw new Error("Mock chat must not receive learning records");
    const personal = /\b(my|mine|best|scores?|progress|history|completed|prefer)\b/i.test(body.question);
    const answer = /how many|observations|\bcount\b/i.test(body.question) ? "Mock response — Profile context is off. Enable “Use my saved Learning Profile” to read and count your loaded history. No count has been inferred; unavailable does not mean zero."
      : personal ? "Mock response — No learning records are shared with this chat. I cannot confirm scores, completed methods, progress or personal method effectiveness."
      : /opportunity cost/i.test(body.question) ? "Mock response — Opportunity cost is the next best alternative forgone. This is a general educational example, not a claim about your Profile."
        : body.UNVERIFIED_CONVERSATION.length ? "Mock response — Earlier chat messages provide conversational context, not verified learning evidence. No saved Profile records are shared here."
          : "Mock response — The local connection works. No AI model was called and no learning records were shared.";
    return { data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer, supported: true, factIds: [], answerKind: personal ? "missing-profile-evidence" : "general-explanation" }) } };
  } }; } } };
  return { manifest: { mode: "mock", paidInference: "disabled", recordsPolicy: "none", expiresAt: null, lifecycle: "authenticated-preview" }, status, client };
}
