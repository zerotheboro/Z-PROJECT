// Activation/serving adapter for the EXISTING Profile Assistant. Never deployed.
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { once } from "node:events";
import { OWNER_TRIAL_ID, OWNER_TRIAL_ROOT, OWNER_TRIAL_PROTOCOL, OWNER_TRIAL_LIMITS, issueOwnerTrial, loadOwnerTrial, createOwnerTrial, ownerTrialTimePolicy, removeOwnerTrialExpiration } from "./profile-chat-owner-trial.mjs";
import { createLocalChatMessageQuota, createLocalMockChatMessageQuota, initializeLocalChatMessageQuota } from "./profile-chat-message-quota.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const liveQuotaDirectory = path.join(root, ".local-profile-chat-state/live-messages-v1");
export function ownerTrialMessageQuota({ priorDirectory = path.join(root, ".local-profile-chat-state/messages-v1"), liveDirectory = liveQuotaDirectory } = {}) {
  const prior = createLocalMockChatMessageQuota({ directory: priorDirectory });
  const live = createLocalChatMessageQuota({ directory: liveDirectory });
  const combine = (a, b) => ({ limit: 10, used: Math.min(10, a.used + b.used), remaining: Math.max(0, 10 - a.used - b.used), reset: "none" });
  return { async status(identity) { return combine(await prior.status(identity), await live.status(identity)); },
    async run(request, operation) {
      const old = await prior.status(request), current = combine(old, await live.status(request));
      const result = await live.run(request, () => current.remaining ? operation() : { status: 429, body: { code: "chat_message_quota_exhausted", error: "Your existing chat allowance is exhausted.", messageAllowance: current } });
      return { ...result, body: { ...result.body, ...(result.body.messageAllowance ? { messageAllowance: combine(old, result.body.messageAllowance) } : {}) } };
    } };
}
async function providerClient() {
  const { default: dotenv } = await import("dotenv");
  const secret = dotenv.parse(await readFile(path.join(root, ".env"))).OPENAI_API_KEY;
  if (!secret || /placeholder|^your|^replace|^sk-test/i.test(secret)) throw new Error("Existing server-side OpenAI credential unavailable");
  const { default: OpenAI } = await import("openai");
  return new OpenAI({ apiKey: secret, baseURL: "https://api.openai.com/v1", maxRetries: 0, timeout: 15000 });
}
export async function verifyOwnerTrialProvider() {
  const provider = await providerClient();
  let model;
  try { model = await provider.models.retrieve("gpt-6-luna", { timeout: 15000, maxRetries: 0 }); }
  catch (error) { throw new Error(`Provider metadata verification failed (HTTP ${Number.isInteger(error.status) ? error.status : "unknown"}); no trial was issued`); }
  if (model?.id !== "gpt-6-luna") throw new Error("Expected provider model unavailable");
  return { provider, modelId: model.id };
}
export async function serveIssuedOwnerRecordTrial() {
  if (process.env.NODE_ENV === "production" || !process.execArgv.join(" ").includes("no-dotenv.cjs") || process.env.OPENAI_API_KEY || process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw new Error("Sanitized, separate local chat process required");
  const approval = await loadOwnerTrial();
  const { firebaseClientConfig } = await import("../firebaseClientConfig.js");
  if (firebaseClientConfig.projectId !== approval.projectId) throw new Error("Approved Firebase project changed");
  const { initializeNormalProfileChatAuth } = await import("./profile-chat-auth.mjs");
  const normalAccountAuth = initializeNormalProfileChatAuth(firebaseClientConfig);
  Object.assign(process.env, { GCLOUD_PROJECT: "demo-edulience-phase2a", FIREBASE_PROJECT_ID: "demo-edulience-phase2a", FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", FIRESTORE_EMULATOR_HOST: "127.0.0.1:18787", PROFILE_CHAT_MODE: "owner-approved-local" });
  const messageQuota = ownerTrialMessageQuota();
  await messageQuota.status({ namespace: approval.projectId, uid: approval.ownerUid });
  const timePolicy = await ownerTrialTimePolicy(approval);
  const provider = Date.now() >= approval.activatedAt && (timePolicy.expiresAt === null || Date.now() < timePolicy.expiresAt) ? await providerClient() : undefined;
  const trial = createOwnerTrial({ approval, provider });
  // Expired grants still serve an honest expired status, never renew or fall
  // back to simulated responses presented as real AI.
  const { createOwnProfileRecordReader } = await import("./profile-chat-records.mjs");
  await import("./build-profile-chat-history.mjs");
  const { attachLocalProfileChat } = await import("./local-profile-chat.mjs");
  const { createWithheldProfileChatReader } = await import("../profileChat.js");
  const { createConfiguredRecommendationCredits } = await import("./profile-chat-shared-authority.mjs");
  const { default: bridgeDotenv } = await import("dotenv");
  const quotaSettings = bridgeDotenv.parse(await readFile(path.join(root,".env")));
  const normalAccountCredits = createConfiguredRecommendationCredits({projectId:approval.projectId,ownerUid:approval.ownerUid,settings:quotaSettings});
  const reader = createWithheldProfileChatReader();
  const { default: express } = await import("express"), { default: cors } = await import("cors");
  const app = express(), origins = new Set(["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5174", "http://127.0.0.1:5174"]);
  app.use((req, res, next) => {
    if (!["localhost:18086", "127.0.0.1:18086"].includes(req.headers.host) || req.headers.origin && !origins.has(req.headers.origin)) return res.status(403).json({ error: "Configured local frontend required" }); next();
  });
  app.use(cors({ origin: (origin, done) => done(null, !origin || origins.has(origin)), methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Authorization", "Content-Type", "X-Edulience-Chat-Mode", "X-Edulience-Chat-Request-Id", "X-Edulience-Profile-Context", "X-Edulience-Loaded-History", "X-Edulience-Owner-Trial"] }));
  app.get("/api/profile-chat/health", (_req, res) => res.json({ service: "edulience-profile-chat", protocolVersion: 1, connected: true, transportMode: "live", paidInference: "owner-approved-bounded", recordsPolicy: "none", trialPolicy: OWNER_TRIAL_PROTOCOL,
    wallClockExpiration: timePolicy.wallClockExpiration, limits: { ...OWNER_TRIAL_LIMITS, durationMs: timePolicy.expiresAt === null ? null : OWNER_TRIAL_LIMITS.durationMs } }));
  const service = attachLocalProfileChat(app, { client: trial.client, enabled: true, transportMode: "live", conversationMode: "educational", profileReader: reader, recordsPolicy: "none",
    normalAccountAuth, normalAccountCredits, onlyOwnerUid: approval.ownerUid, messageQuota, sharedCreditsEnabled: true, ownerRecordTrial: trial, readOwnRecords: createOwnProfileRecordReader({ normalProjectId: approval.projectId }),
    accessStatus: async () => ({ ...await trial.status(), profileState: (await reader()).state }) });
  const server = app.listen(18086, "127.0.0.1"); await once(server, "listening");
  console.log(JSON.stringify({ id: OWNER_TRIAL_ID, port: 18086, model: approval.model, ...(await trial.status()), inferenceDispatchesAtStartup: 0, recordsSharedAtStartup: 0 }));
  let stopped = false;
  const stop = async () => { if (stopped) return; stopped = true; server.closeAllConnections(); await new Promise(done => server.close(done)); await service.close(); await normalAccountAuth.close(); if (process.connected) process.disconnect(); };
  process.once("SIGINT", () => void stop()); process.once("SIGTERM", () => void stop()); process.once("disconnect", () => void stop());
  process.on("message", message => { if (message?.type === "shutdown") void stop(); });
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args[0] === "--remove-expiry" && args.length === 3 && args[1] === "--owner-uid" && process.env.NODE_ENV === "test" && process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) {
    // Explicit owner instruction; no credential loading or provider request.
    const policy = await removeOwnerTrialExpiration({ ownerUid: args[2] });
    console.log(JSON.stringify({ id: OWNER_TRIAL_ID, ...policy, newTrial: false, countersReset: false, paidCalls: 0 }));
  } else {
  if (process.env.NODE_ENV === "test" && process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) {
    if (!(args.length === 1 && args[0] === "--verify-provider") && !(args.length === 3 && args[0] === "--activate" && args[1] === "--owner-uid")) throw new Error("Choose --verify-provider or --activate --owner-uid <approved UID>");
    // Same explicit isolated development-child pattern as earlier approved
    // one-shot runners. The OFFLINE test process remains network-disabled.
    const env = {};
    for (const key of ["SystemRoot", "windir", "ComSpec", "PATHEXT", "OS", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA"]) if (process.env[key]) env[key] = process.env[key];
    Object.assign(env, { NODE_ENV: "development", METADATA_SERVER_DETECTION: "none", DOTENV_CONFIG_QUIET: "true" });
    const child = spawnSync(process.execPath, ["--require", path.join(root, "test-support/no-dotenv.cjs"), fileURLToPath(import.meta.url), args[0] === "--verify-provider" ? "--verify-provider-child" : "--activation-child", ...(args[0] === "--activate" ? [args[2]] : [])], { env, cwd: root, stdio: "inherit", windowsHide: true });
    if (child.error) throw child.error; process.exitCode = child.status ?? 1;
  } else {
  if (process.env.NODE_ENV !== "development" || !process.execArgv.join(" ").includes("no-dotenv.cjs") || process.env.OPENAI_API_KEY ||
    !(args.length === 1 && args[0] === "--verify-provider-child") && !(args.length === 2 && args[0] === "--activation-child")) throw new Error("Explicit sanitized owner-trial child required");
  if (args[0] === "--verify-provider-child") {
    const verified = await verifyOwnerTrialProvider();
    console.log(JSON.stringify({ provider: "OpenAI", model: verified.modelId, endpoint: verified.provider.baseURL, maxRetries: 0, metadataVerified: true, inferenceCalls: 0, recordsShared: 0, trialIssued: false }));
  } else {
  if (existsSync(path.join(OWNER_TRIAL_ROOT, `${OWNER_TRIAL_ID}.issued.json`))) throw new Error("This owner authorization was already issued; no renewal or reset permitted");
  // Non-billing provider metadata check before starting the immutable hour.
  await verifyOwnerTrialProvider();
  await initializeLocalChatMessageQuota(liveQuotaDirectory);
  const messageAllowance = await ownerTrialMessageQuota().status({ namespace: "edulience-920ba", uid: args[1] });
  if (!messageAllowance.remaining) throw new Error("Existing quota exhausted; no reset authorized");
  const approval = await issueOwnerTrial({ ownerUid: args[1] });
  console.log(JSON.stringify({ id: approval.id, expiresAt: new Date(approval.expiresAt).toISOString(), messageAllowance, paidCalls: 0, status: "issued-owner-only-consent-required", directory: OWNER_TRIAL_ROOT }));
  }
  }
}
}
