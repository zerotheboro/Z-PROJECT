// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import type { ProfileAssistantContext } from "../services/profileAssistantContext";
const mocks = vi.hoisted(() => ({ auth: { currentUser: null as User | null }, fetch: vi.fn() }));
vi.mock("../firebase", () => ({ auth: mocks.auth }));
vi.mock("../services/localTrainingCompletionConfig", () => ({ localCompletionConfig: () => ({ apiBase: "http://127.0.0.1:18084" }) }));
const context: ProfileAssistantContext = { ownerUid: "a", scope: "legacy", facts: [], limitations: [] };
const credits = { limit: 3, used: 0, reserved: 0, remaining: 3, plan: "free", deep: { limit: 0, used: 0, reserved: 0, remaining: 0, available: false }, dayKey: "2026-12-04", timezone: "UTC" };
beforeEach(() => {
  sessionStorage.clear();
  vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_PROFILE_CHAT", "owner-approved-local");
  mocks.auth.currentUser = { uid: "a", getIdToken: async () => "token-a" } as User;
  mocks.fetch.mockReset(); vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("retains conversation across the same owner's Profile refresh while using fresh server context, and clears it on account changes", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_CONVERSATION_MODE", "educational");
  mocks.fetch.mockImplementation(async (_url, init) => ({ ok: true, json: async () => init.method === "GET"
    ? { available: true, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "empty" } }
    : { sharedCredits: credits, text: "Opportunity cost is the next best alternative forgone.", answerKind: "general-explanation", factIds: [], facts: [], scope: "legacy-profile-only" } }));
  const page = render(<ProfileAssistantLayout context={context}>Profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText(/Ask me about your learning progress/);
  fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: "Explain opportunity cost" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" })); await screen.findByText("Opportunity cost is the next best alternative forgone.");
  page.rerender(<ProfileAssistantLayout context={{ ...context, scope: "refreshed owner data" }}>Refreshed Profile</ProfileAssistantLayout>);
  expect(screen.getByText("Opportunity cost is the next best alternative forgone.")).toBeTruthy();
  await screen.findByText("AI credits remaining: 3");
  fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: "Give an example" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findAllByText("Opportunity cost is the next best alternative forgone.");
  const posts = mocks.fetch.mock.calls.filter(([, init]) => init.method === "POST");
  expect(JSON.parse(posts[1][1].body).messages).toHaveLength(2);
  mocks.auth.currentUser = { uid: "b", getIdToken: async () => "token-b" } as User;
  page.rerender(<ProfileAssistantLayout context={{ ...context, ownerUid: "b" }}>Other Profile</ProfileAssistantLayout>);
  expect(screen.queryByText("Opportunity cost is the next best alternative forgone.")).toBeNull();
});
it("connects the actual collapsible chat to the authenticated server projection, never browser metric claims", async () => {
  const fact = { id: "server-metric", label: "Memory Baseline", value: .65, correct: null, total: null, unit: "ratio", source: "latest legacy snapshot", date: null, definition: "Recorded task score, not mastery." };
  mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ available: true, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ sharedCredits: credits, text: "Your recorded result is 65%. Its question count is unavailable.", factIds: [fact.id], facts: [fact], scope: "legacy-profile-only", supported: true }) });
  render(<ProfileAssistantLayout context={context}>Your profile</ProfileAssistantLayout>);
  expect(mocks.fetch).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole("button", { name: "AI chat" }));
  await screen.findByText("AI credits remaining: 3");
  fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: "Explain my recorded percentage" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" })); await screen.findByText(/Its question count is unavailable/);
  expect(screen.getByLabelText("Sources")).toBeTruthy();
  expect(screen.getByText("latest legacy snapshot · Memory Baseline · Date not recorded")).toBeTruthy();
  expect(JSON.parse(mocks.fetch.mock.calls[1][1].body)).toEqual({ question: "Explain my recorded percentage", messages: [{ role: "user", text: "Explain my recorded percentage" }] });
  fireEvent.click(screen.getByRole("button", { name: "Collapse profile chat" })); expect(screen.queryByRole("region", { name: "Ask about your learning profile" })).toBeNull();
});
it("leaves the ordinary interface honestly unavailable when the server gate is closed", async () => {
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ available: false, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" }) });
  render(<ProfileAssistantLayout context={context}>Your profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText("Chat unavailable");
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true); expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/AI chat is unavailable right now/)).toBeTruthy();
  expect(screen.queryByText(/not connected yet/)).toBeNull();
});
it("reports a connection failure separately and retries only the authenticated availability check", async () => {
  mocks.fetch.mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ available: false, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" }) });
  render(<ProfileAssistantLayout context={context}>Your profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText(/Chat can\'t connect right now/);
  fireEvent.click(screen.getByRole("button", { name: "Retry connection" }));
  await screen.findByText(/AI chat is unavailable right now/);
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.fetch.mock.calls.every(([url, init]) => url.endsWith("/access") && init.method === "GET")).toBe(true);
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
});
it("explains a frontend with no chat opt-in without issuing requests or implying live AI", () => {
  vi.stubEnv("VITE_PROFILE_CHAT", ""); render(<ProfileAssistantLayout context={context}>Your profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" }));
  expect(screen.getByText(/AI chat is unavailable right now/)).toBeTruthy();
  expect(mocks.fetch).not.toHaveBeenCalled(); expect(screen.queryByRole("button", { name: "Retry connection" })).toBeNull();
});
it("rechecks the bounded session after a reply and disables further sends without losing the conversation", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_SYNTHETIC_SESSION", "owner-only");
  const fact = { id: "server-metric", label: "Active Recall Lab", value: .65, correct: 13, total: 20, unit: "ratio", source: "legacy practice", date: null, definition: "Recorded task score" };
  mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ available: true, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ sharedCredits: credits, text: "Your recorded result is 65%.", factIds: [fact.id], facts: [fact], scope: "legacy-profile-only" }) })
    .mockResolvedValue({ ok: true, json: async () => ({ available: false, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" }) });
  render(<ProfileAssistantLayout context={context}>Synthetic profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText("AI credits remaining: 3");
  fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value: "Explain" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("Your recorded result is 65%."); await screen.findByText(/AI chat is unavailable right now/);
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
  expect(mocks.fetch.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(1);
});
it("honestly reports an unreachable bounded session without claiming earlier conversations were never shared", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_SYNTHETIC_SESSION", "owner-only"); mocks.fetch.mockRejectedValue(new Error("expired service"));
  render(<ProfileAssistantLayout context={context}>Synthetic profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" }));
  await screen.findByText(/Chat can\'t connect right now/);
  expect(screen.queryByText(/records have not been sent/)).toBeNull();
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
});
it("keeps general educational conversation across turns while labeling missing personal evidence honestly", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_CONVERSATION_MODE", "educational");
  const access = { available: true, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "empty" } };
  const answer = (text: string, answerKind: string) => ({ ok: true, json: async () => ({ sharedCredits: credits, text, answerKind, factIds: [], facts: [], scope: "legacy-profile-only" }) });
  const answers = [answer("Opportunity cost is the next best alternative forgone.", "general-explanation"), answer("There are no saved scores. Your chat statements are not verified records.", "missing-profile-evidence")];
  mocks.fetch.mockImplementation(async (_url, init) => init.method === "GET" ? { ok: true, json: async () => access } : answers.shift());
  render(<ProfileAssistantLayout context={context}>Empty profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText(/Ask me about your learning progress/);
  const ask = (value: string) => { fireEvent.change(screen.getByLabelText("Ask about your profile"), { target: { value } }); fireEvent.click(screen.getByRole("button", { name: "Send" })); };
  ask("Explain opportunity cost"); await screen.findByText("General explanation");
  ask("Did I score 65%?"); await screen.findByText("Requested evidence unavailable");
  const posts = mocks.fetch.mock.calls.filter(([, init]) => init.method === "POST");
  expect(JSON.parse(posts[0][1].body).messages).toEqual([]);
  expect(JSON.parse(posts[1][1].body).messages).toEqual([{ role: "user", text: "Explain opportunity cost" }, { role: "assistant", text: "Opportunity cost is the next best alternative forgone." }]);
  expect(screen.queryByText("Based on:")).toBeNull();
});
it("shows the pending empty-account authorization without enabling Send or calling inference", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_CONVERSATION_MODE", "educational");
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ available: false, sharedCredits: credits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "empty" } }) });
  render(<ProfileAssistantLayout context={context}>Empty profile</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" })); await screen.findByText(/AI chat is unavailable right now/);
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
  expect(mocks.fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
});
