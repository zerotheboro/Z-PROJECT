import {it,expect} from "vitest";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {issueOwnerTrial,removeOwnerTrialExpiration,createOwnerTrial} from "../scripts/profile-chat-owner-trial.mjs";
import {prepareRenderOwnerAcceptance} from "../scripts/prepare-render-profile-chat-acceptance.mjs";
import {validateOwnerAcceptance,acceptanceHash} from "../profileChatAcceptance.js";
import {reconcileProfileChatHistory} from "../scripts/reconcile-profile-chat-history.mjs";
it("previews without changing authorization and freezes only a synthetic predecessor before carrying its consumed counters",async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),"edulience-acceptance-handoff-")),outputDirectory=path.join(directory,"output");
 try{
  const approval=await issueOwnerTrial({ownerUid:"synthetic-owner",directory,now:()=>Date.now()-1000});await removeOwnerTrialExpiration({ownerUid:approval.ownerUid,directory});
  for(let i=1;i<=4;i++){const tail=String(i).padStart(2,"0"),base={id:approval.id,number:i,requestSha256:"a".repeat(64)};await writeFile(path.join(directory,approval.id,`attempt-${tail}.json`),JSON.stringify({...base,at:approval.activatedAt+1,reservationMicrousd:5000}));await writeFile(path.join(directory,approval.id,`receipt-${tail}.json`),JSON.stringify({...base,terminal:true}));}
  const trial=createOwnerTrial({approval,directory}),preview=await prepareRenderOwnerAcceptance({directory,outputDirectory});expect(preview).toMatchObject({remainingAttempts:6,remainingReservationMicrousd:30000,predecessorFrozen:false,newAuthorization:false});expect((await trial.status()).available).toBe(true);
  const draft=JSON.parse(await readFile(preview.file,"utf8"));expect(()=>validateOwnerAcceptance(draft)).toThrow();
  const frozen=await prepareRenderOwnerAcceptance({directory,outputDirectory,freeze:true}),grant=JSON.parse(await readFile(frozen.file,"utf8"));expect(validateOwnerAcceptance(grant)).toMatchObject({consumedAttempts:4,consumedReservationMicrousd:20000,predecessorFrozen:true});expect((await trial.status()).reason).toBe("busy");
  await expect(prepareRenderOwnerAcceptance({directory,outputDirectory,freeze:true})).rejects.toThrow("unavailable");
 }finally{if(!path.basename(directory).startsWith("edulience-acceptance-handoff-"))throw Error("Unsafe test cleanup");await rm(directory,{recursive:true,force:true});}
});
it("reconciles historical snapshots read-only, preserves unresolved remote spend and refuses changed records",async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),"edulience-retirement-")),directory=path.join(root,"owner-trials"),outputDirectory=path.join(root,"render-acceptance");
 try{
  const approval=await issueOwnerTrial({ownerUid:"synthetic-owner",directory,now:()=>Date.now()-1000});await removeOwnerTrialExpiration({ownerUid:approval.ownerUid,directory});
  const attempt=path.join(directory,approval.id,"attempt-01.json"),receipt=path.join(directory,approval.id,"receipt-01.json"),base={id:approval.id,number:1,requestSha256:"a".repeat(64)};
  await writeFile(attempt,JSON.stringify({...base,at:approval.activatedAt+1,reservationMicrousd:5000}));await writeFile(receipt,JSON.stringify({...base,terminal:true}));
  const frozen=await prepareRenderOwnerAcceptance({directory,outputDirectory,freeze:true}),grant=JSON.parse(await readFile(frozen.file,"utf8")),before=await readFile(receipt,"utf8");
  expect(await reconcileProfileChatHistory({root})).toMatchObject({localSnapshot:"MATCH",consumedAttempts:1,reservedMicrousd:5000,recordsModified:0,transferredAuthorization:0});
  const remoteSnapshot=path.join(root,"remote.json"),remote={grantHash:acceptanceHash(grant),attempts:2,reservedMicrousd:10000,inflight:`chat-${"b".repeat(64)}`};await writeFile(remoteSnapshot,JSON.stringify(remote));
  expect(await reconcileProfileChatHistory({root,remoteSnapshot})).toMatchObject({remote:{attempts:2,reservedMicrousd:10000,inflightHeld:true},recordsModified:0});expect(await readFile(receipt,"utf8")).toBe(before);expect(JSON.parse(await readFile(remoteSnapshot,"utf8"))).toEqual(remote);
  await writeFile(remoteSnapshot,JSON.stringify({...remote,attempts:0}));await expect(reconcileProfileChatHistory({root,remoteSnapshot})).rejects.toThrow();
  await writeFile(receipt,JSON.stringify({...base,terminal:false}));await expect(reconcileProfileChatHistory({root})).rejects.toThrow("Historical source changed");
 }finally{if(!path.basename(root).startsWith("edulience-retirement-"))throw Error("Unsafe test cleanup");await rm(root,{recursive:true,force:true});}
});
