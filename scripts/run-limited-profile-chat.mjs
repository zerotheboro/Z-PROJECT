// Explicitly authorized Stage 2 local process. Never imported by Training.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { oneShotHash, oneShotManifestHash } from "./profile-chat-one-shot-guard.mjs";
import { INTERACTIVE_DIRECTORY, loadOrCreateInteractiveApproval, createInteractiveGuard } from "./profile-chat-interactive-guard.mjs";
import { EMPTY_CHAT_DIRECTORY, assertEmptyChatOwner, createEmptyChatReader, emptyChatPolicy, loadApprovedEmptySession } from "./profile-chat-empty-session.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const emptyIndex = process.argv.indexOf("--empty-owner-approval-file");
const emptyApprovalFile = emptyIndex < 0 ? null : process.argv[emptyIndex + 1];
if (emptyIndex >= 0 && (!emptyApprovalFile || !path.isAbsolute(emptyApprovalFile))) throw new Error("Explicit approval file path required");
if (!process.argv.includes("--limited-child")) {
  if (!emptyApprovalFile && !process.argv.includes("--activate-owner-approved-stage2-2026-11-17")) throw new Error("Explicit owner approval required");
  const env = {};
  for (const key of ["SystemRoot", "windir", "ComSpec", "PATHEXT", "OS", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA"])
    if (process.env[key]) env[key] = process.env[key];
  Object.assign(env, { NODE_ENV: "development", PROFILE_CHAT_MODE: "owner-approved-local", GCLOUD_PROJECT: "demo-edulience-phase2a",
    FIREBASE_PROJECT_ID: "demo-edulience-phase2a", FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", FIRESTORE_EMULATOR_HOST: "127.0.0.1:18787",
    METADATA_SERVER_DETECTION: "none", DOTENV_CONFIG_QUIET: "true" });
  const result = spawnSync(process.execPath, ["--require", path.join(root, "test-support/no-dotenv.cjs"), fileURLToPath(import.meta.url), "--limited-child",
    ...(emptyApprovalFile ? ["--empty-owner-approval-file", emptyApprovalFile] : [])],
    { env, cwd: root, stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error; process.exitCode = result.status ?? 1;
} else {
  if (process.env.NODE_ENV !== "development" || process.env.PROFILE_CHAT_MODE !== "owner-approved-local" || process.env.OPENAI_API_KEY ||
    !process.execArgv.join(" ").includes("no-dotenv.cjs")) throw new Error("Separate sanitized chat-only process required");
  const proposal = emptyApprovalFile ? JSON.parse(await readFile(path.join(root, "PROFILE_CHAT_EMPTY_SESSION_PREVIEW.json"), "utf8")) : null;
  const policy = proposal ? emptyChatPolicy(proposal) : undefined;
  // Approval is checked before any credential access or SDK construction.
  // Preparation never writes this separate owner approval file.
  const emptyApproval = proposal ? await loadApprovedEmptySession({ proposal, ownerApproval: JSON.parse(await readFile(emptyApprovalFile, "utf8")) }) : null;
  const preview = proposal?.template ?? JSON.parse(await readFile(path.join(root, "PROFILE_CHAT_ONE_SHOT_REVISED_PREVIEW.json"), "utf8"));
  if (!proposal && (oneShotHash(preview.providerRequest) !== "e2d18787122c36548d7b700a68bd786d411cbe09c5d99387ef5d711e1dced394" ||
    oneShotManifestHash(preview) !== "806560d78bbb5eac8fed9e9ba5c17122860402799eb4ee37d39aa379e5b6e3ab")) throw new Error("Approved synthetic reference changed");
  const { attachLocalProfileChat, assertDemoProfileChatEnvironment } = await import("./local-profile-chat.mjs");
  assertDemoProfileChatEnvironment();
  const { createCompletionEmulatorFirestore } = await import("../dist-backend/backend/trainingCompletion.js");
  const transport = createCompletionEmulatorFirestore();
  try {
    if (proposal) await assertEmptyChatOwner(transport.getFirestore());
    else {
    const ref = transport.getFirestore().doc(`users/${preview.syntheticUid}`);
    const [rootDoc, manual, assessments] = await Promise.all([ref.get(), ref.collection("manualTrainingSessions").get(), ref.collection("assessments").limit(1).get()]);
    if (!rootDoc.exists || oneShotHash(rootDoc.data()) !== oneShotHash(preview.syntheticDocuments.root) || manual.docs.length !== 1 ||
      manual.docs[0].id !== preview.syntheticDocuments.manual.sessionId || oneShotHash(manual.docs[0].data()) !== oneShotHash(preview.syntheticDocuments.manual) || !assessments.empty)
      throw new Error("Exact synthetic fixture unavailable; no live activation");
    }
  } finally { await transport.close(); }
  const { default: dotenv } = await import("dotenv");
  const secret = dotenv.parse(await readFile(path.join(root, ".env"))).OPENAI_API_KEY;
  if (!secret || /placeholder|^your|^replace|^sk-test/i.test(secret)) throw new Error("Approved provider credential unavailable");
  const { default: OpenAI } = await import("openai");
  const sdk = new OpenAI({ apiKey: secret, baseURL: "https://api.openai.com/v1", maxRetries: 0, timeout: 15000 });
  // Create the immutable 30-minute window only after all non-billing setup checks.
  const approval = emptyApproval ?? await loadOrCreateInteractiveApproval();
  const guard = createInteractiveGuard({ client: sdk, preview, approval, diagnosticSecrets: [secret],
    ...(policy ? { policy, directory: EMPTY_CHAT_DIRECTORY } : {}) });
  if (!(await guard.status()).available) throw new Error("Durable spending/attempt guard unavailable; inference closed");
  const { default: express } = await import("express");
  const { default: cors } = await import("cors");
  const app = express();
  app.use((req, res, next) => {
    if (!["127.0.0.1:18086", "localhost:18086"].includes(req.headers.host) || req.headers.origin && req.headers.origin !== "http://127.0.0.1:5174")
      return res.status(403).json({ error: "Dedicated loopback frontend only" });
    next();
  });
  app.use(cors({ origin: "http://127.0.0.1:5174", methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Authorization", "Content-Type"] }));
  const emptyTransport = proposal ? createCompletionEmulatorFirestore() : null;
  const emptyReader = emptyTransport ? createEmptyChatReader(emptyTransport.getFirestore()) : null;
  const service = attachLocalProfileChat(app, { client: guard.client, enabled: true, onlyOwnerUid: approval.ownerUid,
    ...(emptyReader ? { conversationMode: "educational", profileReader: emptyReader,
      accessStatus: async () => ({ ...await guard.status(), profileState: (await emptyReader(approval.ownerUid)).state }) } : { accessStatus: guard.status }) });
  const server = app.listen(18086, "127.0.0.1"); await once(server, "listening");
  console.log(JSON.stringify({ id: approval.id, ownerUid: approval.ownerUid, model: approval.model, chatPort: 18086,
    expiresAt: new Date(approval.expiresAt).toISOString(), maximumPaidTurns: approval.limits.turns, newReservationUSD: approval.limits.newReservationMicrousd / 1e6,
    cumulativeCeilingUSD: approval.limits.cumulativeReservationMicrousd / 1e6, ledgerDirectory: proposal ? EMPTY_CHAT_DIRECTORY : INTERACTIVE_DIRECTORY }));
  let stopped = false;
  async function stop() { if (stopped) return; stopped = true; clearTimeout(deadline); server.closeAllConnections(); await new Promise(done => server.close(done)); await service.close(); if (emptyTransport) await emptyTransport.close(); }
  const deadline = setTimeout(() => { void stop(); }, Math.max(0, approval.expiresAt - Date.now()));
  process.once("SIGINT", () => { void stop(); }); process.once("SIGTERM", () => { void stop(); });
}
