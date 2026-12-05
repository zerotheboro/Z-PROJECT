// Local chat authentication only. Never imports Firestore or an AI provider.
import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

export function chatTokenProject(token) {
  if (typeof token !== "string" || token.length > 16000 || token.split(".").length !== 3) throw new Error("Invalid Firebase token");
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  if (!payload || typeof payload !== "object" || typeof payload.aud !== "string") throw new Error("Invalid token audience");
  // Routing hint ONLY. The selected Firebase verifier must independently verify
  // the token. No UID, role or other claim from this decode grants access.
  return payload.aud;
}

export function createNormalProfileChatVerifier({ auth, projectId, apiKey, fetchImpl = fetch, now = Date.now }) {
  if (!auth || auth.emulatorMode !== false || !/^[a-z][a-z0-9-]{4,60}$/.test(projectId ?? "") || projectId.startsWith("demo-") || typeof apiKey !== "string" || !apiKey)
    throw new Error("Signed-token Firebase authentication configuration required");
  return async token => {
    if (auth.emulatorMode !== false || chatTokenProject(token) !== projectId) throw new Error("Firebase environment mismatch");
    const header = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
    if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) throw new Error("Signed Firebase ID token required");
    // The SDK verifies signature, certificate/key ID, issuer, audience and expiry.
    // Revocation/disablement is checked immediately below against Firebase Auth's
    // documented end-user accounts:lookup endpoint, not skipped. This avoids
    // requiring a privileged service-account key for local records-free chat.
    const decoded = await auth.verifyIdToken(token, false);
    const seconds = Math.floor(now() / 1000);
    if (decoded.aud !== projectId || decoded.iss !== `https://securetoken.google.com/${projectId}` || decoded.firebase?.tenant !== undefined || decoded.firebase?.sign_in_provider === "anonymous" ||
      typeof decoded.uid !== "string" || !decoded.uid || decoded.uid.length > 128 || decoded.uid !== decoded.sub ||
      !Number.isSafeInteger(decoded.auth_time) || decoded.auth_time < 0 || decoded.auth_time > seconds ||
      !Number.isSafeInteger(decoded.iat) || decoded.iat < decoded.auth_time || decoded.iat > seconds ||
      !Number.isSafeInteger(decoded.exp) || decoded.exp <= seconds) throw new Error("Invalid verified Firebase claims");
    const response = await fetchImpl(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }),
      redirect: "error", signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error("Firebase account status could not be verified");
    const body = await response.json();
    const user = Array.isArray(body?.users) && body.users.length === 1 ? body.users[0] : null;
    if (!user || user.localId !== decoded.uid || user.disabled === true || user.disabled !== undefined && typeof user.disabled !== "boolean" || user.tenantId !== undefined)
      throw new Error("Firebase account is missing, disabled or inconsistent");
    // Firebase's validSince is the same boundary used by Admin SDK
    // tokensValidAfterTime. Absent/zero means no revocation boundary, matching
    // Admin SDK semantics. Missing/deleted accounts have already been rejected.
    const validSince = user.validSince === undefined ? 0 : typeof user.validSince === "string" && /^\d{1,12}$/.test(user.validSince) ? Number(user.validSince) : NaN;
    if (!Number.isSafeInteger(validSince) || validSince < 0 || decoded.auth_time < validSince) throw new Error("Firebase session revoked or status malformed");
    // Strip account biography and custom claims; chat needs only verified identity.
    return { uid: decoded.uid, sub: decoded.sub, aud: decoded.aud, iss: decoded.iss, auth_time: decoded.auth_time, iat: decoded.iat, exp: decoded.exp, firebase: { sign_in_provider: decoded.firebase?.sign_in_provider } };
  };
}

export function initializeNormalProfileChatAuth(config) {
  // Initialize before the isolated Emulator environment is set. The pinned SDK
  // captures emulatorMode per Auth instance; assert it, and fail closed if an SDK
  // change invalidates this isolation. Never toggle environment during requests.
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS)
    throw new Error("Normal-account verifier requires a separate credential-free initialization");
  const app = initializeApp({ projectId: config.projectId, credential: { getAccessToken: async () => { throw new Error("Privileged credentials are not used by local profile chat"); } } }, `normal-profile-chat-auth-${randomUUID()}`);
  const auth = getAuth(app);
  return { projectId: config.projectId, verify: createNormalProfileChatVerifier({ auth, projectId: config.projectId, apiKey: config.apiKey }), close: () => deleteApp(app) };
}
