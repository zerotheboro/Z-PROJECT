import express from "express";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { attachLocalProfileChat } from "../scripts/local-profile-chat.mjs";
import { createWithheldProfileChatReader } from "../profileChat.js";
import { createLocalMockProfileChat } from "../scripts/profile-chat-development.mjs";
import { createLocalMockChatMessageQuota, initializeLocalChatMessageQuota } from "../scripts/profile-chat-message-quota.mjs";
let server, service, folder;
afterEach(async () => {
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  await service?.close();
  if (folder) { if (path.dirname(folder) !== path.resolve(os.tmpdir()) || !path.basename(folder).startsWith("edulience-chat-record-route-")) throw new Error("Unsafe cleanup"); await rm(folder, { recursive: true, force: true }); }
  server = service = folder = undefined; vi.unstubAllEnvs();
});
it("keeps wrong-realm mock previews free and never falls back to the retired local message ledger",async()=>{
  for(const [key,value] of Object.entries({GCLOUD_PROJECT:"demo-edulience-phase2a",FIREBASE_PROJECT_ID:"demo-edulience-phase2a",FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099",FIRESTORE_EMULATOR_HOST:"127.0.0.1:18787"})) vi.stubEnv(key,value);
  const token=`x.${Buffer.from(JSON.stringify({aud:"normal-project"})).toString("base64url")}.x`;
  const normalAccountAuth={projectId:"normal-project",verify:async value=>{if(value!==token)throw Error("invalid");return{uid:"synthetic-a",aud:"normal-project",iss:"https://securetoken.google.com/normal-project",firebase:{sign_in_provider:"password"}};}};
  const legacy={status:vi.fn(()=>{throw Error("No legacy balance fallback");}),run:vi.fn(()=>{throw Error("No legacy deduction");})};
  const app=express(),mock=createLocalMockProfileChat();
  service=attachLocalProfileChat(app,{client:mock.client,enabled:true,transportMode:"mock",conversationMode:"educational",profileReader:createWithheldProfileChatReader(),normalAccountAuth,recordsPolicy:"none",messageQuota:legacy,sharedCreditsEnabled:true,
    accessStatus:async()=>({...await mock.status(),profileState:{status:"withheld"}})});
  server=app.listen(0,"127.0.0.1");await once(server,"listening");const base=`http://127.0.0.1:${server.address().port}/api/profile-chat`,headers={Authorization:`Bearer ${token}`,"Content-Type":"application/json","X-Edulience-Chat-Request-Id":"chat-2026-12-04-abcdefghijklmnop"};
  const access=await fetch(base+"/access",{headers});expect(access.status).toBe(200);expect(await access.json()).toMatchObject({available:true,sharedCredits:null,transportMode:"mock"});
  const reply=await fetch(base,{method:"POST",headers,body:JSON.stringify({question:"Explain opportunity cost",messages:[]})});expect(reply.status).toBe(200);expect(await reply.json()).toMatchObject({previewCreditCost:0,sharedCredits:null});
  expect(legacy.status).not.toHaveBeenCalled();expect(legacy.run).not.toHaveBeenCalled();
});
it("enforces opt-in and server ownership through actual HTTP while preserving default withholding and one shared preview allowance", async () => {
  for (const [key, value] of Object.entries({ GCLOUD_PROJECT: "demo-edulience-phase2a", FIREBASE_PROJECT_ID: "demo-edulience-phase2a", FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", FIRESTORE_EMULATOR_HOST: "127.0.0.1:18787" })) vi.stubEnv(key, value);
  folder = await mkdtemp(path.join(os.tmpdir(), "edulience-chat-record-route-")); await initializeLocalChatMessageQuota(folder);
  const quota = createLocalMockChatMessageQuota({ directory: folder });
  const token = owner => `x.${Buffer.from(JSON.stringify({ aud: "normal-project", owner })).toString("base64url")}.x`;
  // Signature verification is mocked here only; the unchanged real verifier
  // and expired/revoked/wrong-project cases have their separate auth suite.
  const normalAccountAuth = { projectId: "normal-project", verify: async value => {
    const owner = ["a", "b"].find(o => token(o) === value); if (!owner) throw new Error("Invalid token");
    return { uid: owner, aud: "normal-project", iss: "https://securetoken.google.com/normal-project", firebase: { sign_in_provider: "password" } };
  } };
  const fact = { id: "owned-score", label: "Latest memory Baseline", value: .65, unit: "ratio", source: "latest Test Me snapshot", date: null, correct: null, total: null, definition: "Recorded task result" };
  const read = vi.fn(async (uid, identity) => {
    expect(identity.uid).toBe(uid); expect(identity.token).toBe(token(uid));
    return { facts: uid === "a" ? [fact] : [], limitations: [], state: { status: "available", acceptedEvidence: "not-enabled", qualifiedPillars: "not-authorized", suggestions: [] } };
  });
  const app = express(), mock = createLocalMockProfileChat();
  service = attachLocalProfileChat(app, { client: mock.client, enabled: true, transportMode: "mock", conversationMode: "educational", profileReader: createWithheldProfileChatReader(), normalAccountAuth, recordsPolicy: "none", messageQuota: quota, readOwnRecords: read });
  server = app.listen(0, "127.0.0.1"); await once(server, "listening"); const base = `http://127.0.0.1:${server.address().port}/api/profile-chat`;
  async function request(who, endpoint, optIn, body, id = randomUUID()) {
    const r = await fetch(base + endpoint, { method: body === undefined ? "GET" : "POST", headers: { ...(who ? { Authorization: `Bearer ${token(who)}` } : {}), ...(optIn ? { "X-Edulience-Profile-Context": "own-records" } : {}), "Content-Type": "application/json", "X-Edulience-Chat-Request-Id": id }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: await r.json() };
  }
  expect((await request(null, "/context", true)).status).toBe(401);
  expect((await request("a", "/context", false)).status).toBe(400);
  expect((await request("a", "/context?uid=b", true)).status).toBe(400); expect(read).not.toHaveBeenCalled();
  const q = { question: "What does my Test Me result mean?", messages: [] }, id = randomUUID();
  const withheld = await request("a", "", false, q, id); expect(withheld.status).toBe(200); expect(read).not.toHaveBeenCalled();
  expect((await request("a", "/context", true)).body.facts).toEqual([fact]);
  expect((await request("a", "", true, q, id)).status).toBe(409); // consent scope is part of replay identity
  const answer = await request("a", "", true, q); expect(answer.status).toBe(200); expect(answer.body.text).toMatch(/65%/); expect(answer.body.paidInference).toBe("disabled");
  expect(answer.body.messageAllowance.remaining).toBe(8); // one default + one context Preview reply
  const other = await request("b", "/context", true); expect(other.body.facts).toEqual([]);
  expect((await request("a", "", true, { ...q, ownerUid: "b" })).status).toBe(400);
  expect((await quota.status({ namespace: "normal-project", uid: "a" })).remaining).toBe(8);
  for (let i = 0; i < 4; i++) expect((await request("a", "/context", true)).status).toBe(200);
  expect((await request("a", "/context", true)).status).toBe(429);
  expect((await quota.status({ namespace: "normal-project", uid: "a" })).remaining).toBe(8); // context reads are not messages
});
