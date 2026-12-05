// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { localProfileChatConnector, profileChatAccess, profileChatBase, profileChatSessionAccess } from "./profileChat";
import type { ProfileChatRequest } from "./profileAssistantContext";
const mocks = vi.hoisted(() => ({ auth: { currentUser: null as User | null }, config: { apiBase: "http://127.0.0.1:18084" } as { apiBase: string } | null, fetch: vi.fn() }));
vi.mock("../firebase", () => ({ auth: mocks.auth }));
vi.mock("./localTrainingCompletionConfig", () => ({ localCompletionConfig: () => mocks.config }));
const serverFact = { id: "server-only", label: "Active Recall Lab", value: .65, unit: "ratio" as const, correct: 13, total: 20, source: "legacy practice", date: null, definition: "Recorded task accuracy, not mastery." };
const sharedCredits = { limit: 3, used: 0, reserved: 0, remaining: 3, plan: "free", deep: { limit: 0, used: 0, reserved: 0, remaining: 0, available: false }, dayKey: "2026-12-04", timezone: "UTC" };
const request: ProfileChatRequest = { question: "Explain my result", messages: [{ role: "user", text: "Why?" }, { role: "assistant", text: "UNTRUSTED MODEL REPLY" }], checkpoint: "manual:session",
  context: { ownerUid: "a", scope: "test", facts: [{ ...serverFact, id: "untrusted", value: 1 }], limitations: ["PRIVATE BROWSER DATA"] } };
beforeEach(() => {
  vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_PROFILE_CHAT", "owner-approved-local");
  vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", "");
  mocks.config = { apiBase: "http://127.0.0.1:18084" }; mocks.auth.currentUser = { uid: "a", getIdToken: vi.fn(async () => "token-a") } as unknown as User;
  mocks.fetch.mockReset(); vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("accepts only an explicitly amended owner expiry, preserving the existing paid allowance", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT", "mock-local"); vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", "http://localhost:18086");
  const data = { available: true, sharedCredits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "withheld" },
    transportMode: "live", paidInference: "owner-approved-bounded", trialPolicy: "authenticated-owner-records-1",
    messageAllowance: { limit: 10, used: 7, remaining: 3, reset: "none" }, localSession: { reason: "active", expiresAt: null, turnsRemaining: 7, wallClockExpiration: "owner-removed" } };
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => data });
  expect(await profileChatSessionAccess("a", new AbortController().signal)).toMatchObject({ available: true, expiresAt: null, mode: "live", messageAllowance: { used: 7, remaining: 3 } });
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ...data, localSession: { ...data.localSession, wallClockExpiration: undefined } }) });
  await expect(profileChatSessionAccess("a", new AbortController().signal)).rejects.toThrow("Bounded owner trial");
});
it("denies Firebase anonymous guests before sending an access or inference request", async () => {
  mocks.auth.currentUser = { ...mocks.auth.currentUser!, isAnonymous: true };
  await expect(profileChatAccess("a", new AbortController().signal)).rejects.toThrow("authentication");
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("keeps explicit local testing separate from the production Recommendation backend", () => {
  expect(profileChatBase()).toBe("http://127.0.0.1:18084"); mocks.config = null; expect(profileChatBase()).toBeNull();
  mocks.config = { apiBase: "http://127.0.0.1:18084" }; vi.stubEnv("PROD", true); expect(profileChatBase()).toBe("https://z-project-ba3t.onrender.com");
  vi.stubEnv("PROD", false); vi.stubEnv("VITE_PROFILE_CHAT", ""); expect(profileChatBase()).toBeNull(); expect(mocks.fetch).not.toHaveBeenCalled();
});
it("can target a separate loopback chat process while leaving the Training API base unchanged", () => {
  vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", "http://127.0.0.1:18086");
  expect(profileChatBase()).toBe("http://127.0.0.1:18086");
  expect(mocks.config?.apiBase).toBe("http://127.0.0.1:18084");
  mocks.config = null; expect(profileChatBase()).toBeNull();
});
it.each(["https://example.com", "http://example.com", "http://0.0.0.0:18086", "http://user@localhost:18086", "http://localhost:18086/path", "http://localhost:18086?uid=a"])("rejects unsafe chat API override %s", value => {
  vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", value); expect(profileChatBase()).toBeNull();
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("checks capability separately and sends only authenticated questions, not client facts or owner identifiers", async () => {
  mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ available: true, sharedCredits, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ text: "13 out of 20 is 65%.", facts: [serverFact], factIds: [serverFact.id], scope: "legacy-profile-only" }) });
  expect(await profileChatAccess("a", new AbortController().signal)).toBe(true);
  expect(await localProfileChatConnector.send(request, new AbortController().signal)).toMatchObject({ facts: [serverFact] });
  const [url, init] = mocks.fetch.mock.calls[1]; expect(url).toBe("http://127.0.0.1:18084/api/profile-chat");
  expect(init.headers.Authorization).toBe("Bearer token-a");
  expect(JSON.parse(init.body)).toEqual({ question: request.question, messages: [{ role: "user", text: "Why?" }], checkpoint: request.checkpoint });
  expect(init.body).not.toMatch(/ownerUid|PRIVATE|untrusted|UNTRUSTED/);
});
it("does not authorize genuine chat using an old separate balance without confirmed shared credits", async () => {
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ available: true, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", messageAllowance: { limit: 10, used: 0, remaining: 10, reset: "none" } }) });
  expect(await profileChatSessionAccess("a", new AbortController().signal)).toMatchObject({ available: false, reason: "credits-unavailable" });
  expect(mocks.fetch.mock.calls).toHaveLength(1);
});
it("rejects wrong owners and changes during token acquisition without sending data", async () => {
  await expect(profileChatAccess("b", new AbortController().signal)).rejects.toThrow();
  mocks.auth.currentUser!.getIdToken = vi.fn(async () => { mocks.auth.currentUser = { uid: "b" } as User; return "old"; });
  await expect(localProfileChatConnector.send(request, new AbortController().signal)).rejects.toThrow(); expect(mocks.fetch).not.toHaveBeenCalled();
});
it("drops late previous-account responses and invalid source references", async () => {
  mocks.fetch.mockImplementationOnce(async () => { mocks.auth.currentUser = { uid: "b" } as User; return { ok: true, json: async () => ({ available: true }) }; });
  await expect(profileChatAccess("a", new AbortController().signal)).rejects.toThrow();
  mocks.auth.currentUser = { uid: "a", getIdToken: async () => "token" } as User;
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ text: "Invented source", factIds: ["victim"], facts: [serverFact], scope: "legacy-profile-only" }) });
  await expect(localProfileChatConnector.send(request, new AbortController().signal)).rejects.toThrow("Unconfirmed source");
});
it("fails honestly for disabled services, malformed values and unavailable metrics", async () => {
  mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ available: false, scope: "legacy-profile-only", acceptedEvidence: "not-enabled" }) });
  expect(await profileChatAccess("a", new AbortController().signal)).toBe(false);
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ text: "Unknown", facts: [{ ...serverFact, value: 99 }], factIds: [serverFact.id], scope: "legacy-profile-only" }) });
  await expect(localProfileChatConnector.send(request, new AbortController().signal)).rejects.toThrow();
  mocks.fetch.mockResolvedValue({ ok: false }); await expect(profileChatAccess("a", new AbortController().signal)).rejects.toThrow();
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ available: true, scope: "unexpected", acceptedEvidence: "enabled" }) });
  await expect(profileChatAccess("a", new AbortController().signal)).rejects.toThrow("Unconfirmed profile chat availability");
});
it("sends educational conversation as bounded unverified context, excludes client facts and rejects fake evidence", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_CONVERSATION_MODE", "educational");
  const answer = { text: "Opportunity cost is the next best alternative forgone.", factIds: [], facts: [], scope: "legacy-profile-only", answerKind: "general-explanation" };
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => answer });
  expect(await localProfileChatConnector.send(request, new AbortController().signal)).toMatchObject({ answerKind: "general-explanation" });
  const body = JSON.parse(mocks.fetch.mock.calls[0][1].body);
  expect(body.messages).toEqual(request.messages); expect(body).not.toHaveProperty("context"); expect(body).not.toHaveProperty("ownerUid");
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ...answer, answerKind: "profile-evidence", facts: [serverFact], factIds: [serverFact.id] }) });
  await expect(localProfileChatConnector.send(request, new AbortController().signal)).rejects.toThrow("Unexpected evidence");
});
it("requires the empty-account mode and empty evidence state on the educational access endpoint", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_CONVERSATION_MODE", "educational");
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ available: false, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "empty" } }) });
  expect(await profileChatAccess("a", new AbortController().signal)).toBe(false);
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ available: true, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "profile-only" }) });
  await expect(profileChatAccess("a", new AbortController().signal)).rejects.toThrow("Empty account");
});
it("routes mock-only chat independently of Training/demo flags and refuses a live backend", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT", "mock-local"); vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", "http://localhost:18086"); mocks.config = null;
  expect(profileChatBase()).toBe("http://localhost:18086");
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ available: true, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "withheld" }, transportMode: "live" }) });
  await expect(profileChatAccess("a", new AbortController().signal)).rejects.toThrow("Mock-only");
  expect(mocks.fetch.mock.calls[0][1].headers["X-Edulience-Chat-Mode"]).toBe("mock");
  vi.stubEnv("PROD", true); expect(profileChatBase()).toBe("https://z-project-ba3t.onrender.com");
});
it("withholds checkpoint metadata independently of inference mode and never presents a mocked response as genuine inference", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT_RECORDS", "none");
  const answer = { text: "No Profile evidence is shared.", factIds: [], facts: [], scope: "legacy-profile-only", answerKind: "missing-profile-evidence" };
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => answer });
  await localProfileChatConnector.send(request, new AbortController().signal);
  expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).not.toHaveProperty("checkpoint");
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ...answer, transportMode: "mock", paidInference: "disabled" }) });
  await expect(localProfileChatConnector.send(request, new AbortController().signal)).rejects.toThrow("not real-model");
});

it("retains explicitly separate preview accounting and accepts a null development-preview expiry", async () => {
  vi.stubEnv("VITE_PROFILE_CHAT", "mock-local"); vi.stubEnv("VITE_PROFILE_CHAT_API_BASE_URL", "http://localhost:18086");
  vi.stubEnv("VITE_PROFILE_CHAT_MESSAGE_QUOTA", "fixed-10");
  const data = { available: true, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", conversationMode: "educational", profileState: { status: "withheld" }, transportMode: "mock", paidInference: "disabled",
    localSession: { reason: "active", expiresAt: null }, messageAllowance: { limit: 10, used: 3, remaining: 7, reset: "none", accounting: "mock-preview" } };
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => data });
  const { profileChatSessionAccess } = await import("./profileChat");
  expect(await profileChatSessionAccess("a", new AbortController().signal)).toMatchObject({ available: true, expiresAt: null, messageAllowance: { remaining: 7, accounting: "mock-preview" } });
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ...data, messageAllowance: { ...data.messageAllowance, accounting: "real-inference" } }) });
  await expect(profileChatAccess("a", new AbortController().signal)).rejects.toThrow("Unconfirmed chat allowance");
});
