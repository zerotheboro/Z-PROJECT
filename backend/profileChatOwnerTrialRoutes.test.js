import express from "express";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { attachLocalProfileChat } from "../scripts/local-profile-chat.mjs";
import { issueOwnerTrial, createOwnerTrial } from "../scripts/profile-chat-owner-trial.mjs";
import { createWithheldProfileChatReader } from "../profileChat.js";

it("authenticates and binds the owner through actual HTTP, requires fresh provider consent and stops at expiry", async () => {
  for (const [name, value] of Object.entries({ GCLOUD_PROJECT: "demo-edulience-phase2a", FIREBASE_PROJECT_ID: "demo-edulience-phase2a", FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", FIRESTORE_EMULATOR_HOST: "127.0.0.1:18787" })) vi.stubEnv(name, value);
  let server, service;
  try {
    const uid = "approved-normal-owner", project = "edulience-920ba", directory = await mkdtemp(path.join(os.tmpdir(), "edulience-owner-routes-test-")); let time = 2000000000000;
    const now = () => time, approval = await issueOwnerTrial({ directory, ownerUid: uid, now });
    const fact = { id: "loaded-history-observations", label: "Task observations in loaded history", unit: "count", value: 3, source: "historical observations", date: null, definition: "Validated count" };
    const count = vi.fn(async () => ({ object: "response.input_tokens", input_tokens: 900 }));
    const create = vi.fn(() => ({ withResponse: async () => ({ data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer: "There are 3 historical observations.", factIds: [fact.id], answerKind: "profile-evidence", supported: true }) }, response: { status: 200 } }) }));
    const trial = createOwnerTrial({ directory, approval, now, provider: { baseURL: "https://api.openai.com/v1", maxRetries: 0, responses: { inputTokens: { count }, create } } });
    const token = who => `x.${Buffer.from(JSON.stringify({ aud: project, who })).toString("base64url")}.x`;
    const normalAccountAuth = { projectId: project, verify: async value => {
      const who = [uid, "other-student"].find(who => token(who) === value); if (!who) throw new Error("Invalid signature fixture");
      return { uid: who, aud: project, iss: `https://securetoken.google.com/${project}`, firebase: { sign_in_provider: "password" } };
    } };
    const readOwnRecords = vi.fn(async () => ({ facts: [fact], limitations: [], state: { status: "available", acceptedEvidence: "not-enabled", qualifiedPillars: "not-authorized", suggestions: [] } }));
    const reader = createWithheldProfileChatReader(), app = express();
    service = attachLocalProfileChat(app, { client: trial.client, enabled: true, transportMode: "live", recordsPolicy: "none", profileReader: reader, conversationMode: "educational", normalAccountAuth,
      onlyOwnerUid: uid, ownerRecordTrial: trial, readOwnRecords, messageQuota: { status: async () => ({ limit: 10, used: 1, remaining: 9, reset: "none" }), run: (_request, operation) => operation() },
      accessStatus: async () => ({ ...await trial.status(), profileState: (await reader()).state }), logger: { info() {} } });
    server = app.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/profile-chat`;
    const request = async (endpoint, who, consent, body) => {
      const response = await fetch(base + endpoint, { method: body ? "POST" : "GET", headers: { ...(who ? { Authorization: `Bearer ${token(who)}` } : {}), ...(consent ? { "X-Edulience-Profile-Context": consent } : {}), "Content-Type": "application/json", "X-Edulience-Chat-Mode": "mock", "X-Edulience-Owner-Trial": "authenticated-owner-records-1" }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    };
    expect((await request("/access")).status).toBe(401);
    expect((await request("/access", "other-student")).status).toBe(401);
    const question = { question: "How many Task observations are in loaded history?", messages: [] };
    expect((await request("", uid, null, question)).status).toBe(400);
    expect((await request("", uid, "own-records", question)).status).toBe(400);
    expect(readOwnRecords).not.toHaveBeenCalled(); expect(count).not.toHaveBeenCalled();
    const context = await request("/context", uid, "owner-provider-records-1");
    expect(context.status).toBe(200); expect(context.body.recordsPolicy).toBe("owner-consented-provider-context"); expect(count).not.toHaveBeenCalled();
    const result = await request("", uid, "owner-provider-records-1", question);
    expect(result.status).toBe(200); expect(result.body).toMatchObject({ transportMode: "live", text: "There are 3 historical observations.", trialPolicy: "authenticated-owner-records-1" });
    expect((await request("", "other-student", "owner-provider-records-1", question)).status).toBe(401);
    expect((await request("", uid, "owner-provider-records-1", { ...question, uid: "other-student" })).status).toBe(400);
    time += 3600000;
    expect((await request("/access", uid)).body.available).toBe(false);
    expect((await request("", uid, "owner-provider-records-1", question)).status).toBe(503);
    expect(create).toHaveBeenCalledTimes(1); expect(readOwnRecords.mock.calls.every(([owner]) => owner === uid)).toBe(true);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(done => server.close(done)); }
    await service?.close(); vi.unstubAllEnvs();
  }
});
