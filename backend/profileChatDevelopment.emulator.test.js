// @vitest-environment jsdom
// Real local page/client/Auth/HTTP; existing backend must be MOCK-ONLY.
import React from "react";
import express from "express";
import { once } from "node:events";
import { readFile, readdir } from "node:fs/promises";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { initializeApp, deleteApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInAnonymously, signInWithEmailAndPassword, signOut, deleteUser } from "firebase/auth";
import { EMPTY_CHAT_UID, EMPTY_CHAT_LOGIN_FILE, EMPTY_CHAT_DIRECTORY } from "../scripts/profile-chat-empty-session.mjs";
import { attachLocalProfileChat } from "../scripts/local-profile-chat.mjs";
import { createWithheldProfileChatReader } from "../profileChat.js";
vi.mock("../src/HEADER/header", () => ({ default: () => React.createElement("nav", { "aria-label": "Main navigation" }) }));
describe.skipIf(process.env.PROFILE_CHAT_DEVELOPMENT_QA !== "mock-only")("normal Profile route to mock-only local chat", () => {
  let frontend, owner, token, Page, beforeFiles, otherApp, otherAuth, otherToken;
  const headers = bearer => ({ Authorization: `Bearer ${bearer}`, Origin: "http://localhost:5174", "X-Edulience-Chat-Mode": "mock", "Content-Type": "application/json" });
  beforeAll(async () => {
    expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe("127.0.0.1:9099"); expect(process.env.OPENAI_API_KEY).toBe("offline-test-placeholder-not-a-real-key");
    for (const [k, v] of Object.entries({ DEV: true, PROD: false, VITE_PROFILE_CHAT: "mock-local", VITE_PROFILE_CHAT_API_BASE_URL: "http://127.0.0.1:18086", VITE_TRAINING_COMPLETION_PHASE2B: "emulator-only", VITE_TRAINING_COMPLETION_PROJECT_ID: "demo-edulience-phase2a", VITE_API_BASE_URL: "http://127.0.0.1:18084" })) vi.stubEnv(k, v);
    frontend = await import("../src/firebase"); expect(frontend.auth.app.options.projectId).toBe("demo-edulience-phase2a");
    const credentials = JSON.parse(await readFile(EMPTY_CHAT_LOGIN_FILE, "utf8"));
    owner = (await signInWithEmailAndPassword(frontend.auth, credentials.email, credentials.password)).user; expect(owner.uid).toBe(EMPTY_CHAT_UID); token = await owner.getIdToken();
    // Never POST unless availability positively proves mock mode, no paid AI,
    // and withheld records. A mistakenly running live service fails here.
    const access = await fetch("http://127.0.0.1:18086/api/profile-chat/access", { headers: headers(token) });
    expect(access.status).toBe(200); expect(await access.json()).toMatchObject({ available: true, transportMode: "mock", paidInference: "disabled", profileState: { status: "withheld", recordsShared: false } });
    beforeFiles = await readdir(EMPTY_CHAT_DIRECTORY);
    otherApp = initializeApp({ projectId: "demo-edulience-phase2a", apiKey: "demo-only", authDomain: "localhost" }, "normal-chat-isolation-auth");
    otherAuth = getAuth(otherApp); connectAuthEmulator(otherAuth, "http://127.0.0.1:9099", { disableWarnings: true }); otherToken = await (await signInAnonymously(otherAuth)).user.getIdToken();
    Page = (await import("../src/pages/LearningProfilePage")).default;
  }, 20000);
  afterAll(async () => {
    cleanup(); if (frontend) { await signOut(frontend.auth); await deleteApp(frontend.default); }
    if (otherAuth?.currentUser) await deleteUser(otherAuth.currentUser); if (otherApp) await deleteApp(otherApp); vi.unstubAllEnvs();
  });
  it("opens the ordinary Profile page and exchanges explicitly mocked general and missing-score answers", async () => {
    const { getLearningProfile } = await import("../src/services/user");
    const { loadManualTrainingHistory } = await import("../src/services/manualTrainingHistory");
    expect(await getLearningProfile(EMPTY_CHAT_UID)).toBeNull();
    expect(await loadManualTrainingHistory(EMPTY_CHAT_UID)).toMatchObject({ records: [], assessments: [], warnings: [], more: false });
    render(React.createElement(MemoryRouter, { initialEntries: ["/training/profile"] }, React.createElement(Page)));
    await screen.findByRole("heading", { name: "You don't have a learning profile yet." });
    fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText(/Mock mode · no paid AI inference/);
    const ask = async text => {
      await waitFor(() => expect(screen.getByLabelText("Ask about your profile").disabled).toBe(false));
      fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: text } });
      await waitFor(() => expect(screen.getByRole("button", { name: "Send" }).disabled).toBe(false));
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    };
    await ask("Explain opportunity cost"); await screen.findByText(/Mock response — Opportunity cost/);
    await ask("What is my score and personally best method?"); await screen.findByText(/Mock response — No learning records are shared/);
    expect(screen.queryByText(/65%/)).toBeNull(); expect(await readdir(EMPTY_CHAT_DIRECTORY)).toEqual(beforeFiles); cleanup();
  });
  it("accepts a second verified account while rejecting unsigned genuine-project claims, forged records and unapproved origins", async () => {
    const url = "http://127.0.0.1:18086/api/profile-chat";
    const additional = await fetch(url + "/access", { headers: headers(otherToken) });
    expect(additional.status).toBe(200); expect(await additional.json()).toMatchObject({ available: true, paidInference: "disabled", profileState: { status: "withheld", recordsShared: false } });
    const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");
    const wrongRealm = `${encode({ alg: "none", typ: "JWT" })}.${encode({ sub: EMPTY_CHAT_UID, aud: "edulience-920ba", iss: "https://securetoken.google.com/edulience-920ba", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })}.`;
    expect((await fetch(url + "/access", { headers: headers(wrongRealm) })).status).toBe(401);
    expect((await fetch(url, { method: "POST", headers: headers(token), body: JSON.stringify({ question: "Hello", messages: [], facts: [{ value: .65 }] }) })).status).toBe(400);
    expect((await fetch(url + "/access", { headers: { ...headers(token), Origin: "http://example.invalid" } })).status).toBe(403);
  });
  it("blocks a mock-mode client before it can accidentally call a live provider", async () => {
    const create = vi.fn(() => { throw new Error("Provider must not be invoked"); });
    const app = express(), chat = attachLocalProfileChat(app, { client: { responses: { create } }, enabled: true, onlyOwnerUid: EMPTY_CHAT_UID, conversationMode: "educational", profileReader: createWithheldProfileChatReader() });
    const server = app.listen(0, "127.0.0.1"); await once(server, "listening");
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/profile-chat`, { method: "POST", headers: headers(token), body: JSON.stringify({ question: "Do not call AI", messages: [] }) });
      expect(response.status).toBe(409); expect(create).not.toHaveBeenCalled();
    } finally { server.closeAllConnections(); await new Promise(done => server.close(done)); await chat.close(); }
  });
  it("leaves Training chat disabled and all finished paid tickets untouched", async () => {
    const res = await fetch("http://127.0.0.1:18084/api/profile-chat/access", { headers: { Authorization: `Bearer ${token}` } });
    expect(await res.json()).toMatchObject({ available: false, acceptedEvidence: "not-enabled" });
    expect(await readdir(EMPTY_CHAT_DIRECTORY)).toEqual(beforeFiles);
  });
});
