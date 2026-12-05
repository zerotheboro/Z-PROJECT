// @vitest-environment jsdom
// Real demo Auth/Firestore and normal Profile page; model responses are MOCKED.
import React from "react";
import express from "express";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { signInWithEmailAndPassword, signInAnonymously, signOut } from "firebase/auth";
import { initializeApp, deleteApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { createCompletionEmulatorFirestore } from "../dist-backend/backend/trainingCompletion.js";
import { attachLocalProfileChat } from "../scripts/local-profile-chat.mjs";
import { EMPTY_CHAT_UID, EMPTY_CHAT_LOGIN_FILE, assertEmptyChatOwner, createEmptyChatReader } from "../scripts/profile-chat-empty-session.mjs";
vi.mock("../src/HEADER/header", () => ({ default: () => React.createElement("nav", { "aria-label": "Main navigation" }) }));
describe.skipIf(process.env.PROFILE_CHAT_EMPTY_EMULATOR_QA !== "mock-only")("empty synthetic account real Emulator connection, mocked model", () => {
  let transport, db, frontend, student, token, server, service, create, base, Page, other, otherApp, otherToken;
  const headers = bearer => ({ Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" });
  beforeAll(async () => {
    expect(process.env.FIREBASE_PROJECT_ID).toBe("demo-edulience-phase2a"); expect(process.env.FIRESTORE_EMULATOR_HOST).toBe("127.0.0.1:18787");
    expect(process.env.OPENAI_API_KEY).toBe("offline-test-placeholder-not-a-real-key");
    vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_TRAINING_COMPLETION_PHASE2B", "emulator-only");
    vi.stubEnv("VITE_TRAINING_COMPLETION_PROJECT_ID", "demo-edulience-phase2a"); vi.stubEnv("VITE_API_BASE_URL", "http://127.0.0.1:18084");
    vi.stubEnv("VITE_PROFILE_CHAT", "owner-approved-local"); vi.stubEnv("VITE_PROFILE_CHAT_CONVERSATION_MODE", "educational");
    transport = createCompletionEmulatorFirestore(); db = transport.getFirestore(); await assertEmptyChatOwner(db);
    frontend = await import("../src/firebase"); expect(frontend.auth.app.options.projectId).toBe("demo-edulience-phase2a");
    const credentials = JSON.parse(await readFile(EMPTY_CHAT_LOGIN_FILE, "utf8"));
    student = (await signInWithEmailAndPassword(frontend.auth, credentials.email, credentials.password)).user;
    expect(student.uid).toBe(EMPTY_CHAT_UID); token = await student.getIdToken();
    otherApp = initializeApp({ projectId: "demo-edulience-phase2a", apiKey: "demo-only", authDomain: "localhost" }, "empty-chat-other-auth-only");
    other = getAuth(otherApp); connectAuthEmulator(other, "http://127.0.0.1:9099", { disableWarnings: true });
    otherToken = await (await signInAnonymously(other)).user.getIdToken();
    create = vi.fn(({ input }) => ({ withResponse: async () => {
      const context = JSON.parse(input);
      return { data: { model: "gpt-6-luna", output_text: JSON.stringify({ supported: true, factIds: [], answerKind: context.UNVERIFIED_CONVERSATION.length ? "missing-profile-evidence" : "general-explanation",
        answer: context.UNVERIFIED_CONVERSATION.length ? "I remember our opportunity-cost discussion. There are no saved scores in your Profile." : "Opportunity cost is the next best alternative forgone." }) } };
    } }));
    const app = express();
    service = attachLocalProfileChat(app, { enabled: true, onlyOwnerUid: EMPTY_CHAT_UID, conversationMode: "educational", profileReader: createEmptyChatReader(db), client: { responses: { create } },
      accessStatus: async () => ({ available: true, profileState: (await createEmptyChatReader(db)(EMPTY_CHAT_UID)).state }), logger: { info() {}, warn() {}, error() {}, log() {} } });
    server = app.listen(0, "127.0.0.1"); await once(server, "listening"); base = `http://127.0.0.1:${server.address().port}`;
    vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", base);
    Page = (await import("../src/pages/LearningProfilePage")).default;
  }, 20000);
  afterAll(async () => {
    cleanup(); if (server) { server.closeAllConnections(); await new Promise(done => server.close(done)); }
    if (service) await service.close(); if (transport) await transport.close();
    if (frontend) { await signOut(frontend.auth); await deleteApp(frontend.default); } if (otherApp) await deleteApp(otherApp); vi.unstubAllEnvs();
  });
  it("returns no results through every permitted Profile reader and exposes no accepted-evidence reader", async () => {
    const { getLearningProfile } = await import("../src/services/user");
    const { loadManualTrainingHistory } = await import("../src/services/manualTrainingHistory");
    expect(await getLearningProfile(EMPTY_CHAT_UID)).toBeNull();
    expect(await loadManualTrainingHistory(EMPTY_CHAT_UID)).toMatchObject({ records: [], assessments: [], warnings: [], more: false });
    expect(await createEmptyChatReader(db)(EMPTY_CHAT_UID)).toMatchObject({ facts: [], state: { status: "empty", acceptedEvidence: "not-enabled" } });
    expect(await assertEmptyChatOwner(db)).toMatchObject({ subcollections: 0, cumulativeEvidenceRecords: 0 });
  });
  it("connects the actual empty Profile sidebar through real Auth/HTTP/Firestore and carries a mocked conversation without creating records", async () => {
    render(React.createElement(MemoryRouter, { initialEntries: ["/training/profile?view=latest"] }, React.createElement(Page)));
    await screen.findByRole("heading", { name: "You don't have a learning profile yet." });
    expect(screen.queryByText(/65%/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText(/This account has no saved learning records/);
    const ask = value => { fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value } }); fireEvent.click(screen.getByRole("button", { name: "Send" })); };
    ask("Explain opportunity cost"); await screen.findByText("Opportunity cost is the next best alternative forgone.");
    ask("Do you remember that, and what is my score?"); await screen.findByText(/I remember our opportunity-cost discussion/);
    expect(screen.getByText("No saved Profile evidence")).toBeTruthy();
    const input = JSON.parse(create.mock.calls.at(-1)[0].input);
    expect(input.UNVERIFIED_CONVERSATION).toHaveLength(2); expect(input.UNVERIFIED_CONVERSATION[1].role).toBe("assistant");
    expect(input.SERVER_PROFILE.facts).toEqual([]); expect(await assertEmptyChatOwner(db)).toMatchObject({ subcollections: 0 }); cleanup();
  });
  it("rejects other accounts, forged owners and unauthenticated requests before provider dispatch", async () => {
    const before = create.mock.calls.length;
    for (const bearer of ["", "invalid", otherToken]) expect((await fetch(base + "/api/profile-chat", { method: "POST", headers: headers(bearer), body: JSON.stringify({ question: "Hello", messages: [] }) })).status).toBe(401);
    expect((await fetch(base + "/api/profile-chat", { method: "POST", headers: headers(token), body: JSON.stringify({ question: "Hello", messages: [], ownerUid: "someone-else" }) })).status).toBe(400);
    expect(create.mock.calls.length).toBe(before);
  });
  it("confirms the real prepared backend stays disabled and Training's chat remains disabled", async () => {
    const access = await fetch("http://127.0.0.1:18086/api/profile-chat/access", { headers: headers(token) });
    expect(access.status).toBe(200); expect(await access.json()).toMatchObject({ available: false, acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "empty" }, localSession: { reason: "pending-owner-approval", turnsUsed: 0, expiresAt: null } });
    expect((await fetch("http://127.0.0.1:18086/api/profile-chat", { method: "POST", headers: headers(token), body: JSON.stringify({ question: "Hello", messages: [] }) })).status).toBe(503);
    const training = await fetch("http://127.0.0.1:18084/api/profile-chat/access", { headers: headers(token) });
    expect(await training.json()).toMatchObject({ available: false, acceptedEvidence: "not-enabled" });
  });
});
