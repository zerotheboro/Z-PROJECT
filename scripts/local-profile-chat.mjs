// Wiring only: reuse the existing authenticated chat endpoints on the isolated
// Training server. Never imported by the active production backend.
import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createCompletionEmulatorFirestore } from "../dist-backend/backend/trainingCompletion.js";
import { createRecommendationApp } from "../server.js";
import { createFirebaseProfileChatReader, createProfileChatService, localProfileChatEnabled } from "../profileChat.js";
import { createRecordGroundedPreviewClient } from "./profile-chat-record-preview.mjs";
import { prepareLocalRecordContext } from "./profile-chat-records.mjs";
import { chatTokenProject } from "./profile-chat-auth.mjs";
import { createFirebaseAIRecommendationQuotaManager, createSharedProfileChatQuota } from "../aiRecommendationQuota.js";

const project = "demo-edulience-phase2a";
export function assertDemoProfileChatEnvironment() {
  if (process.env.NODE_ENV === "production" || process.env.GCLOUD_PROJECT !== project || process.env.FIREBASE_PROJECT_ID !== project ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" || process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18787" ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS) throw new Error("Profile chat requires the credential-free local demo Emulators.");
}
const assertDemo = assertDemoProfileChatEnvironment;
export function attachLocalProfileChat(app, { client, enabled = localProfileChatEnabled(), logger = console, onlyOwnerUid, accessStatus, conversationMode = "profile-only", profileReader, transportMode, normalAccountAuth, recordsPolicy, messageQuota, readOwnRecords, ownerRecordTrial, sharedCreditsEnabled = false, sharedAIQuotaManager, normalAccountCredits } = {}) {
  assertDemo();
  const ownerLive = ownerRecordTrial?.protocol === "authenticated-owner-records-1" && transportMode === "live" && onlyOwnerUid === ownerRecordTrial.ownerUid && normalAccountAuth?.projectId === ownerRecordTrial.projectId;
  if (ownerRecordTrial && !ownerLive) throw new Error("Owner trial binding mismatch");
  if (normalAccountAuth && ((!ownerLive && transportMode !== "mock") || recordsPolicy !== "none" || !profileReader || conversationMode !== "educational" || !ownerLive && onlyOwnerUid !== undefined))
    throw new Error("Normal accounts require authenticated mock-only chat with records withheld");
  if (readOwnRecords && (!ownerLive && transportMode !== "mock" || recordsPolicy !== "none" || !normalAccountAuth || !messageQuota || !enabled || conversationMode !== "educational"))
    throw new Error("Owner context requires the explicit authenticated mock-only preview adapter");
  if (enabled && !client && (!process.env.OPENAI_API_KEY || /placeholder|^your|^replace|^sk-test/i.test(process.env.OPENAI_API_KEY)))
    throw new Error("Live profile chat requires an explicitly approved server-side provider credential.");
  const admin = initializeApp({ projectId: project, credential: { getAccessToken: async () => ({ access_token: "owner", expires_in: 3600 }) } }, `profile-chat-local-${randomUUID()}`);
  const auth = getAuth(admin), firestore = createCompletionEmulatorFirestore();
  const guardedDb = () => { assertDemo(); return firestore.getFirestore(); };
  const creditManager = sharedCreditsEnabled ? sharedAIQuotaManager ?? createFirebaseAIRecommendationQuotaManager({ getFirestore: guardedDb }) : null;
  // This process has only demo-Emulator quota authority. Never debit a demo
  // balance on behalf of a normal-project owner and call it the shared balance.
  const demoCredits = creditManager ? createSharedProfileChatQuota({ manager: creditManager, namespace: sharedAIQuotaManager ? normalAccountAuth?.projectId ?? project : project, preview: transportMode === "mock" }) : null;
  if (normalAccountCredits && (normalAccountCredits.projectId !== normalAccountAuth?.projectId || normalAccountCredits.writable !== false && (!ownerLive || normalAccountCredits.protocol !== "edulience-owner-chat-quota-1" || normalAccountCredits.ownerUid !== onlyOwnerUid || typeof normalAccountCredits.ready !== "function"))) throw Error("Explicit owner-bound normal quota authority required");
  const credits = normalAccountCredits && demoCredits ? { accounting: "shared-ai-credit",
    status: identity => identity.namespace === normalAccountCredits.projectId ? normalAccountCredits.status(identity) : demoCredits.status(identity),
    async run(entry, operation) {
      if (entry.namespace !== normalAccountCredits.projectId) return demoCredits.run(entry, operation);
      if (transportMode !== "mock") return normalAccountCredits.run(entry, operation);
      const result = await operation();
      let balance = null; try { balance = await normalAccountCredits.status(entry); } catch { /* Keep unavailable authority distinct from zero credits. */ }
      return { ...result, body:{...result.body,sharedCredits:balance,previewCreditCost:0} };
    }
  } : demoCredits;
  // The old local message ledger is retained for historical replay/configuration
  // compatibility only. It is never a fallback balance in shared-credit mode.
  const accountedQuota = credits ?? messageQuota;
  // Disabled wiring has no provider response at all. This is not a mock answer
  // or a pretend live connection; the endpoint reports available:false.
  const disabledClient = { responses: { create() { throw new Error("Profile inference is disabled"); } } };
  const verifyFirebaseToken = async token => {
      assertDemo();
      const selectedProject = chatTokenProject(token);
      const decoded = selectedProject === project ? await auth.verifyIdToken(token, true)
        : normalAccountAuth && selectedProject === normalAccountAuth.projectId ? await normalAccountAuth.verify(token) : null;
      assertDemo();
      if (!decoded || decoded.aud !== selectedProject || decoded.iss !== `https://securetoken.google.com/${selectedProject}` || decoded.firebase?.tenant !== undefined || decoded.firebase?.sign_in_provider === "anonymous" ||
        onlyOwnerUid !== undefined && decoded.uid !== onlyOwnerUid || ownerLive && decoded.aud !== ownerRecordTrial.projectId)
        throw new Error("Profile owner realm mismatch");
      return decoded;
    };
  const chat = createRecommendationApp({ profileChatEnabled: enabled, openAIClient: client ?? (enabled ? undefined : disabledClient),
    profileChatReader: profileReader ?? createFirebaseProfileChatReader({ getFirestore: guardedDb }), profileChatConversationMode: conversationMode, profileChatMessageQuota: accountedQuota, ...(creditManager ? { aiRecommendationQuotaManager: creditManager } : {}), logger, verifyFirebaseToken });
  const recordsQuota = readOwnRecords ? { status: identity => accountedQuota.status(identity),
    run: (entry, operation) => accountedQuota.run({ ...entry, request: { ...entry.request, recordContextPolicy: "own-records", loadedHistory: entry.loadedHistory ?? null } }, operation) } : null;
  const recordsChat = readOwnRecords ? createProfileChatService({ client: ownerLive ? ownerRecordTrial.client : createRecordGroundedPreviewClient(), enabled: true, model: "gpt-6-luna", conversationMode: "educational", messageQuota: recordsQuota,
    readProfile: (uid, identity, request) => readOwnRecords(uid, identity, request), selectProfileContext: ownerLive ? ownerRecordTrial.selectProfileContext : prepareLocalRecordContext }) : null;
  const contextReads = new Map();
  if (recordsChat) app.use("/api/profile-chat", (req, res, next) => {
    if (!["/", "/context"].includes(req.path) || !(req.method === "POST" && req.path === "/" || req.method === "GET" && req.path === "/context")) return next();
    const optIn = req.headers["x-edulience-profile-context"];
    if (optIn === undefined && req.path !== "/context" && !ownerLive) return next();
    const permittedContext = req.method === "GET" && ownerLive ? ["own-records", "owner-provider-records-1"].includes(optIn) : optIn === (ownerLive ? "owner-provider-records-1" : "own-records");
    if (!permittedContext) return res.status(400).json({ code: "profile_context_opt_in_required", error: "Permission to share selected Profile context with AI is required before sending a message." });
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")) return res.status(403).json({ error: "Local preview only" });
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (!token) return res.status(401).json({ error: "Firebase authentication required" });
    res.setHeader("Cache-Control", "no-store");
    void (async () => {
      let user; try { user = await verifyFirebaseToken(token); } catch { return res.status(401).json({ error: "Firebase account authentication unavailable" }); }
      const identity = { uid: user.uid, namespace: user.aud, token, requestId: req.headers["x-edulience-chat-request-id"], ...(ownerLive && req.method === "POST" ? { providerConsent: true } : {}) };
      const transport = ownerLive ? { transportMode: "live", paidInference: "owner-approved-bounded", recordsPolicy: "owner-consented-provider-context", trialPolicy: ownerRecordTrial.protocol } : { transportMode: "mock", paidInference: "disabled", recordsPolicy: "student-opt-in-local-preview" };
      try {
        logger.info?.({ event: "profile-context-request", method: req.method, context: "authenticated-owner-records" });
        const scopeHeader = req.headers["x-edulience-loaded-history"];
        if (scopeHeader !== undefined) {
          let scope;
          try {
            if (typeof scopeHeader !== "string" || scopeHeader.length > 12000) throw new Error();
            scope = JSON.parse(decodeURIComponent(scopeHeader));
            if (!scope || Object.keys(scope).sort().join(",") !== "assessmentIds,manualIds" || ![scope.manualIds, scope.assessmentIds].every(ids => Array.isArray(ids) && new Set(ids).size === ids.length && ids.every(id => typeof id === "string" && id.length > 0 && id.length <= 128 && !/[\/\u0000-\u001f]/.test(id) && ![".", ".."].includes(id))) || scope.manualIds.length + scope.assessmentIds.length > 100) throw new Error();
          } catch { return res.status(400).json({ error: "The loaded history scope is invalid or too large. No count was inferred." }); }
          identity.loadedHistory = scope;
        }
        if (req.method === "GET") {
          if (Object.keys(req.query).length) return res.status(400).json({ error: "Owner and paths are selected by the server" });
          const key = JSON.stringify([user.aud, user.uid]), now = Date.now();
          const times = (contextReads.get(key) ?? []).filter(time => now - time < 60000);
          if (times.length >= 5 || !contextReads.has(key) && contextReads.size >= 1000) return res.status(429).json({ error: "Please wait before refreshing Profile context again." });
          times.push(now); contextReads.set(key, times);
          return res.json({ ...await readOwnRecords(user.uid, identity), ...transport });
        }
        const { default: express } = await import("express");
        express.json({ limit: "32kb" })(req, res, async error => {
          if (error) return res.status(400).json({ error: "Invalid profile question" });
          const result = ownerLive ? await ownerRecordTrial.runWithConsent(identity, () => recordsChat.answer(user.uid, req.body, identity)) : await recordsChat.answer(user.uid, req.body, identity);
          res.status(result.status).json({ ...result.body, ...transport });
        });
      } catch (error) { res.status(503).json({ code: error?.code === "profile_record_permission_denied" ? error.code : "profile_context_unavailable", error: "Your saved Learning Profile could not be read safely. No zero count was inferred." }); }
    })();
  });
  app.use((req, res, next) => {
    if (!["/api/profile-chat", "/api/profile-chat/access"].includes(req.path)) return next();
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")) return res.status(403).json({ error: "Local profile chat only" });
    try { assertDemo(); } catch { return res.status(503).json({ error: "Local profile chat configuration unavailable" }); }
    if (req.headers["x-edulience-chat-mode"] === "mock" && transportMode !== "mock" && !(ownerLive && req.headers["x-edulience-owner-trial"] === "authenticated-owner-records-1")) return res.status(409).json({ error: "Mock-only client cannot use live inference", code: "chat_mode_mismatch" });
    res.setHeader("Cache-Control", "no-store");
    if (transportMode === "mock") {
      const send = res.json.bind(res);
      res.json = body => send({ ...body, transportMode: "mock", paidInference: "disabled" });
    }
    if (accessStatus && req.method === "GET" && req.path === "/api/profile-chat/access") {
      const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
      if (!token) return res.status(401).json({ error: "Firebase authentication required" });
      void verifyFirebaseToken(token).then(async identity => {
        try {
          const state = await accessStatus(identity);
          const quotaIdentity = { namespace: identity.aud, uid: identity.uid, token };
          const messageAllowance = !credits && messageQuota ? await messageQuota.status(quotaIdentity) : null;
          let sharedCredits, creditUnavailable = false;
          if (credits) {
            try { sharedCredits = await credits.status(quotaIdentity); }
            catch (error) { if ([401,403].includes(error?.status)) { res.status(401).json({code:"shared_ai_credit_authentication_required",error:"Please sign in again to load your AI credits."}); return; } sharedCredits = null; creditUnavailable = true; logger.warn?.({ event:"shared-ai-credit-authority-unavailable", authenticationProject:identity.aud, configuredQuotaAuthority:normalAccountCredits?"recommendation-read-only":sharedAIQuotaManager?"explicitly-injected":"demo-emulator-only" }); }
          }
          const quotaExhausted = messageAllowance?.remaining === 0 || sharedCredits?.remaining === 0 && transportMode !== "mock";
          const commitUnavailable = transportMode !== "mock" && normalAccountCredits?.projectId === identity.aud && (normalAccountCredits.writable !== true || !await normalAccountCredits.ready(quotaIdentity));
          res.json({ available: enabled && state.available === true && !quotaExhausted && !creditUnavailable && !commitUnavailable, scope: "legacy-profile-only", acceptedEvidence: "not-enabled", localSession: !state.available ? state : creditUnavailable ? {...state,reason:"credits-unavailable"} : quotaExhausted ? { ...state, reason: credits ? "credits-exhausted" : "message-quota" } : commitUnavailable ? { ...state, reason:"credits-read-only" } : state,
            ...(messageAllowance ? { messageAllowance } : {}),
            ...(sharedCredits !== undefined ? { sharedCredits } : {}),
            ...(transportMode === "mock" ? { transportMode, paidInference: "disabled" } : {}),
            ...(ownerLive ? { transportMode: "live", paidInference: "owner-approved-bounded", trialPolicy: ownerRecordTrial.protocol } : {}),
            ...(conversationMode === "educational" ? { conversationMode, profileState: state.profileState } : {}) });
        } catch { res.status(503).json({ error: "AI access could not be confirmed in this configuration.", code: credits ? "shared_ai_credits_unavailable" : "session_unavailable" }); }
      }).catch(() => { res.status(401).json({ error: "Firebase account authentication unavailable" }); });
      return;
    }
    return chat(req, res, next);
  });
  return { enabled, async close() { await firestore.close(); await deleteApp(admin); } };
}
