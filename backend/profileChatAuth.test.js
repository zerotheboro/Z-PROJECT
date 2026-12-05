import { generateKeyPairSync, sign } from "node:crypto";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { chatTokenProject, createNormalProfileChatVerifier } from "../scripts/profile-chat-auth.mjs";
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");
const projectId = "edulience-920ba", apiKey = "offline-public-web-key";
let app, auth, lookup, verifier, claims;
function token(change = {}, header = { alg: "RS256", kid: "offline-test-key", typ: "JWT" }, key = pair.privateKey) {
  const body = `${encode(header)}.${encode({ ...claims, ...change })}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), key).toString("base64url")}`;
}
beforeEach(() => {
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBeUndefined();
  app = initializeApp({ projectId, credential: { getAccessToken: async () => { throw new Error("No privileged credential in authentication tests"); } } }, `normal-chat-auth-${Math.random()}`);
  auth = getAuth(app); expect(auth.emulatorMode).toBe(false);
  // Mock only the certificate download. The real Firebase Admin SDK still
  // verifies RSA signatures, key IDs, audience, issuer and expiration.
  vi.spyOn(auth.idTokenVerifier.signatureVerifier.keyFetcher, "fetchPublicKeys").mockResolvedValue({ "offline-test-key": pair.publicKey.export({ type: "spki", format: "pem" }) });
  const now = Math.floor(Date.now() / 1000);
  claims = { sub: "normal-account-a", aud: projectId, iss: `https://securetoken.google.com/${projectId}`, iat: now - 10, auth_time: now - 20, exp: now + 3600, firebase: { sign_in_provider: "google.com" } };
  lookup = vi.fn(async (_url, init) => ({ ok: true, json: async () => ({ users: [{ localId: JSON.parse(Buffer.from(JSON.parse(init.body).idToken.split(".")[1], "base64url").toString()).sub, validSince: String(claims.auth_time - 1), disabled: false, email: "PRIVATE_AUTH_FIELD_NOT_FOR_CHAT" }] }) }));
  verifier = createNormalProfileChatVerifier({ auth, projectId, apiKey, fetchImpl: lookup });
});
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); if (app) await deleteApp(app); });
it("accepts distinct properly signed normal accounts without a UID allowlist and strips account biography", async () => {
  for (const uid of ["normal-account-a", "another-signed-in-account", "unicode-owner-β"]) {
    const verified = await verifier(token({ sub: uid })); expect(verified.uid).toBe(uid); expect(verified).not.toHaveProperty("email");
  }
  expect(lookup).toHaveBeenCalledTimes(3);
  expect(lookup.mock.calls.every(([url, init]) => url === `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}` && init.method === "POST" && Object.keys(JSON.parse(init.body)).join() === "idToken" && init.redirect === "error")).toBe(true);
});
it.each([
  ["wrong RSA key", {}, { alg: "RS256", kid: "offline-test-key" }, otherPair.privateKey],
  ["unsigned algorithm", {}, { alg: "none", kid: "offline-test-key" }, pair.privateKey],
  ["missing key ID", {}, { alg: "RS256" }, pair.privateKey],
  ["wrong project", { aud: "another-project" }],
  ["wrong issuer", { iss: "https://example.invalid" }],
  ["expired token", { exp: 1 }],
  ["future issue time", { iat: 9999999999 }],
  ["future authentication time", { auth_time: 9999999999 }],
  ["tenant not configured", { firebase: { tenant: "other-tenant" } }],
  ["anonymous guest", { firebase: { sign_in_provider: "anonymous" } }]
])("rejects %s before the account-status request", async (_name, change, header, key) => {
  await expect(verifier(token(change, header, key))).rejects.toThrow(); expect(lookup).not.toHaveBeenCalled();
});
it.each([
  ["revoked session", () => [{ localId: claims.sub, validSince: String(claims.auth_time + 1) }]],
  ["disabled account", () => [{ localId: claims.sub, disabled: true, validSince: "0" }]],
  ["deleted account", () => []],
  ["wrong account", () => [{ localId: "someone-else", validSince: "0" }]],
  ["malformed revocation boundary", () => [{ localId: claims.sub, validSince: "bad" }]],
  ["unconfigured tenant", () => [{ localId: claims.sub, validSince: "0", tenantId: "tenant" }]],
  ["ambiguous account response", () => [{ localId: claims.sub }, { localId: claims.sub }]]
])("rejects %s after a genuinely verified signature", async (_name, users) => {
  lookup.mockResolvedValue({ ok: true, json: async () => ({ users: users() }) });
  await expect(verifier(token())).rejects.toThrow(); expect(lookup).toHaveBeenCalledTimes(1);
});
it("fails closed when account-status verification is unavailable, without retries", async () => {
  lookup.mockRejectedValue(new Error("Auth service unavailable"));
  await expect(verifier(token())).rejects.toThrow(); expect(lookup).toHaveBeenCalledTimes(1);
});
it("retains real signature verification after the separate Emulator environment is configured", async () => {
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099");
  expect(auth.emulatorMode).toBe(false);
  await expect(verifier(token({}, { alg: "RS256", kid: "offline-test-key" }, otherPair.privateKey))).rejects.toThrow(); expect(lookup).not.toHaveBeenCalled();
  expect((await verifier(token())).uid).toBe(claims.sub);
});
it("never treats an unverified routing hint as authentication", async () => {
  expect(chatTokenProject(token())).toBe(projectId);
  expect(() => chatTokenProject("not-a-token")).toThrow();
  expect(() => createNormalProfileChatVerifier({ auth: { emulatorMode: true }, projectId, apiKey })).toThrow();
});
