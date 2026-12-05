// Fixed local account allowance, separate from provider attempts/spending and
// Suggestion quotas. No Firebase writes, model SDK, timers or reset policy.
import { mkdir, readFile, readdir, rmdir, stat } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { exclusiveJSON } from "./profile-chat-interactive-guard.mjs";
const policy = { schemaVersion: 1, product: "profile-chat", limit: 10, reset: "none" };
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const read = async file => JSON.parse(await readFile(file, "utf8"));
const error = (status, code, message) => ({ status, body: { code, error: message } });
export async function initializeLocalChatMessageQuota(directory) {
  if (!path.isAbsolute(directory)) throw new Error("Absolute local quota directory required");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  try { await exclusiveJSON(path.join(directory, "policy.json"), policy); }
  catch (e) { if (e.code !== "EEXIST") throw e; }
  if (hash(await read(path.join(directory, "policy.json"))) !== hash(policy)) throw new Error("Quota policy mismatch; no reset allowed");
}
export function createLocalChatMessageQuota({ directory }) {
  if (!path.isAbsolute(directory)) throw new Error("Absolute local quota directory required");
  const replies = new Map(); // Bounded process memory only; never persist chat text.
  async function account(namespace, uid) {
    if (typeof namespace !== "string" || !namespace || namespace.length > 100 || typeof uid !== "string" || !uid || uid.length > 128)
      throw new Error("Verified Firebase identity required");
    if (hash(await read(path.join(directory, "policy.json"))) !== hash(policy)) throw new Error("Quota policy unavailable");
    const accountHash = hash([namespace, uid]), folder = path.join(directory, accountHash);
    const registry = path.join(directory, `${accountHash}.account.json`), identity = { schemaVersion: 1, accountHash };
    let fresh = false;
    try { await exclusiveJSON(registry, identity); fresh = true; }
    catch (e) { if (e.code !== "EEXIST") throw e; }
    if (hash(await read(registry)) !== hash(identity)) throw new Error("Quota owner registry mismatch");
    if (fresh) await mkdir(folder, { mode: 0o700 });
    else if (!(await stat(folder)).isDirectory()) throw new Error("Existing quota state missing; cannot reset");
    return { accountHash, folder };
  }
  async function receipts(a) {
    const names = await readdir(a.folder), records = [];
    for (const name of names) {
      if (name === "lock" || /^[a-f0-9]{64}\.pending\.json$/.test(name)) continue;
      if (!/^[a-f0-9]{64}\.receipt\.json$/.test(name)) throw new Error("Unknown quota record");
      const r = await read(path.join(a.folder, name));
      if (r.schemaVersion !== 1 || r.accountHash !== a.accountHash || name !== `${hash(r.requestId)}.receipt.json` ||
        !/^[a-f0-9]{64}$/.test(r.requestHash) || !/^[a-f0-9]{64}$/.test(r.responseHash) || !Number.isInteger(r.status) || r.status < 200 || r.status > 599)
        throw new Error("Invalid quota receipt");
      records.push(r);
    }
    if (records.filter(r => r.status === 200).length > policy.limit) throw new Error("Quota invariant violated");
    for (const name of names.filter(n => n.endsWith(".pending.json"))) {
      const pending = await read(path.join(a.folder, name)), completed = records.find(r => hash(r.requestId) === name.slice(0, 64));
      if (!completed || pending.accountHash !== a.accountHash || pending.requestId !== completed.requestId || pending.requestHash !== completed.requestHash)
        throw new Error("Unresolved quota attempt; manual investigation required");
    }
    if (records.some(r => !names.includes(`${hash(r.requestId)}.pending.json`))) throw new Error("Missing quota attempt");
    return records;
  }
  const allowance = records => ({ limit: 10, used: records.filter(r => r.status === 200).length,
    remaining: 10 - records.filter(r => r.status === 200).length, reset: "none" });
  async function status({ namespace, uid }) { return allowance(await receipts(await account(namespace, uid))); }
  async function run({ namespace, uid, requestId, request }, operation) {
    if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{16,100}$/.test(requestId)) return error(400, "chat_request_id_required", "A unique chat request ID is required.");
    let a, locked = false;
    try {
      a = await account(namespace, uid);
      try { await mkdir(path.join(a.folder, "lock"), { mode: 0o700 }); locked = true; }
      catch (e) { if (e.code === "EEXIST") return error(409, "chat_busy", "Another message is being processed. No extra request was sent."); throw e; }
      const records = await receipts(a), requestHash = hash(request), prior = records.find(r => r.requestId === requestId);
      if (prior) {
        if (prior.requestHash !== requestHash) return error(409, "chat_request_conflict", "This request ID belongs to another message.");
        const cached = replies.get(`${a.accountHash}:${requestId}`);
        return cached && hash(cached.body) === prior.responseHash ? { ...cached, body: { ...cached.body, messageAllowance: allowance(records), replayed: true } }
          : { ...error(409, "chat_already_processed", "This request was already processed. Its response is no longer in memory; it will not be automatically regenerated."), body: {
            ...error(409, "chat_already_processed", "This request was already processed. Its response is no longer in memory; it will not be automatically regenerated.").body, messageAllowance: allowance(records) } };
      }
      const current = allowance(records);
      if (!current.remaining) return { ...error(429, "chat_message_quota_exhausted", "Your fixed 10-message chat allowance is used. No reset has been approved."),
        body: { ...error(429, "chat_message_quota_exhausted", "Your fixed 10-message chat allowance is used. No reset has been approved.").body, messageAllowance: current } };
      const name = hash(requestId), pending = { schemaVersion: 1, accountHash: a.accountHash, requestId, requestHash };
      try { await exclusiveJSON(path.join(a.folder, `${name}.pending.json`), pending); }
      catch (e) { if (e.code === "EEXIST") return error(409, "chat_attempt_unresolved", "The previous attempt could not be confirmed. It will not be automatically repeated."); throw e; }
      let result;
      try { result = await operation(); } catch { result = error(503, "chat_unavailable", "No answer was confirmed."); }
      if (!result || !Number.isInteger(result.status) || result.status < 200 || result.status > 599 || !result.body ||
        result.status === 200 && (typeof result.body.text !== "string" || !result.body.text.trim())) throw new Error("Invalid processed answer");
      const receipt = { ...pending, status: result.status, responseHash: hash(result.body) };
      // Persist accounting before acknowledgement. Lost replies can replay while
      // still in memory; after restart they fail closed, never regenerate.
      await exclusiveJSON(path.join(a.folder, `${name}.receipt.json`), receipt);
      replies.set(`${a.accountHash}:${requestId}`, result);
      if (replies.size > 200) replies.delete(replies.keys().next().value);
      return { ...result, body: { ...result.body, messageAllowance: allowance([...records, receipt]) } };
    } catch { return error(503, "chat_quota_unavailable", "The chat allowance could not be verified. Sending is blocked."); }
    finally { if (locked) await rmdir(path.join(a.folder, "lock")); }
  }
  return { status, run };
}

/** The existing normal-local launcher ledger has always recorded simulated
 * replies only. Retain its exact files/balances; explicitly mark this usage so
 * it cannot be confused with future real-inference or AI Suggestion quotas.
 * Failed requests still count zero successful preview messages. */
export function createLocalMockChatMessageQuota(options) {
  const quota = createLocalChatMessageQuota(options);
  const preview = allowance => ({ ...allowance, accounting: "mock-preview" });
  return {
    accounting: "mock-preview",
    status: async identity => preview(await quota.status(identity)),
    async run(request, operation) {
      const result = await quota.run(request, operation);
      return result.body.messageAllowance ? { ...result, body: { ...result.body, messageAllowance: preview(result.body.messageAllowance) } } : result;
    }
  };
}
