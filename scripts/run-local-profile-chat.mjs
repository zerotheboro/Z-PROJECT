// Normal Edulience development configuration. Mock-only; cannot activate paid AI.
import path from "node:path";
import os from "node:os";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createLocalMockChatMessageQuota, initializeLocalChatMessageQuota } from "./profile-chat-message-quota.mjs";
const authChild = process.argv.includes("--local-auth-child");
if (authChild ? process.env.NODE_ENV !== "development" || !process.execArgv.join(" ").includes("no-dotenv.cjs") || process.env.OPENAI_API_KEY || process.env.FIREBASE_AUTH_EMULATOR_HOST
  : process.env.NODE_ENV !== "test" || !process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) throw new Error("Use the sanitized local launcher");
const arg = name => { const n = process.argv.indexOf(name); return n < 0 ? null : process.argv[n + 1]; };
if (process.argv.includes("--frontend")) {
  Object.assign(process.env, { VITE_PROFILE_CHAT: "mock-local", VITE_PROFILE_CHAT_API_BASE_URL: "http://127.0.0.1:18086", VITE_PROFILE_CHAT_CONVERSATION_MODE: "educational", VITE_PROFILE_CHAT_RECORDS: "none",
    VITE_TRAINING_COMPLETION_PHASE2B: "emulator-only", VITE_TRAINING_COMPLETION_PROJECT_ID: "demo-edulience-phase2a", VITE_API_BASE_URL: "http://127.0.0.1:18084" });
  const { createServer } = await import("vite");
  // Existing application and routes. No fixture, preview route or forced login.
  const server = await createServer({ envDir: false, server: { host: "127.0.0.1", port: 5174, strictPort: true } });
  await server.listen(); console.log("Normal Edulience: http://localhost:5174/#/training/profile — mock-only chat 18086, Training 18084; demo Auth/Firestore.");
} else if (process.argv.includes("--mock") || process.argv.includes("--serve")) {
  const serveOnly = process.argv.includes("--serve");
  const id = arg("--session-id");
  if ((!serveOnly && (!id || !/^[a-zA-Z0-9_-]{8,100}$/.test(id))) || process.argv.includes("--owner-uid") ||
    serveOnly && (id || process.argv.includes("--mock") || process.argv.includes("--initialize-message-allowance"))) throw new Error("Serve-only startup cannot activate sessions or reset allowances; use explicit --mock --session-id for a separately authorized mock activation");
  if (!authChild) {
    // Public-key retrieval and Auth account-status checks need Google network
    // access, but this child receives no AI key or privileged Firebase credential.
    const env = {};
    for (const key of ["SystemRoot", "windir", "ComSpec", "PATHEXT", "OS", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PATH"]) if (process.env[key]) env[key] = process.env[key];
    Object.assign(env, { NODE_ENV: "development", DOTENV_CONFIG_QUIET: "true", METADATA_SERVER_DETECTION: "none" });
    const preload = fileURLToPath(new URL("../test-support/no-dotenv.cjs", import.meta.url));
    const child = spawn(process.execPath, ["--require", preload, fileURLToPath(import.meta.url), ...(serveOnly ? ["--serve"] : ["--mock", "--session-id", id]), "--local-auth-child", ...(process.argv.includes("--initialize-message-allowance") ? ["--initialize-message-allowance"] : [])], { env, cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: ["inherit", "inherit", "inherit", "ipc"], windowsHide: true });
    process.once("SIGINT", () => child.connected && child.send({ type: "shutdown" }));
    process.once("SIGTERM", () => child.connected && child.send({ type: "shutdown" }));
    const [code] = await once(child, "exit"); process.exitCode = code ?? 1;
  } else {
  const ownerTrialIssued = path.join(rootForOwnerTrial(), ".local-profile-chat-state/owner-trials/owner-record-chat-2026-12-02-01.issued.json");
  if (serveOnly && existsSync(ownerTrialIssued)) {
    const { serveIssuedOwnerRecordTrial } = await import("./run-owner-profile-chat.mjs");
    await serveIssuedOwnerRecordTrial();
  } else {
  const quotaDirectory = fileURLToPath(new URL("../.local-profile-chat-state/messages-v1/", import.meta.url));
  if (process.argv.includes("--initialize-message-allowance")) await initializeLocalChatMessageQuota(quotaDirectory);
  const messageQuota = createLocalMockChatMessageQuota({ directory: quotaDirectory });
  const { firebaseClientConfig } = await import("../firebaseClientConfig.js");
  const { initializeNormalProfileChatAuth } = await import("./profile-chat-auth.mjs");
  const normalAccountAuth = initializeNormalProfileChatAuth(firebaseClientConfig);
  Object.assign(process.env, { GCLOUD_PROJECT: "demo-edulience-phase2a", FIREBASE_PROJECT_ID: "demo-edulience-phase2a", FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", FIRESTORE_EMULATOR_HOST: "127.0.0.1:18787", PROFILE_CHAT_MODE: "disabled" });
  await import("./build-profile-chat-history.mjs");
  const { attachLocalProfileChat, assertDemoProfileChatEnvironment } = await import("./local-profile-chat.mjs"); assertDemoProfileChatEnvironment();
  const { createMockProfileChatSession, createLocalMockProfileChat } = await import("./profile-chat-development.mjs");
  const { createWithheldProfileChatReader } = await import("../profileChat.js"); const reader = createWithheldProfileChatReader();
  const session = serveOnly
    ? createLocalMockProfileChat()
    : await createMockProfileChatSession({ directory: path.join(os.tmpdir(), "edulience-profile-chat-development", id), id });
  const { createOwnProfileRecordReader } = await import("./profile-chat-records.mjs");
  const readOwnRecords = serveOnly ? createOwnProfileRecordReader({ normalProjectId: firebaseClientConfig.projectId }) : undefined;
  const { default: express } = await import("express"); const { default: cors } = await import("cors"); const app = express();
  const origins = new Set(["http://localhost:5174", "http://127.0.0.1:5174", "http://localhost:5173", "http://127.0.0.1:5173"]);
  app.use((req, res, next) => {
    if (!["localhost:18086", "127.0.0.1:18086"].includes(req.headers.host) || req.headers.origin && !origins.has(req.headers.origin)) return res.status(403).json({ error: "Configured loopback frontend required" }); next();
  });
  app.use(cors({ origin: (origin, done) => done(null, !origin || origins.has(origin)), methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Authorization", "Content-Type", "X-Edulience-Chat-Mode", "X-Edulience-Chat-Request-Id", "X-Edulience-Profile-Context", "X-Edulience-Loaded-History", "X-Edulience-Owner-Trial"] }));
  app.get("/api/profile-chat/health", (_req, res) => res.json({ service: "edulience-profile-chat", protocolVersion: 1, connected: true, transportMode: "mock", paidInference: "disabled", recordsPolicy: "none", ...(serveOnly ? { mockLifecycle: "authenticated-preview" } : {}) }));
  const observedProjects = new Set();
  const { createReadOnlyRecommendationCredits } = await import("./profile-chat-shared-authority.mjs");
  const service = attachLocalProfileChat(app, { client: session.client, enabled: true, transportMode: "mock", conversationMode: "educational", profileReader: reader, normalAccountAuth, normalAccountCredits:createReadOnlyRecommendationCredits({projectId:firebaseClientConfig.projectId}), recordsPolicy: "none", messageQuota, readOwnRecords, sharedCreditsEnabled: true,
    accessStatus: async identity => {
      if (!observedProjects.has(identity.aud)) { observedProjects.add(identity.aud); console.log(JSON.stringify({ event: "firebase-chat-authentication-verified", projectId: identity.aud, at: new Date().toISOString(), learningRecordsRead: 0 })); }
      return { ...await session.status(), profileState: (await reader()).state, authentication: { projectId: identity.aud, accountStatusChecked: true } };
    } });
  const server = app.listen(18086, "127.0.0.1"); await once(server, "listening");
  console.log(JSON.stringify({ ...session.manifest, port: 18086, authenticationProjects: ["demo-edulience-phase2a", firebaseClientConfig.projectId], providerClientCreated: false, modelRequests: 0 }));
  let stopped = false;
  async function stop() { if (stopped) return; stopped = true; if (!serveOnly) await session.close(); server.closeAllConnections(); await new Promise(done => server.close(done)); await service.close(); await normalAccountAuth.close(); if (process.connected) process.disconnect(); }
  process.once("SIGINT", () => { void stop(); }); process.once("SIGTERM", () => { void stop(); });
  process.once("disconnect", () => { void stop(); });
  process.on("message", message => { if (message?.type === "shutdown") void stop(); });
  }
  }
} else throw new Error("Choose --frontend or explicitly activate --mock --session-id <unique-id>. This launcher has no live mode.");
function rootForOwnerTrial() { return fileURLToPath(new URL("../", import.meta.url)); }
