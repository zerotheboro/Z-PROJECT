// Closed-by-default factory, not a runnable live command. Never imported by
// Training. No SDK/key loading, server listener or activation occurs on import.
import { assertOneShotApproval, createOneShotClient, oneShotHash } from "./profile-chat-one-shot-guard.mjs";
import { PROFILE_CHAT_SYNTHETIC_UID } from "../test-support/profileChatOneShotFixture.mjs";

export async function createApprovedOneShotBackend({ preview, approval, client }) {
  assertOneShotApproval(preview, approval);
  const noDotenv = `${process.env.NODE_OPTIONS ?? ""} ${process.execArgv.join(" ")}`.includes("no-dotenv.cjs");
  if (process.env.NODE_ENV !== "development" || process.env.PROFILE_CHAT_MODE !== "owner-approved-local" ||
    !noDotenv || process.env.OPENAI_API_KEY ||
    preview.syntheticUid !== PROFILE_CHAT_SYNTHETIC_UID || preview.localEndpoint !== "http://127.0.0.1:18085/api/profile-chat")
    throw new Error("An explicitly approved, separate chat-only development process is required");
  const { default: express } = await import("express");
  const { attachLocalProfileChat, assertDemoProfileChatEnvironment } = await import("./local-profile-chat.mjs");
  assertDemoProfileChatEnvironment();
  const { createCompletionEmulatorFirestore } = await import("../dist-backend/backend/trainingCompletion.js");
  // No data is created/overwritten here. The approved operator must first create
  // this fresh synthetic owner and exact fixture in the demo Emulators.
  const transport = createCompletionEmulatorFirestore();
  try {
    const root = transport.getFirestore().doc(`users/${PROFILE_CHAT_SYNTHETIC_UID}`);
    const [saved, manual, assessments] = await Promise.all([root.get(), root.collection("manualTrainingSessions").get(), root.collection("assessments").limit(1).get()]);
    if (!saved.exists || oneShotHash(saved.data()) !== oneShotHash(preview.syntheticDocuments.root) || manual.docs.length !== 1 ||
      oneShotHash(manual.docs[0].data()) !== oneShotHash(preview.syntheticDocuments.manual) || manual.docs[0].id !== preview.syntheticDocuments.manual.sessionId || !assessments.empty)
      throw new Error("Exact synthetic-only fixture cannot be confirmed");
  } finally { await transport.close(); }
  const app = express();
  // This single request is driven by the approved local script, never a web
  // page or the normal Training UI. Reject browser-origin traffic entirely.
  app.use((req, res, next) => req.headers.origin ? res.status(403).json({ error: "Approved local test client only" }) : next());
  const guarded = createOneShotClient({ client, preview, approval, ledgerDirectory: preview.ledgerDirectory });
  const service = attachLocalProfileChat(app, { client: guarded, enabled: true, onlyOwnerUid: PROFILE_CHAT_SYNTHETIC_UID });
  return { app, close: service.close };
}
