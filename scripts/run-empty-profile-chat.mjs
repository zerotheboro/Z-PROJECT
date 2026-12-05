// Preparation only: no OpenAI SDK, key loading, token counting or inference.
import { readFile, writeFile, access } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import express from "express";
import cors from "cors";
import { createCompletionEmulatorFirestore } from "../dist-backend/backend/trainingCompletion.js";
import { attachLocalProfileChat, assertDemoProfileChatEnvironment } from "./local-profile-chat.mjs";
import { EMPTY_CHAT_UID, EMPTY_CHAT_EMAIL, EMPTY_CHAT_ROOT, EMPTY_CHAT_LOGIN_FILE, EMPTY_CHAT_ID,
  assertEmptyChatOwner, createEmptyChatReader, prepareEmptyChatProposal, emptyChatPolicy } from "./profile-chat-empty-session.mjs";
import { exclusiveJSON } from "./profile-chat-interactive-guard.mjs";

if (process.env.NODE_ENV !== "test" || !process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) throw new Error("Use the sanitized launcher");
Object.assign(process.env, { GCLOUD_PROJECT: "demo-edulience-phase2a", FIREBASE_PROJECT_ID: "demo-edulience-phase2a",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", FIRESTORE_EMULATOR_HOST: "127.0.0.1:18787", PROFILE_CHAT_MODE: "disabled" });
assertDemoProfileChatEnvironment();
const transport = createCompletionEmulatorFirestore(), db = transport.getFirestore();
if (process.argv.includes("--prepare")) {
  const app = initializeApp({ projectId: "demo-edulience-phase2a", credential: { getAccessToken: async () => ({ access_token: "owner", expires_in: 3600 }) } }, `empty-chat-${randomUUID()}`);
  try {
    const auth = getAuth(app);
    let stored;
    try { stored = JSON.parse(await readFile(EMPTY_CHAT_LOGIN_FILE, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; }
    if (stored) {
      const account = await auth.getUser(EMPTY_CHAT_UID);
      if (stored.uid !== account.uid || stored.email !== EMPTY_CHAT_EMAIL || account.email !== EMPTY_CHAT_EMAIL || account.disabled) throw new Error("Unexpected synthetic identity");
    } else {
      try { await auth.getUser(EMPTY_CHAT_UID); throw new Error("Existing account is not this prepared identity"); }
      catch (e) { if (e.code !== "auth/user-not-found") throw e; }
      const password = randomBytes(24).toString("base64url");
      await auth.createUser({ uid: EMPTY_CHAT_UID, email: EMPTY_CHAT_EMAIL, password, displayName: "Empty synthetic account" });
      await db.doc(`users/${EMPTY_CHAT_UID}`).create(EMPTY_CHAT_ROOT);
      await exclusiveJSON(EMPTY_CHAT_LOGIN_FILE, { uid: EMPTY_CHAT_UID, email: EMPTY_CHAT_EMAIL, password, projectId: "demo-edulience-phase2a", syntheticOnly: true });
    }
    const empty = await assertEmptyChatOwner(db), projection = await createEmptyChatReader(db)(EMPTY_CHAT_UID);
    const proposal = await prepareEmptyChatProposal(); emptyChatPolicy(proposal);
    const file = new URL("../PROFILE_CHAT_EMPTY_SESSION_PREVIEW.json", import.meta.url);
    try {
      await access(file);
      const prior = JSON.parse(await readFile(file, "utf8"));
      if (prior.proposalSha256 !== proposal.proposalSha256) throw new Error("Existing proposal changed; do not silently replace");
    } catch (e) { if (e.code !== "ENOENT") throw e; await writeFile(file, JSON.stringify(proposal, null, 2) + "\n", { flag: "wx" }); }
    console.log(JSON.stringify({ status: "prepared-inference-disabled", uid: EMPTY_CHAT_UID, empty, profileFacts: projection.facts.length,
      limits: proposal.limits, proposalSha256: proposal.proposalSha256, credentialFile: EMPTY_CHAT_LOGIN_FILE, noProviderCalls: true }));
  } finally { await deleteApp(app); await transport.close(); }
} else if (process.argv.includes("--serve-prepared")) {
  const proposal = JSON.parse(await readFile(new URL("../PROFILE_CHAT_EMPTY_SESSION_PREVIEW.json", import.meta.url), "utf8")); emptyChatPolicy(proposal);
  const state = async () => { await assertEmptyChatOwner(db); const projection = await createEmptyChatReader(db)(EMPTY_CHAT_UID);
    return { available: false, reason: "pending-owner-approval", turnsUsed: 0, turnsRemaining: 10, expiresAt: null, durationMs: 3600000, profileState: projection.state }; };
  await state();
  const app = express();
  app.use((req, res, next) => {
    if (!["127.0.0.1:18086", "localhost:18086"].includes(req.headers.host) || req.headers.origin && req.headers.origin !== "http://127.0.0.1:5174") return res.status(403).json({ error: "Dedicated local frontend only" }); next();
  });
  app.use(cors({ origin: "http://127.0.0.1:5174", methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Authorization", "Content-Type"] }));
  const service = attachLocalProfileChat(app, { enabled: false, onlyOwnerUid: EMPTY_CHAT_UID, conversationMode: "educational", profileReader: createEmptyChatReader(db), accessStatus: state });
  const server = app.listen(18086, "127.0.0.1"); await once(server, "listening");
  console.log(JSON.stringify({ id: EMPTY_CHAT_ID, port: 18086, inference: "disabled", approval: "pending", model: "gpt-6-luna" }));
  let stopped = false;
  async function stop() { if (stopped) return; stopped = true; server.closeAllConnections(); await new Promise(done => server.close(done)); await service.close(); await transport.close(); }
  process.once("SIGINT", () => { void stop(); }); process.once("SIGTERM", () => { void stop(); });
} else { await transport.close(); throw new Error("Choose --prepare or --serve-prepared. This launcher cannot activate inference."); }
