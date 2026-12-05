// Explicit owner-authorized synthetic test only. Not imported by any app.
import { spawnSync } from "node:child_process";
import { readFile, open, mkdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { oneShotHash, oneShotManifestHash, oneShotWireRequest, oneShotCountRequest, REVISED_PROFILE_CHAT_RUN_ID, POST_REPAIR_AUTHORIZATION_ID } from "./profile-chat-one-shot-guard.mjs";
import { profileChatProviderDiagnostic, profileChatDiagnosticRedactions } from "./profile-chat-provider-diagnostics.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const postRepair = process.argv.includes("--execute-post-repair-owner-approved-2026-11-17") || process.argv.includes("--approved-post-repair-child");
const revised = postRepair || process.argv.includes("--execute-revised-owner-approved-2026-11-17") || process.argv.includes("--approved-revised-child");
if (!process.argv.includes("--approved-child") && !process.argv.includes("--approved-revised-child") && !process.argv.includes("--approved-post-repair-child")) {
  if (!revised && !process.argv.includes("--execute-owner-approved-2026-11-17")) throw new Error("Explicit dated owner approval required");
  const env = {};
  for (const key of ["SystemRoot", "windir", "ComSpec", "PATHEXT", "OS", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA"])
    if (process.env[key]) env[key] = process.env[key];
  Object.assign(env, { NODE_ENV: "development", PROFILE_CHAT_MODE: "owner-approved-local", GCLOUD_PROJECT: "demo-edulience-phase2a",
    FIREBASE_PROJECT_ID: "demo-edulience-phase2a", FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", FIRESTORE_EMULATOR_HOST: "127.0.0.1:18787",
    METADATA_SERVER_DETECTION: "none", DOTENV_CONFIG_QUIET: "true" });
  const result = spawnSync(process.execPath, ["--require", path.join(root, "test-support/no-dotenv.cjs"), fileURLToPath(import.meta.url), postRepair ? "--approved-post-repair-child" : revised ? "--approved-revised-child" : "--approved-child"],
    { env, cwd: root, stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const preview = JSON.parse(await readFile(path.join(root, revised ? "PROFILE_CHAT_ONE_SHOT_REVISED_PREVIEW.json" : "PROFILE_CHAT_ONE_SHOT_PREVIEW.json"), "utf8"));
  const expectedRequest = revised ? "e2d18787122c36548d7b700a68bd786d411cbe09c5d99387ef5d711e1dced394" : "9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0";
  const expectedManifest = revised ? "806560d78bbb5eac8fed9e9ba5c17122860402799eb4ee37d39aa379e5b6e3ab" : "ce76a1d14a127a7b6e5a141f81bb4a0eab0db1d38ff3dacc599417bb29f31a67";
  if (preview.requestSha256 !== expectedRequest || preview.approvalManifestSha256 !== expectedManifest ||
    oneShotHash(preview.providerRequest) !== preview.requestSha256 || oneShotManifestHash(preview) !== preview.approvalManifestSha256)
    throw new Error("Exact owner-approved authorization preview changed");
  const oldMarker = path.join(preview.ledgerDirectory, "edulience-profile-chat-live-2026-11-16-01.attempt.json");
  const oldMarkerHash = async () => createHash("sha256").update(await readFile(oldMarker)).digest("hex");
  const executionId = postRepair ? POST_REPAIR_AUTHORIZATION_ID : preview.runId;
  const revisedMarkerHash = async () => createHash("sha256").update(await readFile(path.join(preview.ledgerDirectory, `${REVISED_PROFILE_CHAT_RUN_ID}.attempt.json`))).digest("hex");
  if (revised) {
    const params = Object.fromEntries(["model", "instructions", "input", "store", "max_output_tokens", "text"].map(k => [k, preview.providerRequest[k]]));
    const wire = oneShotWireRequest(params);
    if (preview.runId !== REVISED_PROFILE_CHAT_RUN_ID || oneShotHash(wire) !== expectedRequest ||
      oneShotHash(oneShotCountRequest(wire)) !== oneShotHash(preview.tokenCountRequest) ||
      createHash("sha256").update(JSON.stringify(wire)).digest("hex") !== preview.serializedRequestSha256 ||
      await oldMarkerHash() !== "4d273dcdfdd03a558c1cecdfe36e7723d6b453835d9f39ec958c85c05d5ba400")
      throw new Error("Revised payload or consumed authorization differs");
    if (postRepair && await revisedMarkerHash() !== "26985944a45806d7c23b1afa935dc9ee71358e4bef19e5d7a9306fd454d9b570") throw new Error("Previous revised authorization differs");
    try { await access(path.join(preview.ledgerDirectory, `${executionId}.attempt.json`)); throw new Error("Revised authorization already consumed"); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  await mkdir(preview.ledgerDirectory, { recursive: true });
  const exclusiveJSON = async (name, value) => {
    const file = await open(path.join(preview.ledgerDirectory, name), "wx", 0o600);
    try { await file.writeFile(JSON.stringify(value, null, 2) + "\n"); await file.sync(); } finally { await file.close(); }
  };
  // Never replace these records or reset the existing one-shot attempt marker.
  const approvedAt = Date.now();
  const approval = { status: "owner-approved", runId: preview.runId, ...(postRepair ? { authorizationId: executionId } : {}), requestSha256: preview.requestSha256,
    manifestSha256: preview.approvalManifestSha256, reservationMicrousd: 10000, approvedAt, expiresAt: approvedAt + 30 * 60_000 };
  await exclusiveJSON(revised ? `${executionId}.approval.json` : "owner-approval-2026-11-17.json", { ...approval,
    ...(revised ? { interactiveMaximumTurns: 0, scope: "Explicit owner approval of revised hashes; one synthetic test only; no ongoing chat" }
      : { combinedMaximumReservationMicrousd: 50000, interactiveMaximumTurns: 5, scope: "Owner message 2026-11-17; synthetic demo owner only; Stage 2 requires Stage 1 success" }) });
  const { default: dotenv } = await import("dotenv");
  const secret = dotenv.parse(await readFile(path.join(root, ".env"))).OPENAI_API_KEY;
  if (!secret || /placeholder|^your|^replace|^sk-test/i.test(secret)) throw new Error("Existing provider credential unavailable");
  const { default: OpenAI } = await import("openai");
  const sdk = new OpenAI({ apiKey: secret, baseURL: "https://api.openai.com/v1", maxRetries: 0, timeout: 15000 });
  const receipt = { runId: preview.runId, ...(postRepair ? { authorizationId: executionId } : {}), requestSha256: preview.requestSha256, model: "gpt-6-luna", reservationMicrousd: 10000,
    startedAt: new Date().toISOString(), preflights: 0, inferenceDispatches: 0 };
  const providerError = (error, body) => profileChatProviderDiagnostic(error, {
    redactValues: profileChatDiagnosticRedactions(body, secret)
  });
  const client = { baseURL: sdk.baseURL, maxRetries: sdk.maxRetries, responses: {
    inputTokens: { count: async (body, options) => {
      receipt.preflights++;
      try { const count = await sdk.responses.inputTokens.count(body, options); receipt.tokenCount = count; return count; }
      catch (error) { receipt.providerError = providerError(error, body); throw error; }
    } },
    create: (body, options) => ({ withResponse: async () => {
      receipt.inferenceDispatches++;
      try {
        const response = await sdk.responses.create(body, options).withResponse();
        receipt.provider = { httpStatus: response.response.status, id: response.data.id, model: response.data.model, status: response.data.status,
          requestId: response.request_id, usage: response.data.usage, outputText: response.data.output_text };
        return response;
      } catch (error) { receipt.providerError = providerError(error, body); throw error; }
    } })
  } };
  let transport, admin, backend, listener;
  try {
    const { initializeApp, deleteApp } = await import("firebase-admin/app");
    const { getAuth } = await import("firebase-admin/auth");
    const { createCompletionEmulatorFirestore } = await import("../dist-backend/backend/trainingCompletion.js");
    const { assertDemoProfileChatEnvironment } = await import("./local-profile-chat.mjs");
    assertDemoProfileChatEnvironment();
    admin = initializeApp({ projectId: "demo-edulience-phase2a", credential: { getAccessToken: async () => ({ access_token: "owner", expires_in: 3600 }) } }, "approved-profile-chat-operator");
    const auth = getAuth(admin), email = "profile-chat-synthetic-20261116@example.invalid";
    let password, existing = false;
    if (revised) {
      try {
        const user = await auth.getUser(preview.syntheticUid);
        if (user.email !== email || user.disabled) throw new Error("Synthetic owner differs");
        const login = JSON.parse(await readFile(path.join(preview.ledgerDirectory, "synthetic-local-login.json"), "utf8"));
        if (login.uid !== preview.syntheticUid || login.email !== email || login.authEmulator !== "http://127.0.0.1:9099") throw new Error("Synthetic login differs");
        password = login.password; existing = true;
      } catch (error) { if (error.code !== "auth/user-not-found") throw error; }
    }
    if (!existing) {
      password = randomBytes(24).toString("base64url");
      await auth.createUser({ uid: preview.syntheticUid, email, password, displayName: "Synthetic Profile Chat Test" });
    }
    transport = createCompletionEmulatorFirestore();
    if (!existing) await transport.getFirestore().runTransaction(async tx => {
      const ref = transport.getFirestore().doc(`users/${preview.syntheticUid}`);
      tx.create(ref, preview.syntheticDocuments.root);
      tx.create(ref.collection("manualTrainingSessions").doc(preview.syntheticDocuments.manual.sessionId), preview.syntheticDocuments.manual);
    });
    if (!existing) await exclusiveJSON(revised ? `${executionId}.synthetic-local-login.json` : "synthetic-local-login.json",
      { email, password, uid: preview.syntheticUid, authEmulator: "http://127.0.0.1:9099" });
    const login = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-local-only", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
    const signed = await login.json();
    if (!login.ok || signed.localId !== preview.syntheticUid || !signed.idToken) throw new Error("Synthetic Emulator authentication failed");
    const { createApprovedOneShotBackend } = await import("./profile-chat-one-shot-backend.mjs");
    backend = await createApprovedOneShotBackend({ preview, approval, client });
    listener = backend.app.listen(18085, "127.0.0.1"); await once(listener, "listening");
    const result = await fetch(preview.localEndpoint, { method: "POST", headers: { Authorization: `Bearer ${signed.idToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(preview.localRequest), signal: AbortSignal.timeout(40000) });
    receipt.httpStatus = result.status; receipt.backendResponse = await result.json();
    receipt.finishedAt = new Date().toISOString();
    if (revised && await oldMarkerHash() !== "4d273dcdfdd03a558c1cecdfe36e7723d6b453835d9f39ec958c85c05d5ba400") throw new Error("Original consumed marker changed");
    if (postRepair && await revisedMarkerHash() !== "26985944a45806d7c23b1afa935dc9ee71358e4bef19e5d7a9306fd454d9b570") throw new Error("Previous revised consumed marker changed");
    await exclusiveJSON(revised ? `${executionId}.result.json` : "stage1-result.json", receipt);
    console.log(JSON.stringify(receipt, null, 2));
    if (result.status !== 200) process.exitCode = 2;
    await deleteApp(admin); admin = null;
  } catch (error) {
    receipt.failure = { name: error.name, code: error.code ?? null, message: "Approved test stopped; no automatic retry permitted." };
    await exclusiveJSON(revised ? `${executionId}.failure.json` : "stage1-failure.json", receipt);
    console.log(JSON.stringify(receipt, null, 2)); process.exitCode = 2;
  } finally {
    if (listener) { listener.closeAllConnections(); await new Promise(done => listener.close(done)); }
    if (backend) await backend.close();
    if (transport) await transport.close();
    if (admin) { const { deleteApp } = await import("firebase-admin/app"); await deleteApp(admin); }
  }
}
