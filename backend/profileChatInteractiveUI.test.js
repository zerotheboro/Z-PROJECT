// @vitest-environment jsdom
// LIVE OPT-IN ONLY. Default runs skip this entire suite. Two explicit UI sends
// use the already approved, durably guarded localhost session; never an SDK/key.
import React from "react";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { ONE_SHOT_LEDGER_DIRECTORY } from "../scripts/profile-chat-one-shot-guard.mjs";
import { INTERACTIVE_ID, INTERACTIVE_DIRECTORY } from "../scripts/profile-chat-interactive-guard.mjs";
const mocks = vi.hoisted(() => ({ auth: { currentUser: null } }));
vi.mock("../src/firebase", () => ({ auth: mocks.auth, db: {} }));
vi.mock("../src/services/localTrainingCompletionConfig", () => ({ localCompletionConfig: () => ({ apiBase: "http://127.0.0.1:18084" }) }));
import ProfileAssistantLayout from "../src/components/ProfileAssistantLayout";

describe.skipIf(process.env.PROFILE_CHAT_LIVE_UI_QA !== "owner-approved-stage2-2026-11-17")("existing UI with the live bounded synthetic session (NOT browser QA)", () => {
  let app, auth, user, approval;
  const base = "http://127.0.0.1:18086";
  beforeAll(async () => {
    approval = JSON.parse(await readFile(path.join(INTERACTIVE_DIRECTORY, "session.json"), "utf8"));
    expect(approval.id).toBe(INTERACTIVE_ID); expect(Date.now()).toBeLessThan(approval.expiresAt);
    const login = JSON.parse(await readFile(path.join(ONE_SHOT_LEDGER_DIRECTORY, "edulience-profile-chat-live-2026-11-17-03.synthetic-local-login.json"), "utf8"));
    app = initializeApp({ projectId: "demo-edulience-phase2a", apiKey: "demo-local-only", authDomain: "localhost" }, "interactive-chat-live-ui-qa");
    auth = getAuth(app); connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    user = (await signInWithEmailAndPassword(auth, login.email, login.password)).user;
    expect(user.uid).toBe(approval.ownerUid); mocks.auth.currentUser = user;
    vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_PROFILE_CHAT", "owner-approved-local");
    vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", base); vi.stubEnv("VITE_PROFILE_CHAT_SYNTHETIC_SESSION", "owner-only");
  }, 20000);
  afterAll(async () => { cleanup(); mocks.auth.currentUser = null; if (app) await deleteApp(app); vi.unstubAllEnvs(); });
  it("authenticates, carries two real questions through the existing UI, preserves grounding, and clears on logout", async () => {
    const token = await user.getIdToken(), headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    for (const authorization of ["", "Bearer invalid-token"]) {
      expect((await fetch(base + "/api/profile-chat/access", { headers: { Authorization: authorization } })).status).toBe(401);
    }
    const access = await fetch(base + "/api/profile-chat/access", { headers }).then(r => r.json());
    expect(access).toMatchObject({ available: true, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" });
    expect(access.localSession.turnsRemaining).toBeGreaterThanOrEqual(2);
    const forged = await fetch(base + "/api/profile-chat", { method: "POST", headers, body: JSON.stringify({ question: "Explain", messages: [], uid: "another-owner" }) });
    expect(forged.status).toBe(400);
    const context = { ownerUid: user.uid, scope: "synthetic legacy fixture", facts: [], limitations: [] };
    const view = render(React.createElement(ProfileAssistantLayout, { context }, "Synthetic Learning Profile"));
    fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText(/Sending shares your question/);
    const questions = ["Explain the recorded 65% Active Recall Lab result and its limitations.", "Does that result prove mastery or that Active Recall is my best method? Explain why."];
    for (let i = 0; i < questions.length; i++) {
      await waitFor(() => expect(screen.getByRole("button", { name: "Send" }).disabled).toBe(true));
      await waitFor(() => expect(screen.getByLabelText("Ask about your profile").disabled).toBe(false), { timeout: 10000 });
      fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: questions[i] } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await waitFor(() => expect(screen.getAllByLabelText("AI response")).toHaveLength(i + 1), { timeout: 40000 });
    }
    const answers = screen.getAllByLabelText("AI response").map(node => node.textContent);
    expect(answers[0]).toMatch(/65%|13|20/); expect(answers[1]).toMatch(/mastery|best method/i);
    const after = await fetch(base + "/api/profile-chat/access", { headers }).then(r => r.json());
    expect(after.localSession.turnsUsed - access.localSession.turnsUsed).toBe(2);
    await writeFile(path.join(ONE_SHOT_LEDGER_DIRECTORY, `${INTERACTIVE_ID}.ui-qa.json`), JSON.stringify({ sessionId: INTERACTIVE_ID,
      environment: "jsdom UI with live localhost backend/Auth/Firestore/model; not real-browser QA", questions, answers, after: after.localSession }, null, 2) + "\n", { flag: "wx" });
    await signOut(auth); mocks.auth.currentUser = null;
    view.rerender(React.createElement(ProfileAssistantLayout, { context: { ...context, ownerUid: null } }, "Signed out"));
    await waitFor(() => expect(screen.queryAllByLabelText("AI response")).toHaveLength(0));
  }, 100000);
});
