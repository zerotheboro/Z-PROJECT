// Read-only retirement reconciliation. Never imports a provider, writes a
// ledger, clears a pending receipt, or converts trial capacity into new credit.
import {readFile,readdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {validateOwnerAcceptance,acceptanceHash,ownerAcceptanceState} from "../profileChatAcceptance.js";
import {oneShotHash} from "./profile-chat-one-shot-guard.mjs";
export async function reconcileProfileChatHistory({root=path.resolve(".local-profile-chat-state"),remoteSnapshot}={}) {
  const json=async file=>JSON.parse(await readFile(file,"utf8"));
  const grant=validateOwnerAcceptance(await json(path.join(root,"render-acceptance/frozen-manifest.json")));
  const folder=path.join(root,"owner-trials",grant.grantId),names=(await readdir(folder)).filter(n=>n!=="inflight.lock").sort();
  const hashes=[];for(const name of names)hashes.push([name,createHash("sha256").update(await readFile(path.join(folder,name))).digest("hex")]);
  const approval=await json(path.join(folder,"session.json")),anchor=await json(path.join(root,"owner-trials",`${grant.grantId}.issued.json`));
  if(acceptanceHash(hashes)!==grant.sourceStateSha256||oneShotHash(approval)!==grant.sourceApprovalSha256||anchor.approvalSha256!==grant.sourceApprovalSha256)throw Error("Historical source changed; no reconciliation or reset permitted");
  const attempts=names.filter(n=>/^attempt-\d\d\.json$/.test(n));
  if(attempts.length!==grant.consumedAttempts||names.filter(n=>/^receipt-\d\d\.json$/.test(n)).length!==attempts.length)throw Error("Historical attempt/receipt count mismatch");
  let unresolved=0;for(let i=0;i<attempts.length;i++){
    const suffix=String(i+1).padStart(2,"0"),attempt=await json(path.join(folder,`attempt-${suffix}.json`)),receipt=await json(path.join(folder,`receipt-${suffix}.json`));
    if(attempt.id!==grant.grantId||attempt.number!==i+1||attempt.reservationMicrousd!==5000||receipt.id!==attempt.id||receipt.number!==attempt.number||receipt.requestSha256!==attempt.requestSha256)throw Error("Historical receipt mismatch");
    if(receipt.terminal!==true)unresolved++;
  }
  const lock=await json(path.join(folder,"inflight.lock"));
  if(lock.purpose!=="frozen-for-render-acceptance")unresolved++;
  const remote=remoteSnapshot?ownerAcceptanceState(grant,await json(remoteSnapshot)):null;
  return {localSnapshot:"MATCH",consumedAttempts:grant.consumedAttempts,reservedMicrousd:grant.consumedReservationMicrousd,localUnresolvedReceipts:unresolved,predecessorFrozen:true,
    remoteReconciliation:remote?"validated export; no writes":"NOT VERIFIED: remote lifetime counter and in-flight state not read",
    remote:remote?{attempts:remote.attempts,reservedMicrousd:remote.reservedMicrousd,inflightHeld:!remote.available&&remote.turnsRemaining>0}:null,
    retired:true,transferredAuthorization:0,recordsModified:0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==="--remote-snapshot"))throw Error("Optional: --remote-snapshot <read-only exported lifetime document>");
  console.log(JSON.stringify(await reconcileProfileChatHistory({remoteSnapshot:args[1]})));
}
