import path from "node:path";
import process from "node:process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";
import {
  Environment,
  Paddle
} from "@paddle/paddle-node-sdk";
import {
  BillingConfigurationError,
  BillingMappingError,
  BillingRequestError,
  createFirebaseBillingRepository,
  createPaddleBillingService,
  resolvePaddleConfiguration
} from "./billing.js";
import {
  getFirebaseAdminFirestore,
  initializeFirebaseAdmin,
  isFirebaseAdminConfigurationError,
  verifyFirebaseIdToken
} from "./firebaseAdmin.js";
import {
  AIRecommendationDeepAccessError,
  AIRecommendationDeepQuotaExceededError,
  AIRecommendationQuotaExceededError,
  createFirebaseAIRecommendationQuotaManager,
  createSharedProfileChatQuota,
  FREE_AI_DAILY_LIMIT,
  GUEST_AI_DAILY_LIMIT,
  PREMIUM_DEEP_AI_DAILY_LIMIT,
  PREMIUM_AI_DAILY_LIMIT
} from "./aiRecommendationQuota.js";
import { METHOD_POOL } from "./methodPool.js";
import { attachRecommendationHowTo, hasReviewedHowTo } from "./recommendationHowTo.js";
import { createFirebaseProfileChatReader, createProfileChatService } from "./profileChat.js";
import { mountProductionProfileChat,profileChatProductionConfig as readProductionChatConfig } from "./profileChatProduction.js";
import { mountOwnerExperimentPreview } from "./ownerExperimentPreview.js";
import {
  createFirebaseTrainingQuotaManager,
  TrainingQuotaExceededError,
  TrainingQuotaValidationError,
  TrainingReservationConflictError
} from "./trainingQuota.js";
import {
  WRITING_JUDGE_ENDPOINT,
  buildWritingJudgeInput,
  getWritingJudgeInstructions,
  isWritingJudgeResult,
  validateWritingJudgeInput,
  writingJudgeSchema
} from "./writingJudge.js";

dotenv.config();

export const AI_RECOMMENDATION_STANDARD_MODEL = "gpt-6-luna";
export const AI_RECOMMENDATION_DEEP_MODEL = "gpt-6.1-sol";
export const AI_RECOMMENDATION_MODEL =
  AI_RECOMMENDATION_STANDARD_MODEL;
export const WRITING_JUDGE_MODEL = "gpt-5.6-luna";
export const ALLOWED_MODELS = Object.freeze([
  ...new Set([
    AI_RECOMMENDATION_STANDARD_MODEL,
    AI_RECOMMENDATION_DEEP_MODEL,
    WRITING_JUDGE_MODEL
  ])
]);
export const MAX_OUTPUT_TOKENS = 2000;
export const SIGNED_IN_RATE_LIMIT = 3;
export const ANONYMOUS_RATE_LIMIT = 2;
export const RECOMMEND_RATE_WINDOW_MS = 60_000;
export {
  FREE_AI_DAILY_LIMIT,
  GUEST_AI_DAILY_LIMIT,
  PREMIUM_DEEP_AI_DAILY_LIMIT,
  PREMIUM_AI_DAILY_LIMIT
};
export const TRAINING_ACCESS_RATE_LIMIT = 30;
export const RECOMMEND_ACCESS_RATE_LIMIT = 30;
export const WRITING_JUDGE_RATE_LIMIT = 5;
export const WRITING_JUDGE_MAX_OUTPUT_TOKENS = 900;
export const INPUT_LIMITS = Object.freeze({
  biggestProblem: 300,
  methodQuestion: 300,
  extraContext: 1000
});

const ENDPOINT = "/api/recommend";
const ALLOWED_MODEL_SET = new Set(ALLOWED_MODELS);

const SYSTEM_PROMPT = `
You are the Edulience study-method adviser.

Your job is to recommend study methods only from the provided METHOD_POOL for the user's study situation.

Rules:
- Only recommend methods from METHOD_POOL
- Recommend at most 3 methods
- Keep the tone practical, encouraging, student-friendly, not overlong, and never falsely certain
- Include why each method fits
- Include warning conditions where each method may not work as well
- Return valid JSON only
`;

const DEEP_RECOMMENDATION_PROMPT = `
Deep Recommendation requirements:
- Analyze the student's constraints and learning problem more carefully before choosing methods
- Make each method reason specific to the student's stated situation rather than generic
- Explain meaningful tradeoffs and warning conditions for each selected method
- Provide a concrete, sequenced study plan that the student can act on immediately
- Stay within the existing response schema and remain concise enough to finish reliably
`;

const COMPACT_METHOD_POOL = METHOD_POOL.map((method) => ({
  n: method.name,
  b: method.branch,
  c: method.category,
  f: method.best_for,
  d: method.description,
  w: method.warning
}));

const METHOD_CONTEXT = `
EDULIENCE METHOD_POOL

Fields:
n = name
b = branch
c = category
f = best_for
d = description
w = warning

${JSON.stringify(COMPACT_METHOD_POOL)}
`;

function buildUserPrompt({
  biggestProblem,
  methodQuestion,
  extraContext
}) {
  return `
${METHOD_CONTEXT}

STUDENT INFORMATION

Biggest problem:
${biggestProblem || "not provided"}

Method question:
${methodQuestion || "not provided"}

Extra context:
${extraContext || "none"}
`.trim();
}

const recommendationSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    user_problem: { type: "string" },
    recommended_methods: {
      type: "array",
      minItems: 1,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          branch: { type: "string" },
          reason: { type: "string" },
          warning: { type: "string" }
        },
        required: ["name", "branch", "reason", "warning"]
      }
    },
    study_plan: { type: "string" },
    final_note: { type: "string" }
  },
  required: ["user_problem", "recommended_methods", "study_plan", "final_note"]
};

function getAuthContext(req) {
  return req.auth ?? {
    status: "anonymous",
    verified: false,
    uid: null,
    email: null
  };
}

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function getAIQuotaIdentity(req) {
  const authContext = getAuthContext(req);

  return authContext.verified
    ? { uid: authContext.uid }
    : { ip: getClientIp(req) };
}

function selectRecommendationModel(mode = "standard") {
  const model = mode === "deep"
    ? AI_RECOMMENDATION_DEEP_MODEL
    : AI_RECOMMENDATION_STANDARD_MODEL;

  if (!ALLOWED_MODEL_SET.has(model)) {
    throw new Error("Server selected a model outside the allowlist");
  }

  return model;
}

function getRecommendationInstructions(mode) {
  return mode === "deep"
    ? `${SYSTEM_PROMPT}\n${DEEP_RECOMMENDATION_PROMPT}`
    : SYSTEM_PROMPT;
}

function writeLog(logger, level, event) {
  const log = logger[level] ?? logger.log;
  log.call(logger, JSON.stringify(event));
}

function createRequestLogContext(req, modelSelected) {
  const authContext = getAuthContext(req);

  return {
    endpoint: req.path,
    auth_status: authContext.status,
    user_id: authContext.uid,
    firebase_uid: authContext.uid,
    anonymous: !authContext.verified,
    client_ip: getClientIp(req),
    model_selected: modelSelected,
    model_requested: modelSelected
  };
}

function createWritingJudgeRateLimitMiddleware({
  limit,
  windowMs,
  now
}) {
  const identities = new Map();

  return (req, res, next) => {
    const uid = getAuthContext(req).uid;
    const currentTime = now();
    const current = identities.get(uid);

    if (!current || currentTime >= current.resetAt) {
      identities.set(uid, {
        count: 1,
        resetAt: currentTime + windowMs
      });
      next();
      return;
    }

    if (current.count >= limit) {
      res.set(
        "Retry-After",
        String(Math.max(
          1,
          Math.ceil(
            (current.resetAt - currentTime) / 1000
          )
        ))
      );
      res.status(429).json({
        error: "Too many writing evaluation requests"
      });
      return;
    }

    current.count += 1;
    next();
  };
}

function logRejectedRequest(logger, now, req, {
  status,
  errorMessage,
  event = "recommendation_request_rejected",
  mode = "standard"
}) {
  const modelSelected = selectRecommendationModel(mode);

  writeLog(logger, "warn", {
    timestamp: new Date(now()).toISOString(),
    event,
    ...createRequestLogContext(req, modelSelected),
    model_returned: null,
    openai_request_id: null,
    input_tokens: null,
    output_tokens: null,
    total_tokens: null,
    status,
    error_message: errorMessage,
    success: false
  });
}

function sendAIRecommendationAccessError(
  logger,
  now,
  req,
  res,
  error,
  mode
) {
  const isDeepAccess =
    error instanceof AIRecommendationDeepAccessError;
  const isDeepLimit =
    error instanceof AIRecommendationDeepQuotaExceededError;
  const status = error.status ?? 429;
  const publicError = isDeepAccess
    ? "Deep Recommendation requires Premium"
    : isDeepLimit
      ? "Daily Deep Recommendation limit reached"
      : "Daily recommendation limit reached";

  logRejectedRequest(logger, now, req, {
    status,
    errorMessage: error.message,
    event: isDeepAccess
      ? "deep_recommendation_access_denied"
      : isDeepLimit
        ? "daily_deep_recommendation_limit_reached"
        : "daily_recommendation_limit_reached",
    mode
  });
  res.status(status).json({
    error: publicError,
    code: error.code,
    ...error.access
  });
}

function validateRecommendationInput(body) {
  const source = body && typeof body === "object" && !Array.isArray(body)
    ? body
    : {};
  const validated = {};

  for (const [field, maxLength] of Object.entries(INPUT_LIMITS)) {
    const value = source[field];

    if (value === undefined || value === null) {
      validated[field] = "";
      continue;
    }

    if (typeof value !== "string") {
      return { error: `${field} must be a string` };
    }

    if (value.length > maxLength) {
      return { error: `${field} must be ${maxLength} characters or fewer` };
    }

    validated[field] = value;
  }

  if (source.mode === undefined) {
    validated.mode = "standard";
  } else if (
    source.mode === "standard"
    || source.mode === "deep"
  ) {
    validated.mode = source.mode;
  } else {
    return {
      error: "mode must be standard or deep"
    };
  }

  return { value: validated };
}

function isRecommendationResult(value, requireReviewedHowTo = false) {
  if (
    !value
    || typeof value !== "object"
    || Array.isArray(value)
    || typeof value.user_problem !== "string"
    || !Array.isArray(value.recommended_methods)
    || value.recommended_methods.length < 1
    || value.recommended_methods.length > 3
    || typeof value.study_plan !== "string"
    || typeof value.final_note !== "string"
  ) {
    return false;
  }

  return value.recommended_methods.every(method =>
    method
    && typeof method === "object"
    && !Array.isArray(method)
    && typeof method.name === "string"
    && typeof method.branch === "string"
    && typeof method.reason === "string"
    && typeof method.warning === "string"
    && (!requireReviewedHowTo || hasReviewedHowTo(method))
  );
}

function getBearerToken(req) {
  const authorization = req.get("authorization");

  if (authorization === undefined) {
    return undefined;
  }

  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

function createFirebaseAuthMiddleware({
  verifyToken,
  logger,
  now,
  includeProjectId = false
}) {
  return async (req, res, next) => {
    req.auth = null;
    const idToken = getBearerToken(req);

    if (idToken === undefined) {
      next();
      return;
    }

    try {
      if (!idToken) {
        throw new Error("Malformed Authorization header");
      }

      const decodedToken = await verifyToken(idToken);

      if (!decodedToken?.uid || typeof decodedToken.uid !== "string") {
        throw new Error("Verified Firebase token did not contain a UID");
      }

      req.auth = {
        status: "verified",
        verified: true,
        uid: decodedToken.uid,
        anonymous: decodedToken.firebase?.sign_in_provider === "anonymous",
        ...(includeProjectId && typeof decodedToken.aud === "string" ? { projectId: decodedToken.aud } : {}),
        email: typeof decodedToken.email === "string"
          ? decodedToken.email
          : null
      };
    } catch (error) {
      const configurationFailure = isFirebaseAdminConfigurationError(error);
      const status = configurationFailure ? 503 : 401;

      writeLog(logger, configurationFailure ? "error" : "warn", {
        timestamp: new Date(now()).toISOString(),
        ...(configurationFailure ? { severity: "high" } : {}),
        event: configurationFailure
          ? "firebase_admin_unavailable"
          : "firebase_auth_verification_failed",
        endpoint: req.path,
        auth_status: "invalid",
        user_id: null,
        firebase_uid: null,
        anonymous: false,
        client_ip: getClientIp(req),
        model_selected: null,
        model_requested: null,
        model_returned: null,
        openai_request_id: null,
        input_tokens: null,
        output_tokens: null,
        total_tokens: null,
        status,
        firebase_error_code: error?.code ?? null,
        error_message: configurationFailure
          ? "Firebase Admin configuration is unavailable"
          : "Firebase token verification failed",
        success: false
      });
      res.status(status).json({
        error: configurationFailure
          ? "Authentication service unavailable"
          : "Invalid authentication token"
      });
      return;
    }

    next();
  };
}

function requireVerifiedTrainingAuth(req, res, next) {
  const authContext = getAuthContext(req);

  if (!authContext.verified) {
    res.status(401).json({
      error: "Authentication required"
    });
    return;
  }

  next();
}

function createTrainingRateLimitMiddleware({
  limit,
  windowMs,
  now
}) {
  const identities = new Map();

  return (req, res, next) => {
    const uid = getAuthContext(req).uid;
    const currentTime = now();
    const current = identities.get(uid);

    if (!current || currentTime >= current.resetAt) {
      identities.set(uid, {
        count: 1,
        resetAt: currentTime + windowMs
      });
      next();
      return;
    }

    if (current.count >= limit) {
      res.set(
        "Retry-After",
        String(Math.max(
          1,
          Math.ceil(
            (current.resetAt - currentTime) / 1000
          )
        ))
      );
      res.status(429).json({
        error: "Too many training access requests"
      });
      return;
    }

    current.count += 1;
    next();
  };
}

function createRecommendationAccessRateLimitMiddleware({
  limit,
  windowMs,
  now
}) {
  const identities = new Map();

  return (req, res, next) => {
    const authContext = getAuthContext(req);
    const identity = authContext.verified
      ? `user:${authContext.uid}`
      : `ip:${getClientIp(req)}`;
    const currentTime = now();
    const current = identities.get(identity);

    if (!current || currentTime >= current.resetAt) {
      identities.set(identity, {
        count: 1,
        resetAt: currentTime + windowMs
      });
      next();
      return;
    }

    if (current.count >= limit) {
      res.set(
        "Retry-After",
        String(Math.max(
          1,
          Math.ceil(
            (current.resetAt - currentTime) / 1000
          )
        ))
      );
      res.status(429).json({
        error: "Too many AI access requests"
      });
      return;
    }

    current.count += 1;
    next();
  };
}

function sendTrainingQuotaError(res, error) {
  if (error instanceof TrainingQuotaExceededError) {
    res.status(403).json({
      error: "Daily training limit reached",
      code: error.code,
      quota: error.quota,
      access: error.access
    });
    return;
  }

  if (error instanceof TrainingQuotaValidationError) {
    res.status(400).json({
      error: error.message,
      code: error.code
    });
    return;
  }

  if (error instanceof TrainingReservationConflictError) {
    res.status(409).json({
      error: error.message,
      code: error.code
    });
    return;
  }

  res.status(503).json({
    error: "Training access service unavailable"
  });
}

function sendBillingError(
  res,
  error,
  { logger, now, endpoint, uid }
) {
  const configurationFailure =
    error instanceof BillingConfigurationError;
  const requestFailure =
    error instanceof BillingRequestError;
  const mappingFailure =
    error instanceof BillingMappingError;
  const status = configurationFailure
    ? 503
    : requestFailure
      ? error.status
      : mappingFailure
        ? 500
        : 502;

  writeLog(logger, "error", {
    timestamp: new Date(now()).toISOString(),
    event: mappingFailure
      ? "paddle_mapping_mismatch"
      : "paddle_billing_error",
    ...(mappingFailure ? { severity: "high" } : {}),
    endpoint,
    firebase_uid: uid ?? null,
    billing_error_code: error?.code ?? null,
    status,
    error_message: error instanceof Error
      ? error.message
      : "Billing request failed",
    success: false
  });

  res.status(status).json({
    error: configurationFailure
      ? "Billing is temporarily unavailable"
      : requestFailure
        ? error.message
        : "Billing request could not be completed",
    ...(error?.code ? { code: error.code } : {})
  });
}

function createRateLimitMiddleware({
  signedInLimit,
  anonymousLimit,
  windowMs,
  now,
  logger
}) {
  const identities = new Map();

  return (req, res, next) => {
    const authContext = getAuthContext(req);
    const identity = authContext.verified
      ? `user:${authContext.uid}`
      : `ip:${getClientIp(req)}`;
    const limit = authContext.verified
      ? signedInLimit
      : anonymousLimit;
    const currentTime = now();
    const current = identities.get(identity);

    if (!current || currentTime >= current.resetAt) {
      identities.set(identity, {
        count: 1,
        resetAt: currentTime + windowMs
      });
      next();
      return;
    }

    if (current.count >= limit) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((current.resetAt - currentTime) / 1000)
      );
      logRejectedRequest(logger, now, req, {
        status: 429,
        errorMessage: "Per-minute recommendation limit reached"
      });
      res.set("Retry-After", String(retryAfterSeconds));
      res.status(429).json({ error: "Too many recommendation requests" });
      return;
    }

    current.count += 1;
    next();
  };
}

function createOpenAIClient() {
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    maxRetries: 0
  });
}

export function createRecommendationApp({
  profileChatEnabled = false,
  profileChatReader,
  profileChatConversationMode = "profile-only",
  profileChatMessageQuota,
  profileChatProductionConfig,
  profileChatProductionReader,
  profileChatProductionContext,
  profileChatPricing,
  ownerExperimentPreviewUid = process.env.EDULIENCE_EXPERIMENT_PREVIEW_OWNER_UID,
  ownerExperimentPreviewCatalog,
  openAIClient,
  verifyFirebaseToken = verifyFirebaseIdToken,
  aiRecommendationQuotaManager,
  trainingQuotaManager,
  trainingCompletionService,
  trainingCompletionEnabled = process.env.TRAINING_COMPLETION_PHASE2A === "emulator-only",
  paddleClient,
  billingRepository,
  billingConfig,
  billingService,
  logger = console,
  now = Date.now,
  signedInRateLimit = SIGNED_IN_RATE_LIMIT,
  anonymousRateLimit = ANONYMOUS_RATE_LIMIT,
  rateWindowMs = RECOMMEND_RATE_WINDOW_MS
} = {}) {
  const app = express();
  const client = openAIClient ?? createOpenAIClient();
  // The same native Chat API runs in development and on Render. Only offline
  // tests may inject the historical mock service, never environment flags.
  const productionChatConfig=profileChatProductionConfig ?? (process.env.NODE_ENV==="test"&&profileChatEnabled?null:readProductionChatConfig());
  const aiRecommendationQuota =
    aiRecommendationQuotaManager
    ?? createFirebaseAIRecommendationQuotaManager({
      now,
      getFirestore: getFirebaseAdminFirestore
    });
  const trainingQuota = trainingQuotaManager
    ?? createFirebaseTrainingQuotaManager({
      now,
      getFirestore: getFirebaseAdminFirestore
    });
  const resolvedBillingConfig = billingConfig ??
    resolvePaddleConfiguration();
  const resolvedPaddleClient = paddleClient ??
    (resolvedBillingConfig.available
      ? new Paddle(resolvedBillingConfig.apiKey, {
          environment:
            resolvedBillingConfig.environment === "production"
              ? Environment.production
              : Environment.sandbox
        })
      : null);
  const resolvedBillingRepository = billingRepository ??
    createFirebaseBillingRepository({
      getFirestore: getFirebaseAdminFirestore,
      environment: resolvedBillingConfig.environment
    });
  const billing = billingService ??
    createPaddleBillingService({
      paddle: resolvedPaddleClient,
      repository: resolvedBillingRepository,
      config: resolvedBillingConfig,
      logger,
      now
    });

  app.set("trust proxy", 1);
  app.use(cors());
  app.post(
    "/api/billing/paddle-webhook",
    express.raw({
      type: "application/json",
      limit: "1mb"
    }),
    async (req, res) => {
      let event;

      try {
        event = await billing.constructWebhookEvent(
          req.body.toString("utf8"),
          req.get("paddle-signature")
        );
      } catch (error) {
        if (error instanceof BillingConfigurationError) {
          sendBillingError(res, error, {
            logger,
            now,
            endpoint: req.path,
            uid: null
          });
          return;
        }

        writeLog(logger, "warn", {
          timestamp: new Date(now()).toISOString(),
          event: "paddle_billing_error",
          endpoint: req.path,
          billing_error_code: "invalid_paddle_signature",
          status: 400,
          error_message: "Paddle webhook signature verification failed",
          success: false
        });
        res.status(400).json({
          error: "Invalid Paddle webhook signature"
        });
        return;
      }

      writeLog(logger, "info", {
        timestamp: new Date(now()).toISOString(),
        event: "paddle_webhook_verified",
        paddle_event_id: event.eventId,
        paddle_event_type: event.eventType,
        success: true
      });

      try {
        const result = await billing.handleWebhookEvent(event);
        res.json({ received: true, ...result });
      } catch (error) {
        sendBillingError(res, error, {
          logger,
          now,
          endpoint: req.path,
          uid: null
        });
      }
    }
  );
  app.use(createFirebaseAuthMiddleware({
    includeProjectId: Boolean(profileChatMessageQuota || productionChatConfig),
    verifyToken: verifyFirebaseToken,
    logger,
    now
  }));
  // Phase 2A is deliberately incapable of production writes. No frontend uses
  // this route. The explicit flag AND loopback/demo checks are server-owned.
  let completionServicePromise;
  app.post(
    "/api/training/complete",
    (req, res, next) => {
      if (!trainingCompletionEnabled) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      if (!/^demo-/.test(process.env.FIREBASE_PROJECT_ID ?? "") ||
        !/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "")) {
        res.status(503).json({ error: "Training completion is inactive", code: "completion_emulator_only" });
        return;
      }
      next();
    },
    requireVerifiedTrainingAuth,
    createTrainingRateLimitMiddleware({ limit: 6, windowMs: RECOMMEND_RATE_WINDOW_MS, now }),
    express.json({ limit: 64 * 1024 }),
    async (req, res) => {
      try {
        completionServicePromise ??= trainingCompletionService
          ? Promise.resolve(trainingCompletionService)
          : import("./dist-backend/backend/trainingCompletion.js").then(module =>
            module.createEmulatorTrainingCompletionService({ now }));
        const service = await completionServicePromise;
        const receipt = await service.complete(getAuthContext(req).uid, req.body);
        res.json(receipt);
      } catch (error) {
        const status = [400, 403, 409, 413, 503].includes(error?.status) ? error.status : 503;
        // No request/result/reflection/error-message serialization in this route.
        writeLog(logger, "warn", { event: "training_completion_rejected", endpoint: req.path, status });
        const capacityError = ["completion_capacity_exceeded", "completion_document_limit"].includes(error?.code);
        res.status(status).json({ error: capacityError
          ? "Training completion exceeds safe storage capacity; no changes were saved. Keep your completed work and contact support."
          : "Training completion could not be saved", code:
          typeof error?.code === "string" && /^[a-z_]{1,64}$/.test(error.code) ? error.code : "completion_unavailable" });
      }
    }
  );
  if(productionChatConfig)app.use("/api/profile-chat",express.json({limit:"32kb"}));
  app.use(express.json({ limit: profileChatConversationMode === "educational" ? "32kb" : "16kb" }));

  // The owner walkthrough has no participant writes and is never part of the
  // ordinary Training quota, evidence or billing paths. An absent server-side
  // owner UID keeps every endpoint closed.
  mountOwnerExperimentPreview(app, {
    ownerUid: ownerExperimentPreviewUid,
    ...(ownerExperimentPreviewCatalog ? { loadCatalog: () => Promise.resolve(ownerExperimentPreviewCatalog) } : {})
  });

  if(productionChatConfig){
    let readers;
    const loadReaders=()=>readers??=import("./scripts/profile-chat-records.mjs").then(module=>({read:module.createOwnProfileRecordReader({normalProjectId:productionChatConfig.projectId,allowDemo:false,allowMissingOwnerDocument:true}),select:module.prepareLocalRecordContext}));
    mountProductionProfileChat(app,{config:productionChatConfig,quota:aiRecommendationQuota,client,now,pricing:profileChatPricing,logger,
      readProfile:profileChatProductionReader??(async(...args)=>(await loadReaders()).read(...args)),
      selectContext:profileChatProductionContext??(async(...args)=>{const context=(await loadReaders()).select(...args);return{...context,state:{...context.state,recordsShared:true}};}),
      rateLimit:createTrainingRateLimitMiddleware({limit:30,windowMs:RECOMMEND_RATE_WINDOW_MS,now})});
  }

  const chatQuota = profileChatMessageQuota ?? createSharedProfileChatQuota({ manager: aiRecommendationQuota });
  const profileChat = createProfileChatService({ client, model: AI_RECOMMENDATION_STANDARD_MODEL, enabled: profileChatEnabled,
    readProfile: profileChatReader ?? createFirebaseProfileChatReader({ getFirestore: getFirebaseAdminFirestore }), now, conversationMode: profileChatConversationMode, messageQuota: chatQuota });
  const registeredChat = (req, res, next) => req.auth?.anonymous ? res.status(403).json({ error: "Sign up or log in to use chat." }) : requireVerifiedTrainingAuth(req, res, next);
  app.get("/api/profile-chat/access", registeredChat, async (req, res) => {
    try { res.json({ ...profileChat.status(), ...(profileChatEnabled ? { [chatQuota.accounting === "shared-ai-credit" ? "sharedCredits" : "messageAllowance"]: await profileChat.allowance({ namespace: req.auth.projectId, uid: req.auth.uid }) } : {}) }); }
    catch { res.status(503).json({ code: "chat_quota_unavailable", error: "Chat allowance unavailable" }); }
  });
  app.post("/api/profile-chat", registeredChat, async (req, res) => {
    const result = await profileChat.answer(req.auth.uid, req.body, { namespace: req.auth.projectId, requestId: req.headers["x-edulience-chat-request-id"] });
    res.status(result.status).json(result.body);
  });

  const trainingRateLimit =
    createTrainingRateLimitMiddleware({
      limit: TRAINING_ACCESS_RATE_LIMIT,
      windowMs: RECOMMEND_RATE_WINDOW_MS,
      now
    });
  const recommendationAccessRateLimit =
    createRecommendationAccessRateLimitMiddleware({
      limit: RECOMMEND_ACCESS_RATE_LIMIT,
      windowMs: RECOMMEND_RATE_WINDOW_MS,
      now
    });
  const writingJudgeRateLimit =
    createWritingJudgeRateLimitMiddleware({
      limit: WRITING_JUDGE_RATE_LIMIT,
      windowMs: RECOMMEND_RATE_WINDOW_MS,
      now
    });

  app.get(
    "/api/recommend/access",
    recommendationAccessRateLimit,
    async (req, res) => {
      try {
        res.json(
          await aiRecommendationQuota.getAccess(
            getAIQuotaIdentity(req)
          )
        );
      } catch (error) {
        writeLog(logger, "error", {
          timestamp: new Date(now()).toISOString(),
          severity: "high",
          event: "ai_daily_usage_access_failed",
          endpoint: req.path,
          auth_status: getAuthContext(req).status,
          firebase_uid: getAuthContext(req).uid,
          anonymous: !getAuthContext(req).verified,
          status: 503,
          error_message: error instanceof Error
            ? error.message
            : "AI daily usage access failed",
          success: false
        });
        res.status(503).json({
          error: "AI recommendation access is unavailable"
        });
      }
    }
  );

  app.get(
    "/api/training/access",
    requireVerifiedTrainingAuth,
    trainingRateLimit,
    async (req, res) => {
      try {
        const access = await trainingQuota.getAccess(
          getAuthContext(req).uid,
          req.query.timezone
        );
        res.json(access);
      } catch (error) {
        sendTrainingQuotaError(res, error);
      }
    }
  );

  app.post(
    "/api/training/reserve",
    requireVerifiedTrainingAuth,
    trainingRateLimit,
    async (req, res) => {
      try {
        const reservation = await trainingQuota.reserve(
          getAuthContext(req).uid,
          req.body
        );
        res.json(reservation);
      } catch (error) {
        sendTrainingQuotaError(res, error);
      }
    }
  );

  app.post(
    "/api/billing/create-checkout-transaction",
    requireVerifiedTrainingAuth,
    trainingRateLimit,
    async (req, res) => {
      const uid = getAuthContext(req).uid;
      try {
        res.json(
          await billing.createCheckoutTransaction({
            uid,
            email: getAuthContext(req).email
          })
        );
      } catch (error) {
        sendBillingError(res, error, {
          logger,
          now,
          endpoint: req.path,
          uid
        });
      }
    }
  );

  app.post(
    "/api/billing/create-portal-session",
    requireVerifiedTrainingAuth,
    trainingRateLimit,
    async (req, res) => {
      const uid = getAuthContext(req).uid;
      try {
        res.json(
          await billing.createPortalSession(uid)
        );
      } catch (error) {
        sendBillingError(res, error, {
          logger,
          now,
          endpoint: req.path,
          uid
        });
      }
    }
  );

  app.post(
    WRITING_JUDGE_ENDPOINT,
    requireVerifiedTrainingAuth,
    writingJudgeRateLimit,
    async (req, res) => {
      const input = validateWritingJudgeInput(
        req.body
      );
      const modelSelected = WRITING_JUDGE_MODEL;
      const logContext = createRequestLogContext(
        req,
        modelSelected
      );

      if (input.error) {
        writeLog(logger, "warn", {
          timestamp: new Date(now()).toISOString(),
          event: "writing_judge_request_rejected",
          ...logContext,
          model_returned: null,
          openai_request_id: null,
          input_tokens: null,
          output_tokens: null,
          total_tokens: null,
          status: 400,
          error_message: input.error,
          success: false
        });
        res.status(400).json({ error: input.error });
        return;
      }

      let modelReturned = null;
      let openAIRequestId = null;
      let responseUsage = {};

      try {
        const request = client.responses.create({
          model: modelSelected,
          instructions:
            getWritingJudgeInstructions(
              input.value.methodId
            ),
          input: buildWritingJudgeInput(
            input.value
          ),
          store: false,
          max_output_tokens:
            WRITING_JUDGE_MAX_OUTPUT_TOKENS,
          text: {
            format: {
              type: "json_schema",
              name: "edulience_writing_judge",
              schema: writingJudgeSchema,
              strict: true
            }
          }
        });
        const {
          data: response,
          response: rawResponse,
          request_id: requestId
        } = await request.withResponse();
        const usage = response.usage ?? {};
        modelReturned = response.model ?? null;
        openAIRequestId = requestId ?? null;
        responseUsage = usage;

        if (!ALLOWED_MODEL_SET.has(response.model)) {
          writeLog(logger, "error", {
            timestamp: new Date(now()).toISOString(),
            severity: "high",
            event:
              "writing_judge_unapproved_model_returned",
            ...logContext,
            model_returned: response.model ?? null,
            openai_request_id: requestId
          });
        } else if (response.model !== modelSelected) {
          writeLog(logger, "warn", {
            timestamp: new Date(now()).toISOString(),
            event: "writing_judge_model_mismatch",
            ...logContext,
            model_returned: response.model,
            openai_request_id: requestId
          });
        }

        const result = JSON.parse(
          response.output_text
        );

        if (!isWritingJudgeResult(result)) {
          throw new Error(
            "OpenAI returned an invalid writing evaluation payload"
          );
        }

        writeLog(logger, "info", {
          timestamp: new Date(now()).toISOString(),
          event: "writing_judge_completed",
          ...logContext,
          model_returned: modelReturned,
          openai_request_id: openAIRequestId,
          input_tokens:
            responseUsage.input_tokens ?? null,
          output_tokens:
            responseUsage.output_tokens ?? null,
          total_tokens:
            responseUsage.total_tokens ?? null,
          status: rawResponse.status,
          success: true
        });

        res.json(result);
      } catch (error) {
        writeLog(logger, "error", {
          timestamp: new Date(now()).toISOString(),
          event: "writing_judge_failed",
          ...logContext,
          model_returned: modelReturned,
          status: error?.status ?? 500,
          openai_error_code: error?.code ?? null,
          openai_request_id:
            error?.requestID ?? openAIRequestId,
          input_tokens:
            responseUsage.input_tokens ?? null,
          output_tokens:
            responseUsage.output_tokens ?? null,
          total_tokens:
            responseUsage.total_tokens ?? null,
          error_message: error instanceof Error
            ? error.message
            : "Unknown writing judge error",
          success: false
        });
        res.status(500).json({
          error:
            "Writing evaluation failed. Please try again."
        });
      }
    }
  );

  app.post(
    ENDPOINT,
    createRateLimitMiddleware({
      signedInLimit: signedInRateLimit,
      anonymousLimit: anonymousRateLimit,
      windowMs: rateWindowMs,
      now,
      logger
    }),
    async (req, res) => {
      const input = validateRecommendationInput(req.body);

      if (input.error) {
        logRejectedRequest(logger, now, req, {
          status: 400,
          errorMessage: input.error
        });
        res.status(400).json({ error: input.error });
        return;
      }

      const mode = input.value.mode;
      const modelSelected = selectRecommendationModel(mode);
      const logContext = createRequestLogContext(req, modelSelected);
      const quotaIdentity = getAIQuotaIdentity(req);
      const durableRecommendation = typeof aiRecommendationQuota.runRecommendation === "function";
      let reservation;

      try {
        if (!durableRecommendation) reservation =
          await aiRecommendationQuota.reserve(
            quotaIdentity,
            { mode }
          );
      } catch (error) {
        if (
          error instanceof
            AIRecommendationQuotaExceededError
          || error instanceof
            AIRecommendationDeepAccessError
          || error instanceof
            AIRecommendationDeepQuotaExceededError
        ) {
          sendAIRecommendationAccessError(
            logger,
            now,
            req,
            res,
            error,
            mode
          );
          return;
        }

        writeLog(logger, "error", {
          timestamp: new Date(now()).toISOString(),
          severity: "high",
          event: "daily_usage_check_failed",
          ...logContext,
          model_returned: null,
          openai_request_id: null,
          input_tokens: null,
          output_tokens: null,
          total_tokens: null,
          status: 503,
          error_message: error instanceof Error
            ? error.message
            : "Daily usage check failed",
          success: false
        });
        res.status(503).json({
          error: "Failed to get recommendation"
        });
        return;
      }

      try {
        const generateRecommendation = async () => {
        const userPrompt = buildUserPrompt(input.value);
        const request = client.responses.create({
          model: modelSelected,
          instructions:
            getRecommendationInstructions(mode),
          input: userPrompt,
          store: true,
          max_output_tokens: MAX_OUTPUT_TOKENS,
          text: {
            format: {
              type: "json_schema",
              name: "edulience_recommendation",
              schema: recommendationSchema,
              strict: true
            }
          }
        });
        const {
          data: response,
          response: rawResponse,
          request_id: requestId
        } = await request.withResponse();
        const usage = response.usage ?? {};

        writeLog(logger, "info", {
          timestamp: new Date(now()).toISOString(),
          event: "openai_request_completed",
          ...logContext,
          model_returned: response.model ?? null,
          openai_request_id: requestId,
          input_tokens: usage.input_tokens ?? null,
          output_tokens: usage.output_tokens ?? null,
          total_tokens: usage.total_tokens ?? null,
          status: rawResponse.status,
          success: true
        });

        if (!ALLOWED_MODEL_SET.has(response.model)) {
          writeLog(logger, "error", {
            timestamp: new Date(now()).toISOString(),
            severity: "high",
            event: "openai_unapproved_model_returned",
            ...logContext,
            model_returned: response.model ?? null,
            openai_request_id: requestId
          });
        } else if (response.model !== modelSelected) {
          writeLog(logger, "warn", {
            timestamp: new Date(now()).toISOString(),
            event: "openai_model_mismatch",
            ...logContext,
            model_returned: response.model,
            openai_request_id: requestId
          });
        }

        const selection = JSON.parse(response.output_text);

        if (!isRecommendationResult(selection)) {
          throw new Error(
            "OpenAI returned an invalid recommendation payload"
          );
        }
        const result = attachRecommendationHowTo(selection);
        if (!isRecommendationResult(result, true)) {
          throw new Error("Invalid reviewed recommendation instructions");
        }
        return { status: 200, body: result };
        };

        if (durableRecommendation) {
          const receipt = await aiRecommendationQuota.runRecommendation({ ...quotaIdentity, mode, request: input.value,
            requestId: req.headers["x-edulience-recommendation-request-id"] ?? `recommend-${new Date(now()).toISOString().slice(0, 10)}-${randomUUID()}` }, generateRecommendation);
          res.status(receipt.status).json(receipt.body);
          return;
        }
        const { body: result } = await generateRecommendation();

        try {
          await aiRecommendationQuota.finalize(
            quotaIdentity,
            reservation
          );
          reservation = null;
        } catch (error) {
          try {
            await aiRecommendationQuota.release(
              quotaIdentity,
              reservation
            );
            reservation = null;
          } catch (releaseError) {
            writeLog(logger, "error", {
              timestamp: new Date(now()).toISOString(),
              severity: "high",
              event: "daily_usage_release_failed",
              ...logContext,
              status: 503,
              error_message:
                releaseError instanceof Error
                  ? releaseError.message
                  : "Daily usage release failed",
              success: false
            });
          }

          writeLog(logger, "error", {
            timestamp: new Date(now()).toISOString(),
            severity: "high",
            event: "daily_usage_commit_failed",
            ...logContext,
            status: 503,
            error_message: error instanceof Error
              ? error.message
              : "Daily usage commit failed",
            success: false
          });
          res.status(503).json({
            error: "Failed to get recommendation"
          });
          return;
        }

        res.json(result);
      } catch (error) {
        if (reservation) {
          try {
            await aiRecommendationQuota.release(
              quotaIdentity,
              reservation
            );
          } catch (releaseError) {
            writeLog(logger, "error", {
              timestamp: new Date(now()).toISOString(),
              severity: "high",
              event: "daily_usage_release_failed",
              ...logContext,
              status: 503,
              error_message:
                releaseError instanceof Error
                  ? releaseError.message
                  : "Daily usage release failed",
              success: false
            });
          }
        }

        writeLog(logger, "error", {
          timestamp: new Date(now()).toISOString(),
          event: "openai_request_failed",
          ...logContext,
          model_returned: null,
          status: error?.status ?? 500,
          openai_error_code: error?.code ?? null,
          openai_request_id: error?.requestID ?? null,
          input_tokens: null,
          output_tokens: null,
          total_tokens: null,
          error_message: error instanceof Error ? error.message : "Unknown error",
          success: false
        });
        res.status(500).json({ error: "Failed to get recommendation" });
      }
    }
  );

  app.use((error, req, res, next) => {
    if (error?.type === "entity.too.large") {
      logRejectedRequest(logger, now, req, {
        status: 413,
        errorMessage: req.path === "/api/training/complete" ? "Completion body exceeds 64kb" : "Request body exceeds 16kb"
      });
      res.status(413).json({ error: "Request body too large" });
      return;
    }

    if (error?.type === "entity.parse.failed") {
      logRejectedRequest(logger, now, req, {
        status: 400,
        errorMessage: "Request body contains invalid JSON"
      });
      res.status(400).json({ error: "Invalid JSON request body" });
      return;
    }

    next(error);
  });

  return app;
}

const currentFile = fileURLToPath(import.meta.url);
const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : null;

if (entryFile === currentFile) {
  const PORT = process.env.PORT || 3001;

  // Native Chat imports these ignored generated adapters lazily. The former
  // local launcher built them first; a source-only Render start must do so too.
  // Build the existing read-only projections before accepting any requests.
  await import("./scripts/build-profile-chat-history.mjs");
  if (process.env.EDULIENCE_EXPERIMENT_PREVIEW_OWNER_UID) {
    await import("./scripts/build-owner-experiment.mjs");
  }

  try {
    const { credentialSource, projectId } = initializeFirebaseAdmin();
    writeLog(console, "info", {
      timestamp: new Date().toISOString(),
      event: "firebase_admin_initialized",
      credential_source: credentialSource,
      project_id: projectId,
      success: true
    });
  } catch (error) {
    writeLog(console, "error", {
      timestamp: new Date().toISOString(),
      severity: "high",
      event: "firebase_admin_initialization_failed",
      firebase_error_code: error?.code ?? null,
      error_message: isFirebaseAdminConfigurationError(error)
        ? error.message
        : "Firebase Admin initialization failed",
      success: false
    });
  }

  const paddleConfiguration =
    resolvePaddleConfiguration();
  if (!paddleConfiguration.available) {
    writeLog(console, "warn", {
      timestamp: new Date().toISOString(),
      event: "paddle_billing_unavailable",
      missing_configuration:
        paddleConfiguration.missing,
      success: false
    });
  }

  const app = createRecommendationApp();

  // Undeployed development code must not expose an enabled API on the LAN.
  app.listen(PORT, process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1", () => {
    console.log(`Server running on port ${PORT}`);
  });
}
