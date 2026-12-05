import {
  createHash,
  randomUUID
} from "node:crypto";
import {ownerAcceptanceDocument,ownerAcceptanceState} from "./profileChatAcceptance.js";

import {
  FieldValue
} from "firebase-admin/firestore";

import {
  resolveTrainingPlan
} from "./trainingQuota.js";

export const GUEST_AI_DAILY_LIMIT = 1;
export const FREE_AI_DAILY_LIMIT = 3;
export const PREMIUM_AI_DAILY_LIMIT = 10;
export const PREMIUM_DEEP_AI_DAILY_LIMIT = 1;
export const AI_QUOTA_TIMEZONE = "UTC";
export const AI_DAILY_USAGE_COLLECTION =
  "aiRecommendationDailyUsage";
export const AI_RECOMMENDATION_RESERVATION_TTL_MS =
  15 * 60 * 1000;

const AI_RECOMMENDATION_MODES = new Set([
  "standard",
  "deep"
]);

export class AIRecommendationQuotaExceededError
  extends Error {
  constructor(access) {
    super(
      `Daily AI recommendation limit of ${access.limit} reached for ${access.dayKey}`
    );
    this.name = "AIRecommendationQuotaExceededError";
    this.code = "ai_daily_quota_exceeded";
    this.status = 429;
    this.access = access;
  }
}

export class AIRecommendationDeepAccessError
  extends Error {
  constructor(access) {
    super("Deep Recommendation requires Premium");
    this.name = "AIRecommendationDeepAccessError";
    this.code = "ai_deep_requires_premium";
    this.status = 403;
    this.access = access;
  }
}

export class AIRecommendationDeepQuotaExceededError
  extends Error {
  constructor(access) {
    super("Daily Deep Recommendation limit reached");
    this.name = "AIRecommendationDeepQuotaExceededError";
    this.code = "ai_deep_daily_quota_exceeded";
    this.status = 429;
    this.access = access;
  }
}

export class AIRecommendationReservationError
  extends Error {
  constructor(message) {
    super(message);
    this.name = "AIRecommendationReservationError";
    this.code = "ai_recommendation_reservation_invalid";
    this.status = 503;
  }
}

function utcDayKey(nowValue) {
  return new Date(nowValue)
    .toISOString()
    .slice(0, 10);
}

function normalizeCount(value) {
  return Number.isInteger(value) && value >= 0
    ? value
    : 0;
}
function providerCount(value) {
  if(value===undefined)return 0;
  if(!Number.isSafeInteger(value)||value<0)throw new Error("Unconfirmed provider spending state");
  return value;
}
function providerUsage(value) {
  if(value===undefined)return{attempts:0,reservedMicrousd:0};
  if(!value||typeof value!=="object"||Array.isArray(value)||!Object.hasOwn(value,"attempts")||!Object.hasOwn(value,"reservedMicrousd"))throw new Error("Unconfirmed provider spending state");
  return{attempts:providerCount(value.attempts),reservedMicrousd:providerCount(value.reservedMicrousd)};
}

function validateMode(mode) {
  if (!AI_RECOMMENDATION_MODES.has(mode)) {
    throw new TypeError(
      "AI recommendation mode must be standard or deep"
    );
  }

  return mode;
}

function quotaIdentity({ uid, ip }) {
  if (typeof uid === "string" && uid) {
    return {
      kind: "user",
      uid,
      storageIdentity: uid
    };
  }

  if (typeof ip === "string" && ip) {
    return {
      kind: "guest",
      uid: null,
      storageIdentity: `guest-ip:${ip}`
    };
  }

  throw new TypeError(
    "AI quota identity requires a verified UID or client IP"
  );
}

function usageDocumentId(identity, dayKey) {
  const identityHash = createHash("sha256")
    .update(identity.storageIdentity)
    .digest("hex");

  return `${dayKey}_${identityHash}`;
}

function limitForPlan(plan) {
  if (plan === "guest") {
    return GUEST_AI_DAILY_LIMIT;
  }

  return plan === "premium"
    ? PREMIUM_AI_DAILY_LIMIT
    : FREE_AI_DAILY_LIMIT;
}

const durableReceipt = r => ["profile-chat", "recommendation"].includes(r?.feature);
function normalizeReservations(value, nowValue) {
  if (
    !value
    || typeof value !== "object"
    || Array.isArray(value)
  ) {
    return {};
  }
  for (const r of Object.values(value)) if (durableReceipt(r) &&
    (!AI_RECOMMENDATION_MODES.has(r.mode) || r.feature === "profile-chat" && r.mode !== "standard" || !["pending", "ready", "completed", "failed"].includes(r.state) || !/^[a-f0-9]{64}$/.test(r.requestHash ?? "") ||
      !Number.isFinite(r.expiresAtMillis) || (r.responseReady || ["ready", "completed", "failed"].includes(r.state)) && (!r.response || !Number.isInteger(r.response.status) || !r.response.body)))
    throw new AIRecommendationReservationError("Corrupted shared chat receipt; access blocked");

  return Object.fromEntries(
    Object.entries(value).filter(([, reservation]) =>
      reservation
      && typeof reservation === "object"
      && !Array.isArray(reservation)
      && AI_RECOMMENDATION_MODES.has(
        reservation.mode
      )
      && (durableReceipt(reservation) ? (
        ["pending", "ready", "completed", "failed"].includes(reservation.state)
        && typeof reservation.requestHash === "string"
      ) : (
        reservation.state === "pending"
        || reservation.state === "completed"
      ))
      && Number.isFinite(
        reservation.expiresAtMillis
      )
      && (durableReceipt(reservation) || reservation.expiresAtMillis > nowValue)
    )
  );
}

function safeAccess(
  plan,
  usageValue,
  dayKey,
  nowValue
) {
  const usage = usageValue
    && typeof usageValue === "object"
    ? usageValue
    : {};
  const used = normalizeCount(usage.requestCount);
  const deepUsed = normalizeCount(
    usage.deepRequestCount
  );
  const reservations = normalizeReservations(
    usage.reservations,
    nowValue
  );
  const pending = Object.values(reservations).filter(
    reservation => reservation.state === "pending" || reservation.state === "ready"
  );
  const reserved = pending.length;
  const deepReserved = pending.filter(
    reservation => reservation.mode === "deep"
  ).length;
  const limit = limitForPlan(plan);
  const deepLimit = plan === "premium"
    ? PREMIUM_DEEP_AI_DAILY_LIMIT
    : 0;
  const remaining = Math.max(
    0,
    limit - used - reserved
  );
  const deepRemaining = Math.max(
    0,
    deepLimit - deepUsed - deepReserved
  );

  return {
    limit,
    used,
    reserved,
    remaining,
    plan,
    deep: {
      limit: deepLimit,
      used: deepUsed,
      reserved: deepReserved,
      remaining: deepRemaining,
      available:
        plan === "premium"
        && remaining > 0
        && deepRemaining > 0
    },
    dayKey,
    timezone: AI_QUOTA_TIMEZONE
  };
}

function references(
  firestore,
  identity,
  dayKey
) {
  const usage = firestore
    .collection(AI_DAILY_USAGE_COLLECTION)
    .doc(usageDocumentId(identity, dayKey));

  return {
    usage,
    entitlement: identity.kind === "user"
      ? firestore
          .collection("users")
          .doc(identity.uid)
          .collection("entitlements")
          .doc("current")
      : null
  };
}

function planFromEntitlement(
  identity,
  entitlement,
  nowValue
) {
  if (identity.kind === "guest") {
    return "guest";
  }

  return resolveTrainingPlan(
    entitlement?.exists
      ? entitlement.data()
      : null,
    nowValue
  );
}

function validateReservation(reservation) {
  if (
    !reservation
    || typeof reservation !== "object"
    || typeof reservation.id !== "string"
    || !reservation.id
    || reservation.id.length > 200
    || typeof reservation.dayKey !== "string"
    || !/^\d{4}-\d{2}-\d{2}$/.test(
      reservation.dayKey
    )
  ) {
    throw new AIRecommendationReservationError(
      "AI recommendation reservation is invalid"
    );
  }

  return reservation;
}

function usageData(
  identity,
  dayKey,
  access,
  reservations
) {
  return {
    utcDate: dayKey,
    requestCount: access.used,
    deepRequestCount: access.deep.used,
    reservations,
    identityType: identity.kind,
    updatedAt: FieldValue.serverTimestamp()
  };
}

export function createFirebaseAIRecommendationQuotaManager({
  now = Date.now,
  getFirestore,
  createReservationId = randomUUID
}) {
  if (typeof getFirestore !== "function") {
    throw new TypeError("getFirestore is required");
  }

  if (typeof createReservationId !== "function") {
    throw new TypeError("createReservationId must be a function");
  }

  const receiptError = (status,code,message) => Object.assign(new Error(message),{receiptStatus:status,code});
  function receiptFailure(error,recommendation=false) {
    if (error.receiptStatus) return {status:error.receiptStatus,body:{code:error.code,error:error.message}};
    if (recommendation && [AIRecommendationQuotaExceededError,AIRecommendationDeepAccessError,AIRecommendationDeepQuotaExceededError].some(Type=>error instanceof Type)) return {status:error.status,body:{code:error.code,error:error instanceof AIRecommendationQuotaExceededError?"Daily recommendation limit reached":error.message,...error.access}};
    if (error instanceof AIRecommendationQuotaExceededError) return {status:429,body:{code:error.code,error:"No AI credits remain today.",sharedCredits:error.access}};
    return {status:503,body:{code:"shared_ai_credits_unavailable",error:"AI credits could not be confirmed. Retry the same message; no saved reply will be generated again."}};
  }
  function receipt({uid,ip,requestId,request,requestHash: suppliedHash,feature="profile-chat",mode="standard"}) {
    const recommendation=feature==="recommendation",identity={uid,ip};
    if (!recommendation && (typeof uid!=="string" || !uid)) throw receiptError(401,"chat_auth_required","Sign in to use chat.");
    validateMode(mode);
    if (!recommendation && (feature!=="profile-chat" || mode!=="standard")) throw receiptError(400,"chat_request_invalid","Invalid receipt mode.");
    const match=typeof requestId==="string" && new RegExp(`^${recommendation?"recommend":"chat"}-(\\d{4}-\\d{2}-\\d{2})-([a-zA-Z0-9_-]{16,80})$`).exec(requestId);
    if (!match) throw receiptError(400,"chat_request_id_required","Refresh your credits before sending this message.");
    const dayKey=match[1];
    if (!Number.isFinite(Date.parse(dayKey)) || new Date(dayKey).toISOString().slice(0,10)!==dayKey) throw receiptError(400,"chat_request_invalid","Invalid request day.");
    const requestHash=suppliedHash ?? createHash("sha256").update(JSON.stringify(request)).digest("hex");
    if (!/^[a-f0-9]{64}$/.test(requestHash)) throw receiptError(400,"chat_request_invalid","Invalid request digest.");
    const id=`${recommendation?"recommend":"chat"}-${createHash("sha256").update(requestId).digest("hex")}`,token=randomUUID();
    const refs=references(getFirestore(),quotaIdentity(identity),dayKey);
    const c={id,dayKey,token,requestHash,identity,recommendation,feature,mode,
      assertStored(stored) { if (!stored || stored.requestHash!==requestHash || stored.feature!==feature || stored.mode!==mode) throw receiptError(409,"chat_request_conflict","This message identity was already used or is unavailable."); },
      async transaction(fn) { return getFirestore().runTransaction(async tx=>{
        const entitlement=refs.entitlement?await tx.get(refs.entitlement):null,usage=await tx.get(refs.usage);
        const value=usage.exists?usage.data():{},plan=planFromEntitlement(quotaIdentity(identity),entitlement,now());
        const reservations=normalizeReservations(value.reservations,now());return fn({tx,value,plan,reservations,stored:reservations[id]});
      }); },
      save(tx,value,plan,reservations) { tx.set(refs.usage,usageData(quotaIdentity(identity),dayKey,safeAccess(plan,value,dayKey,now()),reservations),{merge:true}); },
      async wrap(result,replayed=false) { return {...result,body:{...result.body,sharedCredits:await manager.getAccess(identity),...(replayed?{replayed:true}:{})}}; }
    };return c;
  }

  const manager = {
    async getAccess(rawIdentity) {
      const identity = quotaIdentity(rawIdentity);
      const nowValue = now();
      const dayKey = utcDayKey(nowValue);
      const firestore = getFirestore();
      const refs = references(
        firestore,
        identity,
        dayKey
      );
      const [usage, entitlement] = await Promise.all([
        refs.usage.get(),
        refs.entitlement
          ? refs.entitlement.get()
          : Promise.resolve(null)
      ]);
      const plan = planFromEntitlement(
        identity,
        entitlement,
        nowValue
      );

      return safeAccess(
        plan,
        usage.exists ? usage.data() : null,
        dayKey,
        nowValue
      );
    },

    async reserve(rawIdentity, { mode = "standard" } = {}) {
      const identity = quotaIdentity(rawIdentity);
      const selectedMode = validateMode(mode);
      const nowValue = now();
      const dayKey = utcDayKey(nowValue);
      const reservationId = createReservationId();
      const firestore = getFirestore();
      const refs = references(
        firestore,
        identity,
        dayKey
      );

      return firestore.runTransaction(
        async transaction => {
          const entitlement = refs.entitlement
            ? await transaction.get(refs.entitlement)
            : null;
          const usage = await transaction.get(refs.usage);
          const usageValue = usage.exists
            ? usage.data()
            : {};
          const plan = planFromEntitlement(
            identity,
            entitlement,
            nowValue
          );
          const access = safeAccess(
            plan,
            usageValue,
            dayKey,
            nowValue
          );

          if (
            selectedMode === "deep"
            && plan !== "premium"
          ) {
            throw new AIRecommendationDeepAccessError(
              access
            );
          }

          if (access.remaining === 0) {
            throw new AIRecommendationQuotaExceededError(
              access
            );
          }

          if (
            selectedMode === "deep"
            && access.deep.remaining === 0
          ) {
            throw new AIRecommendationDeepQuotaExceededError(
              access
            );
          }

          const reservations = {
            ...normalizeReservations(
              usageValue.reservations,
              nowValue
            ),
            [reservationId]: {
              mode: selectedMode,
              state: "pending",
              expiresAtMillis:
                nowValue
                + AI_RECOMMENDATION_RESERVATION_TTL_MS
            }
          };
          const reservedAccess = safeAccess(
            plan,
            {
              ...usageValue,
              reservations
            },
            dayKey,
            nowValue
          );

          transaction.set(
            refs.usage,
            usageData(
              identity,
              dayKey,
              access,
              reservations
            ),
            { merge: true }
          );

          return {
            id: reservationId,
            dayKey,
            mode: selectedMode,
            access: reservedAccess
          };
        }
      );
    },

    async finalize(rawIdentity, rawReservation) {
      const identity = quotaIdentity(rawIdentity);
      const reservation = validateReservation(
        rawReservation
      );
      const nowValue = now();
      const firestore = getFirestore();
      const refs = references(
        firestore,
        identity,
        reservation.dayKey
      );

      return firestore.runTransaction(
        async transaction => {
          const entitlement = refs.entitlement
            ? await transaction.get(refs.entitlement)
            : null;
          const usage = await transaction.get(refs.usage);
          const usageValue = usage.exists
            ? usage.data()
            : {};
          const plan = planFromEntitlement(
            identity,
            entitlement,
            nowValue
          );
          const reservations = normalizeReservations(
            usageValue.reservations,
            nowValue
          );
          const stored = reservations[reservation.id];

          if (!stored) {
            throw new AIRecommendationReservationError(
              "AI recommendation reservation expired or was not found"
            );
          }

          if (stored.state === "completed") {
            return safeAccess(
              plan,
              usageValue,
              reservation.dayKey,
              nowValue
            );
          }
          if (durableReceipt(stored) && stored.state !== "ready" && !stored.responseReady) throw new AIRecommendationReservationError("No durable AI reply is ready to finalize");

          const nextUsage = {
            ...usageValue,
            requestCount:
              normalizeCount(usageValue.requestCount) + 1,
            deepRequestCount:
              normalizeCount(
                usageValue.deepRequestCount
              ) + (stored.mode === "deep" ? 1 : 0),
            reservations: {
              ...reservations,
              [reservation.id]: {
                ...stored,
                state: "completed",
                expiresAtMillis: durableReceipt(stored) ? Number.MAX_SAFE_INTEGER : nowValue + AI_RECOMMENDATION_RESERVATION_TTL_MS
              }
            }
          };
          const nextAccess = safeAccess(
            plan,
            nextUsage,
            reservation.dayKey,
            nowValue
          );

          transaction.set(
            refs.usage,
            usageData(
              identity,
              reservation.dayKey,
              nextAccess,
              nextUsage.reservations
            ),
            { merge: true }
          );

          return nextAccess;
        }
      );
    },

    async release(rawIdentity, rawReservation) {
      const identity = quotaIdentity(rawIdentity);
      const reservation = validateReservation(
        rawReservation
      );
      const nowValue = now();
      const firestore = getFirestore();
      const refs = references(
        firestore,
        identity,
        reservation.dayKey
      );

      return firestore.runTransaction(
        async transaction => {
          const usage = await transaction.get(refs.usage);

          if (!usage.exists) {
            return;
          }

          const usageValue = usage.data();
          const reservations = normalizeReservations(
            usageValue.reservations,
            nowValue
          );
          const stored = reservations[reservation.id];

          if (!stored || stored.state === "completed" || stored.state === "ready" || stored.responseReady) {
            return;
          }

          delete reservations[reservation.id];
          transaction.set(
            refs.usage,
            {
              ...usageValue,
              reservations,
              updatedAt: FieldValue.serverTimestamp()
            }
          );
        }
      );
    },

    // Independent provider reservation budget. Failures still consume provider
    // attempt reservations, but never successful-response product credits.
    async getProfileChatOwnerAcceptanceAccess(uid,grant) {
      if(uid!==grant.ownerUid)throw new AIRecommendationReservationError("Owner mismatch");
      const doc=await getFirestore().collection(AI_DAILY_USAGE_COLLECTION).doc(ownerAcceptanceDocument(grant)).get();
      return ownerAcceptanceState(grant,doc.exists?doc.data():undefined);
    },
    async reserveProfileChatOwnerAcceptance({uid,requestId},grant) {
      if(uid!==grant.ownerUid)throw new AIRecommendationReservationError("Owner mismatch");
      const c=receipt({uid,requestId,requestHash:"0".repeat(64)}),dayKey=utcDayKey(now());
      if(c.dayKey!==dayKey)throw new AIRecommendationReservationError("Request day changed");
      const db=getFirestore(),refs=references(db,quotaIdentity({uid}),dayKey),lifetime=db.collection(AI_DAILY_USAGE_COLLECTION).doc(ownerAcceptanceDocument(grant));
      return db.runTransaction(async tx=>{
        const owner=await tx.get(refs.usage),prior=await tx.get(lifetime),value=owner.exists?owner.data():{};
        const reservations=normalizeReservations(value.reservations,now()),stored=reservations[c.id],state=ownerAcceptanceState(grant,prior.exists?prior.data():undefined);
        if(!state.available||!stored||stored.feature!=="profile-chat"||stored.state!=="pending"||stored.responseReady||stored.providerAttemptReserved)throw new AIRecommendationReservationError("Existing owner grant cannot dispatch");
        reservations[c.id]={...stored,providerAttemptReserved:true,providerReservationMicrousd:5000};
        tx.set(refs.usage,{...value,reservations,updatedAt:FieldValue.serverTimestamp()});
        tx.set(lifetime,{grantHash:state.grantHash,attempts:state.attempts+1,reservedMicrousd:state.reservedMicrousd+5000,inflight:c.id,updatedAt:FieldValue.serverTimestamp()});
      });
    },
    async finishProfileChatOwnerAcceptance({uid,requestId},grant) {
      if(uid!==grant.ownerUid)throw new AIRecommendationReservationError("Owner mismatch");
      const c=receipt({uid,requestId,requestHash:"0".repeat(64)}),ref=getFirestore().collection(AI_DAILY_USAGE_COLLECTION).doc(ownerAcceptanceDocument(grant));
      await getFirestore().runTransaction(async tx=>{const doc=await tx.get(ref),value=doc.exists?doc.data():undefined;ownerAcceptanceState(grant,value);
        if(value?.inflight!==c.id)throw new AIRecommendationReservationError("Owner inflight identity mismatch");
        tx.set(ref,{...value,inflight:null,updatedAt:FieldValue.serverTimestamp()});});
    },
    async getProfileChatProviderAccess(uid,policy) {
      const dayKey=utcDayKey(now()),db=getFirestore(),refs=references(db,quotaIdentity({uid}),dayKey);
      const [owner,global]=await Promise.all([refs.usage.get(),db.collection(AI_DAILY_USAGE_COLLECTION).doc(`${dayKey}_profile-chat-provider`).get()]);
      const spend=providerUsage(owner.exists?owner.data().profileChatProviderSpend:undefined),shared=providerUsage(global.exists?global.data():undefined);
      return {available:providerCount(spend.attempts)<policy.userDailyAttempts && providerCount(spend.reservedMicrousd)+policy.reservationMicrousd<=policy.userDailyMicrousd && providerCount(shared.reservedMicrousd)+policy.reservationMicrousd<=policy.globalDailyMicrousd};
    },
    async reserveProfileChatProviderSpend({uid,requestId}, policy) {
      const c=receipt({uid,requestId,requestHash:"0".repeat(64)}),dayKey=utcDayKey(now());
      if(c.dayKey!==dayKey || !policy || ![policy.reservationMicrousd,policy.userDailyMicrousd,policy.globalDailyMicrousd,policy.userDailyAttempts].every(v=>Number.isSafeInteger(v)&&v>0))throw new AIRecommendationReservationError("Provider policy unavailable");
      const db=getFirestore(),refs=references(db,quotaIdentity({uid}),dayKey),global=db.collection(AI_DAILY_USAGE_COLLECTION).doc(`${dayKey}_profile-chat-provider`);
      return db.runTransaction(async tx=>{
        const owner=await tx.get(refs.usage),service=await tx.get(global),value=owner.exists?owner.data():{},shared=service.exists?service.data():{};
        const reservations=normalizeReservations(value.reservations,now()),stored=reservations[c.id],spend=providerUsage(value.profileChatProviderSpend),globalSpend=providerUsage(service.exists?shared:undefined);
        if(!stored || stored.feature!=="profile-chat" || stored.state!=="pending" || stored.responseReady || stored.providerAttemptReserved)throw new AIRecommendationReservationError("Provider dispatch is not authorized by an active unused receipt");
        const attempts=spend.attempts,userReserved=spend.reservedMicrousd,globalReserved=globalSpend.reservedMicrousd;
        if(attempts>=policy.userDailyAttempts || userReserved+policy.reservationMicrousd>policy.userDailyMicrousd || globalReserved+policy.reservationMicrousd>policy.globalDailyMicrousd)throw new AIRecommendationReservationError("Provider reservation budget exhausted");
        reservations[c.id]={...stored,providerAttemptReserved:true,providerReservationMicrousd:policy.reservationMicrousd};
        tx.set(refs.usage,{...value,reservations,profileChatProviderSpend:{attempts:attempts+1,reservedMicrousd:userReserved+policy.reservationMicrousd},updatedAt:FieldValue.serverTimestamp()});
        tx.set(global,{utcDate:dayKey,feature:"profile-chat-provider",reservedMicrousd:globalReserved+policy.reservationMicrousd,attempts:globalSpend.attempts+1,updatedAt:FieldValue.serverTimestamp()});
      });
    },

    // Same durable reservation lifecycle for in-process and trusted remote work.
    // The bridge receives only a request digest until a validated reply exists.
    async startResponse(entry) {
      let c;
      try {
        c = receipt(entry);
        const prior = await c.transaction(({ tx, value, plan, reservations, stored }) => {
          if (stored) { c.assertStored(stored); return stored; }
          if (c.dayKey !== utcDayKey(now())) throw receiptError(409, "chat_day_changed", "Credits have reset. Refresh before sending a new question.");
          const access = safeAccess(plan, value, c.dayKey, now());
          if (c.mode === "deep" && plan !== "premium") throw new AIRecommendationDeepAccessError(access);
          if (!access.remaining) throw new AIRecommendationQuotaExceededError(access);
          if (c.mode === "deep" && !access.deep.remaining) throw new AIRecommendationDeepQuotaExceededError(access);
          reservations[c.id] = { feature:c.feature,mode:c.mode,state:"pending",requestHash:c.requestHash,token:c.token,expiresAtMillis:Number.MAX_SAFE_INTEGER };
          c.save(tx,value,plan,reservations); return null;
        });
        if (!prior) return {status:200,body:{phase:"execute",lease:{id:c.id,dayKey:c.dayKey,token:c.token},sharedCredits:await manager.getAccess(c.identity)}};
        if (prior.state === "pending" && !prior.responseReady) return {status:409,body:{code:"chat_outcome_pending",error:"This message is processing or awaiting recovery. It will not be generated again."}};
        if (["completed","failed"].includes(prior.state)) return c.wrap(prior.response,true);
        return manager.finishResponse(entry,{id:c.id,dayKey:c.dayKey,token:prior.token},prior.response,true);
      } catch(error) { return receiptFailure(error,c?.recommendation); }
    },

    async finishResponse(entry, lease, result, replayed = false) {
      let c;
      try {
        c = receipt(entry);
        if (!lease || lease.id !== c.id || lease.dayKey !== c.dayKey || typeof lease.token !== "string") throw receiptError(409,"chat_request_conflict","This message lease does not match.");
        const stored = await c.transaction(({tx,value,plan,reservations,stored}) => {
          c.assertStored(stored);
          if (stored.token !== lease.token) throw receiptError(409,"chat_request_conflict","This message lease does not match.");
          if (stored.responseReady || ["completed","failed"].includes(stored.state)) return stored;
          const usable = result?.status === 200 && (c.recommendation ? Array.isArray(result.body?.recommended_methods) && result.body.recommended_methods.length > 0 : typeof result.body?.text === "string" && result.body.text.trim() && result.body.text.length <= 5000) && Buffer.byteLength(JSON.stringify(result.body)) <= 32000;
          const response = usable ? JSON.parse(JSON.stringify(result)) : {status:Number.isInteger(result?.status) && result.status >= 400 && result.status < 600 ? result.status : 503,
            body:{code:typeof result?.body?.code === "string" ? result.body.code : "chat_unavailable",error:"No usable reply was confirmed. No AI credit was used."}};
          // Save the response before charging. Failed results release the held
          // credit by retaining a terminal failure receipt, never by inference.
          const saved = {...stored,state:usable?"pending":"failed",...(usable?{responseReady:true}:{}),response};
          reservations[c.id]=saved;c.save(tx,value,plan,reservations);return saved;
        });
        if (!["failed","completed"].includes(stored.state)) await manager.finalize(c.identity,{id:c.id,dayKey:c.dayKey});
        return c.wrap(stored.response,replayed || stored.state === "completed");
      } catch(error) { return receiptFailure(error,c?.recommendation); }
    },

    async runChat(entry, operation) {
      const started=await manager.startResponse(entry);
      if (started.status !== 200 || started.body.phase !== "execute" || !started.body.lease) return started;
      let result;
      try { result=await operation(); } catch { result={status:503,body:{code:"chat_unavailable"}}; }
      return manager.finishResponse(entry,started.body.lease,result);
    },

    async runRecommendation(entry, operation) {
      return manager.runChat({ ...entry, feature: "recommendation", request: { body: entry.request, mode: entry.mode ?? "standard" } }, operation);
    },

    async consume(rawIdentity, mode = "standard") {
      const reservation = await manager.reserve(
        rawIdentity,
        { mode }
      );

      try {
        return await manager.finalize(
          rawIdentity,
          reservation
        );
      } catch (error) {
        await manager.release(
          rawIdentity,
          reservation
        );
        throw error;
      }
    }
  };

  return manager;
}

export function createSharedProfileChatQuota({ manager, namespace, preview = false }) {
  const assertIdentity = identity => {
    if (!identity?.uid || namespace && identity.namespace !== namespace) throw new AIRecommendationReservationError("The shared AI credit authority does not match this authentication environment");
  };
  return {
    accounting: "shared-ai-credit",
    async status(identity) { try { assertIdentity(identity); return await manager.getAccess({ uid: identity.uid }); } catch (error) { if (preview) return null; throw error; } },
    async run(entry, operation) {
      if (preview) {
        const result = await operation();
        return { ...result, body: { ...result.body, previewCreditCost: 0, sharedCredits: await this.status(entry) } };
      }
      try { assertIdentity(entry); } catch { return { status: 503, body: { code: "shared_ai_credits_unavailable", error: "Shared AI credits are unavailable in this authentication environment." } }; }
      return manager.runChat({ ...entry, request: { body: entry.request, loadedHistory: entry.loadedHistory ?? null } }, operation);
    }
  };
}
