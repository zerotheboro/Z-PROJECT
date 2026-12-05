// No network/provider/credentials. Preview is read-only. Freeze requires an
// explicit deployment-time action; it never creates or renews an authorization.
import {readFile,readdir,writeFile,mkdir} from "node:fs/promises";
import {createHash,randomUUID} from "node:crypto";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {loadOwnerTrial,createOwnerTrial,ownerTrialTimePolicy,OWNER_TRIAL_ROOT} from "./profile-chat-owner-trial.mjs";
import {exclusiveJSON} from "./profile-chat-interactive-guard.mjs";
import {OWNER_ACCEPTANCE_PROTOCOL,validateOwnerAcceptance,acceptanceHash} from "../profileChatAcceptance.js";
export async function prepareRenderOwnerAcceptance({directory=OWNER_TRIAL_ROOT,freeze=false,outputDirectory=path.resolve(".local-profile-chat-state/render-acceptance")}={}) {
  const approval=await loadOwnerTrial(directory),trial=createOwnerTrial({approval,directory}),time=await ownerTrialTimePolicy(approval,directory);let status=await trial.status();
  if(!status.available||time.expiresAt!==null||approval.recordsPolicy!=="explicit-per-request-owner-consent")throw Error("Existing owner grant is unavailable or not applicable; no transfer performed");
  const folder=path.join(directory,approval.id);
  if(freeze){await exclusiveJSON(path.join(folder,"inflight.lock"),{id:approval.id,nonce:randomUUID(),purpose:"frozen-for-render-acceptance"});status=await trial.status();if(status.reason!=="busy")throw Error("Grant changed while freezing; retain lock and investigate");}
  // The existing per-attempt guard uses this same exclusive lock. In freeze
  // mode it cannot dispatch while the terminal receipts are snapshotted.
  const names=(await readdir(folder)).filter(n=>n!=="inflight.lock").sort(),hashes=[];
  for(const name of names)hashes.push([name,createHash("sha256").update(await readFile(path.join(folder,name))).digest("hex")]);
  const anchor=JSON.parse(await readFile(path.join(directory,`${approval.id}.issued.json`),"utf8"));
  const grant={protocol:OWNER_ACCEPTANCE_PROTOCOL,grantId:approval.id,projectId:approval.projectId,ownerUid:approval.ownerUid,model:approval.model,inputTokens:4096,outputTokens:800,maxAttempts:10,reservationMicrousd:5000,totalReservationMicrousd:50000,
    consumedAttempts:status.attemptsUsed,consumedReservationMicrousd:status.reservedMicrousd,expiresAt:null,recordsPolicy:approval.recordsPolicy,acceptedEvidence:"not-enabled",sourceApprovalSha256:anchor.approvalSha256,sourceStateSha256:acceptanceHash(hashes),predecessorFrozen:freeze};
  validateOwnerAcceptance(grant,{requireFrozen:freeze});
  await mkdir(outputDirectory,{recursive:true});const file=path.join(outputDirectory,freeze?"frozen-manifest.json":"preview-manifest.json");
  if(freeze)await exclusiveJSON(file,grant);else await writeFile(file,JSON.stringify(grant)+"\n",{mode:0o600});
  return {file,manifestSha256:acceptanceHash(grant),consumedAttempts:grant.consumedAttempts,remainingAttempts:10-grant.consumedAttempts,remainingReservationMicrousd:50000-grant.consumedReservationMicrousd,predecessorFrozen:freeze,newAuthorization:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 if(process.env.NODE_ENV!=="test"||!process.env.NODE_OPTIONS?.includes("no-dotenv.cjs"))throw Error("Use the sanitized offline runner");
 const args=process.argv.slice(2),freeze=args.join(" ")==="--freeze-for-render --acknowledge-local-pause";
 if(args.length&&!freeze&&args.join(" ")!=="--preview")throw Error("Use --preview; freeze only after approved deployment preparation");
 console.log(JSON.stringify(await prepareRenderOwnerAcceptance({freeze})));
}
