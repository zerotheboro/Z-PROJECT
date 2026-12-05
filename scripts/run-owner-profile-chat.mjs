// Retired local inference entry point. Keep the historical accounting helper
// for receipt replay; no credentials, new grants or local servers are loaded.
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import {createLocalChatMessageQuota,createLocalMockChatMessageQuota} from "./profile-chat-message-quota.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const liveQuotaDirectory=path.join(root,".local-profile-chat-state/live-messages-v1");
export function ownerTrialMessageQuota({ priorDirectory = path.join(root, ".local-profile-chat-state/messages-v1"), liveDirectory = liveQuotaDirectory } = {}) {
  const prior = createLocalMockChatMessageQuota({ directory: priorDirectory });
  const live = createLocalChatMessageQuota({ directory: liveDirectory });
  const combine = (a, b) => ({ limit: 10, used: Math.min(10, a.used + b.used), remaining: Math.max(0, 10 - a.used - b.used), reset: "none" });
  return { async status(identity) { return combine(await prior.status(identity), await live.status(identity)); },
    async run(request, operation) {
      const old = await prior.status(request), current = combine(old, await live.status(request));
      const result = await live.run(request, () => current.remaining ? operation() : { status: 429, body: { code: "chat_message_quota_exhausted", error: "Your existing chat allowance is exhausted.", messageAllowance: current } });
      return { ...result, body: { ...result.body, ...(result.body.messageAllowance ? { messageAllowance: combine(old, result.body.messageAllowance) } : {}) } };
    } };
}
export async function verifyOwnerTrialProvider(){throw Error("Historical paid trial is retired; use the unified Suggestion/Chat backend.");}
export async function serveIssuedOwnerRecordTrial(){throw Error("Separate owner Chat service is retired; retain all historical records and unresolved locks.");}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)throw Error("Historical Chat launcher is retired. No authorization was renewed or reset.");
