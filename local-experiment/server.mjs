// Isolated loopback synthetic rehearsal. No Firebase, billing, AI or Training API.
import express from "express";
import { randomBytes, randomInt, randomUUID, createHash, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, open, rename } from "node:fs/promises";
import path from "node:path";
const DAY = 86400000, digest = value => createHash("sha256").update(value).digest("hex");
export const RESEARCH_COOKIE = "edulience_private_synthetic_research";
export const SYNTHETIC_PASSWORD = "local-rehearsal-only";
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const shuffle = values => { for (let i = values.length - 1; i > 0; i--) { const j = randomInt(i + 1); [values[i], values[j]] = [values[j], values[i]]; } return values; };
export async function createResearchStore(directory, { now = Date.now } = {}) {
  await mkdir(directory, { recursive: true });
  const filename = path.join(directory, "synthetic-research-v1.json");
  try {
    const file = await open(filename, "wx", 0o600);
    try { await file.writeFile(JSON.stringify({ schemaVersion: 1, syntheticOnly: true, start: now(), offset: 0, sessions: {}, participants: {}, decks: {}, rewards: { cashAmount: null, partialCompensation: "OWNER_DECISION_REQUIRED", premiumMonths: 3, actualFulfillmentEnabled: false } })); await file.sync(); } finally { await file.close(); }
  } catch (error) { if (error.code !== "EEXIST") throw error; }
  let tail = Promise.resolve();
  return { run(operation) {
    const work = tail.then(async () => {
      const state = JSON.parse(await readFile(filename, "utf8"));
      if (state.schemaVersion !== 1 || state.syntheticOnly !== true) throw new Error("Unrecognized research state; no reset allowed");
      // New protocol has its own pinned epoch. Preserve all earlier rehearsal
      // participants, timestamps and receipts instead of reinterpreting them.
      const initialized = state.integratedStart === undefined;
      if (initialized) state.integratedStart = now() + state.offset;
      const result = await operation(state, { realNow: now(), time: now() + state.offset, day: Math.floor((now() + state.offset - state.integratedStart) / DAY) + 1 });
      if (result.write || initialized) {
        const temporary = path.join(directory, `.save-${randomUUID()}`), file = await open(temporary, "wx", 0o600);
        try { await file.writeFile(JSON.stringify(state)); await file.sync(); } finally { await file.close(); }
        await rename(temporary, filename);
      }
      return result.value;
    });
    tail = work.catch(() => {}); return work;
  } };
}
export function createResearchApp({ store, catalog, origin = "http://127.0.0.1:5185" }) {
  if (process.env.NODE_ENV === "production" || new URL(origin).hostname !== "127.0.0.1") throw new Error("Local synthetic experiment only");
  const curriculum = catalog.researchCatalog(), app = express();
  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store"); res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'self'; connect-src 'self' ws://127.0.0.1:5185; img-src 'self' data:; media-src 'self' blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src 'none'; form-action 'self'; base-uri 'none'");
    if (!["127.0.0.1", "::ffff:127.0.0.1", "::1"].includes(req.socket.remoteAddress) || req.headers.host !== new URL(origin).host || req.headers.origin && req.headers.origin !== origin)
      return res.status(403).json({ error: "Private loopback experiment only" });
    if (req.method === "POST" && req.headers.origin !== origin) return res.status(403).json({ error: "Same-origin request required" });
    next();
  });
  app.use(express.json({ limit: "48kb", strict: true }));
  const route = (method, url, fn) => app[method](url, (req, res) => { void store.run(async (state, clock) => {
    const token = /(?:^|;\s*)edulience_private_synthetic_research=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];
    const session = token ? state.sessions[digest(token)] : null;
    const validSession = session && clock.realNow < session.expiresAt ? session : null;
    const participant = validSession?.role === "participant" ? state.participants[validSession.uid] : null;
    const auth = () => { if (!validSession) fail(401, "Sign in to this synthetic experiment"); return validSession; };
    const researcher = () => { if (auth().role !== "researcher") fail(403, "Researcher fixture required"); };
    const student = () => { if (!participant || auth().role !== "participant") fail(403, "Participant fixture required"); return participant; };
    return fn({ req, res, state, clock, session: validSession, participant, auth, researcher, student });
  }).then(result => { if (!res.headersSent) res.json(result); }).catch(error => res.status(error.status ?? 503).json({ error: error.status ? error.message : "Research state unavailable; no data reset was performed" })); });
  const topicFor = id => curriculum.topics.find(t => t.id === id) ?? fail(400, "Unknown experiment topic");
  const grade = (topicId, questions, answers) => { try { return catalog.scoreResearchForm(topicId, questions, answers); } catch { fail(400, "Complete answers using the served candidate form"); } };
  const current = p => p.protocol === curriculum.protocolVersion;
  const complete = p => Boolean(p.baseline && curriculum.topics.every(t => p.topics[t.id]?.encounters.length === 2 && p.topics[t.id]?.immediate && p.topics[t.id]?.delayed));
  const restricted = p => Boolean(current(p) && p.enrolled && !p.withdrawn && !complete(p));
  const schedule = p => p.group ? catalog.researchSchedule(p.group) : [];
  const slotDone = (p, slot) => p.topics[slot.topicId]?.encounters.some(e => e.slot === slot.slot);
  const opportunities = (p, clock) => schedule(p).map(slot => ({ ...slot, completed: Boolean(slotDone(p, slot)),
    available: clock.day >= slot.opensDay && (clock.day <= slot.closesDay || clock.day === 14 && p.extensions?.includes(slot.slot)) && !slotDone(p, slot)
      && (p.topics[slot.topicId]?.encounters.length ?? 0) === slot.encounter - 1,
    missed: clock.day > slot.closesDay && !slotDone(p, slot) }));
  const publicParticipant = (p, analyst) => {
    const value = { ...p, receipts: undefined };
    return p.group === "B" && !analyst ? JSON.parse(JSON.stringify(value, (key, value) => ["task", "classificationVersion", "objectiveIds"].includes(key) ? undefined : value)) : value;
  };
  const view = (p, clock, analyst = false) => ({ ...publicParticipant(p, analyst), day: clock.day, now: clock.time,
    legacyProtocol: !current(p), enrolled: Boolean(p.enrolled), accessRestricted: restricted(p), complete: complete(p),
    recommendations: current(p) && p.group === "A" && !p.withdrawn ? curriculum.topics.map(t => ({ topicId: t.id, result: catalog.researchRecommendation(p.uid, t.id, p.observations) })) : [],
    schedule: opportunities(p, clock),
    missingData: curriculum.topics.flatMap(t => {
      const progress = p.topics[t.id];
      return [!progress || progress.encounters.length < 2 ? `${t.title}: study encounters incomplete` : null,
        !progress?.immediate ? `${t.title}: immediate check missing` : null, !progress?.delayed ? `${t.title}: delayed check missing` : null].filter(Boolean);
    }),
    rewardEligibility: p.withdrawn ? "withdrawal-partial-compensation-review-required" : complete(p) ? "full-completion-independent-of-scores" : "incomplete-partial-compensation-pending",
    retention: Object.entries(p.topics).flatMap(([topicId, progress]) => progress.immediate ? [{ topicId, opensAt: progress.immediate.at + 7 * DAY, targetAt: progress.immediate.at + 7 * DAY, closesAt: progress.immediate.at + 8 * DAY, completed: Boolean(progress.delayed) }] : []) });
  route("get", "/api/research/info", () => ({ value: { marker: curriculum.marker, syntheticOnly: true, realEnrollment: false, consent: "Simulation only; school/ethics/parental consent and student assent remain unapproved for real recruitment", assessmentReview: curriculum.assessmentReview,
    topics: curriculum.topics.map(t => ({ id: t.id, title: t.title })), rewards: "Full completion: 25,000 VND and three months Premium. Unique claim code; DM the owner privately to arrange school payment. Simulation only. Partial compensation and actual activation remain pending; scores and group do not determine rewards." } }));
  route("post", "/api/research/login", ({ req, res, state, clock }) => {
    const { alias, password } = req.body ?? {};
    if (Object.keys(req.body ?? {}).some(k => !["alias", "password"].includes(k)) || typeof alias !== "string" || !/^(?:synth-(?:0[1-9]|1[0-9]|2[0-4])|researcher)$/.test(alias) || typeof password !== "string" || password.length > 100 || !timingSafeEqual(Buffer.from(digest(password)), Buffer.from(digest(SYNTHETIC_PASSWORD)))) fail(401, "Use a designated synthetic fixture account only");
    const uid = alias === "researcher" ? alias : `${curriculum.protocolVersion}:${alias}`;
    if (alias !== "researcher" && !state.participants[uid]) state.participants[uid] = { uid, protocol: curriculum.protocolVersion, synthetic: true, enrolled: false, consent: false, baseline: null, group: null, topics: {}, observations: [], events: [], receipts: {}, withdrawn: false, reward: null };
    const token = randomBytes(32).toString("hex"); state.sessions[digest(token)] = { uid, role: alias === "researcher" ? "researcher" : "participant", expiresAt: clock.realNow + 8 * 3600000 };
    res.cookie(RESEARCH_COOKIE, token, { httpOnly: true, sameSite: "strict", path: "/", maxAge: 8 * 3600000 });
    return { write: true, value: { role: alias === "researcher" ? "researcher" : "participant", uid } };
  });
  route("post", "/api/research/logout", ({ req, res, state }) => {
    const token = /edulience_private_synthetic_research=([a-f0-9]{64})/.exec(req.headers.cookie ?? "")?.[1]; if (token) delete state.sessions[digest(token)];
    res.clearCookie(RESEARCH_COOKIE, { path: "/" }); return { write: true, value: { signedOut: true } };
  });
  route("get", "/api/research/me", ({ auth, student, session, clock }) => { auth(); return { value: session.role === "researcher" ? { role: "researcher", day: clock.day } : { role: "participant", participant: view(student(), clock) } }; });
  route("get", "/api/research/catalog", ({ student }) => { const p = student(); return { value: { marker: curriculum.marker, assessmentReview: curriculum.assessmentReview,
    topics: curriculum.topics.map(t => ({ id: t.id, title: t.title, ...(p.group === "A" && p.enrolled ? { methods: t.methods, objectives: t.objectives } : {}) })) } }; });
  // The isolated root never proxies ordinary production services. These guards
  // are checked server-side, including direct requests, not only disabled cards.
  route("get", "/api/research/access", ({ student }) => { const p = student(); return { value: { ordinaryTraining: !restricted(p), accountSettings: true, ownRecords: true, withdrawal: true } }; });
  for (const endpoint of ["/api/training/start", "/api/training/reserve", "/api/training/complete", "/api/recommend", "/api/suggestion", "/api/profile-chat/chat"]) route("post", endpoint, ({ student }) => {
    if (restricted(student())) fail(403, "Ordinary Training and AI guidance are restricted during this experiment");
    return { value: { restored: true, availableInNormalWebsite: true, writes: 0 } };
  });
  route("post", "/api/research/material", ({ student, req, clock }) => {
    const p = student(), { topicId } = req.body ?? {}, t = topicFor(topicId);
    if (!current(p) || p.withdrawn || !p.topics[t.id]?.active) fail(409, "Start the assigned encounter before opening material");
    const active = p.topics[t.id].active;
    active.materialServedAt ??= clock.time;
    active.materialDeliveries = (active.materialDeliveries ?? 0) + 1;
    active.lastMaterialServedAt = clock.time;
    active.servedObjectiveIds = t.passages.map(p => p.objectiveId);
    return { write: true, value: { passages: t.passages, ...(p.group === "A" ? { practice: t.practice, referenceSteps: t.referenceSteps } : {}), presentedAt: clock.time, sourceVersion: curriculum.protocolVersion } };
  });
  const checkAssessment = (p, clock, action, topicId) => {
    if (!current(p) || p.withdrawn || !p.enrolled) fail(409, "Active enrollment required");
    if (action === "baseline") { if (p.baseline || clock.day !== 1) fail(409, "Baseline is available before study on Day 1"); return curriculum.topics.flatMap(t => t.forms.initial); }
    const t = topicFor(topicId), progress = p.topics[t.id];
    if (action === "mini") {
      if (!progress?.active?.labCompleted) fail(409, "Finish the assigned study activity first");
      return t.forms.mini[progress.encounters.length];
    }
    if (!["immediate", "delayed"].includes(action) || progress?.encounters.length !== 2 || progress.active || progress[action]) fail(409, "Assessment is not available");
    if (action === "delayed" && (!progress.immediate || clock.time < progress.immediate.at + 7 * DAY)) fail(409, "Retention opens seven full days after the actual immediate check");
    return t.forms[action];
  };
  route("post", "/api/research/assessment", ({ student, req, clock }) => {
    const p = student(), questions = checkAssessment(p, clock, req.body?.action, req.body?.topicId);
    p.presentations ??= [];
    if (!p.presentations.some(e => e.action === req.body.action && e.topicId === (req.body.topicId ?? null) && JSON.stringify(e.questionIds) === JSON.stringify(questions.map(q => q.id))))
      p.presentations.push({ at: clock.time, action: req.body.action, topicId: req.body.topicId ?? null, questionIds: questions.map(q => q.id), meaning: "served-not-proof-of-attention" });
    return { write: true, value: { questions, review: curriculum.assessmentReview } };
  });
  route("get", "/api/research/dashboard", ({ researcher, state, clock }) => { researcher(); return { value: { day: clock.day, now: clock.time, rewards: { ...state.rewards, cashAmount: 25000 }, participants: Object.values(state.participants).map(p => view(p, clock, true)), assessmentReview: curriculum.assessmentReview } }; });
  route("post", "/api/research/clock", ({ researcher, req, state, clock }) => {
    researcher(); const { day, minute = 0 } = req.body ?? {};
    if (!Number.isInteger(day) || day < 1 || day > 30 || !Number.isInteger(minute) || minute < 0 || minute > 1439) fail(400, "Choose a synthetic day 1–30 and minute 0–1439");
    const requested = state.integratedStart + (day - 1) * DAY + minute * 60000;
    if (requested < clock.time - 1000) fail(409, "Test clock cannot go backwards or rewrite timestamps");
    state.offset = requested - clock.realNow;
    for (const p of Object.values(state.participants).filter(current)) {
      for (const slot of schedule(p)) if (day > slot.closesDay && !slotDone(p, slot) && !p.events.some(e => e.action === "missed-window" && e.slot === slot.slot))
        p.events.push({ id: randomUUID(), action: "missed-window", slot: slot.slot, topicId: slot.topicId, at: requested, closedDay: slot.closesDay });
    }
    return { write: true, value: { day, simulated: true } };
  });
  route("post", "/api/research/extension", ({ researcher, req, state, clock }) => {
    researcher(); const { uid, slot, reason } = req.body ?? {}, p = state.participants[uid];
    if (!p || !current(p) || p.withdrawn || clock.day > 14 || !Number.isInteger(slot) || slot < 1 || slot > 6 || slotDone(p, schedule(p).find(s => s.slot === slot) ?? {}) || typeof reason !== "string" || reason.trim().length < 10 || reason.length > 300 || p.extensions?.length) fail(400, "One documented Day-14 extension per fixture is permitted");
    p.extensions = [slot]; p.events.push({ id: randomUUID(), action: "extension-authorized", at: clock.time, slot, reason });
    return { write: true, value: { extendedToDay: 14 } };
  });
  route("post", "/api/research/event", ({ student, req, state, clock }) => {
    const p = student(), { requestId, action, topicId, answers, methodId, result, outsideStudy } = req.body ?? {};
    if (Object.keys(req.body ?? {}).some(k => !["requestId", "action", "topicId", "answers", "methodId", "result", "outsideStudy", "eligibility", "guardianConsent", "assent"].includes(k)) || typeof requestId !== "string" || !/^[a-zA-Z0-9-]{8,80}$/.test(requestId)) fail(400, "Valid idempotent request required");
    const requestHash = digest(JSON.stringify(req.body));
    if (p.receipts[requestId]) { if (p.receipts[requestId].requestHash !== requestHash) fail(409, "Request identity conflict"); return { value: p.receipts[requestId].response }; }
    if (p.withdrawn && action !== "withdraw") fail(409, "Participant has withdrawn");
    if (!current(p) && action !== "withdraw") fail(409, "Historical rehearsal is read-only; sign in to a current protocol fixture");
    const event = { id: randomUUID(), at: clock.time, day: clock.day, action, topicId: topicId ?? null };
    if (action === "consent") {
      if (p.baseline || req.body.eligibility !== true || req.body.guardianConsent !== true || req.body.assent !== true) fail(400, "Synthetic eligibility, consent and assent fixtures required"); p.consent = true;
    } else if (action === "enroll") {
      if (!p.consent || p.enrolled || clock.day !== 1) fail(409, "Consent and explicit Day-1 enrollment required");
      p.enrolled = true; p.enrolledAt = clock.time;
    } else if (action === "baseline") {
      checkAssessment(p, clock, "baseline");
      if (!p.consent || !answers || typeof answers !== "object") fail(409, "Complete consent and baseline before learning and allocation");
      const scored = curriculum.topics.flatMap(t => grade(t.id, t.forms.initial, Object.fromEntries(t.forms.initial.map(q => [q.id, answers[q.id]]))).map(o => ({ ...o, topicId: t.id, eventId: event.id, methodId: null })));
      if (Object.keys(answers).length !== scored.length) fail(400, "Unexpected baseline answer");
      p.observations.push(...scored); p.baseline = { at: clock.time, correct: scored.filter(o => o.correct).length, total: scored.length, review: curriculum.assessmentReview };
      const band = p.baseline.correct / p.baseline.total < .5 ? "lower" : "higher";
      const deck = `${curriculum.protocolVersion}:${band}`;
      if (!state.decks[deck]?.length) state.decks[deck] = shuffle(["A", "A", "B", "B"]);
      p.group = state.decks[deck].pop(); p.assignment = { band, at: clock.time, procedure: "concealed-crypto-shuffled-block-4-after-baseline", policy: curriculum.policy, protocol: curriculum.protocolVersion };
    } else if (action === "withdraw") { p.withdrawn = true;
    } else if (action === "claim-reward") {
      if (clock.day < 21 || !complete(p) || p.reward) fail(409, "Full participation and assessments are required; partial compensation is pending review");
      p.reward = { code: `SYNTHETIC-${randomBytes(12).toString("hex")}`, issuedAt: clock.time, cashAmountVND: 25000, premiumMonths: 3, cash: "not-paid", premium: "not-granted", eligibility: "full-completion", scoresUsed: false };
    } else {
      if (!p.baseline || !p.group) fail(409, "Baseline and allocation required before study");
      const t = topicFor(topicId), progress = p.topics[t.id] ??= { encounters: [], immediate: null, delayed: null };
      if (action === "start") {
        const available = opportunities(p, clock).find(s => s.topicId === t.id && s.available);
        if (!available || progress.active || progress.encounters.length >= 2 || Object.values(p.topics).some(v => v.active)) fail(409, "No assigned study opportunity available");
        if (curriculum.topics.some(t => p.topics[t.id]?.encounters.length === 2 && !p.topics[t.id]?.immediate)) fail(409, "Complete the immediate assessment before the next study encounter");
        const suggestion = p.group === "A" ? catalog.researchRecommendation(p.uid, t.id, p.observations) : null;
        const assigned = suggestion?.status === "recommended" ? suggestion.recommendation.methodId : null;
        const activity = p.group === "A" ? t.methods.find(m => m.methodId === assigned) : null;
        if (p.group === "A" && (!activity || methodId && methodId !== assigned) || p.group === "B" && methodId != null) fail(400, "Use the assigned activity; Group B has no Edulience method selection");
        progress.active = { id: event.id, slot: available.slot, startedAt: clock.time, methodId: assigned, assignedMethodId: assigned, contentSetId: activity?.contentSetId ?? null, encounter: progress.encounters.length + 1, labCompleted: false,
          suggestion, materialVersion: curriculum.protocolVersion, plannedObjectiveIds: t.passages.map(p => p.objectiveId), deviation: clock.day === 14 ? "documented-day-14-extension" : null };
      } else if (action === "reading-complete") {
        if (p.group !== "B" || !progress.active?.materialServedAt || progress.active.labCompleted) fail(409, "Independent reading activity required");
        progress.active.labCompleted = true; progress.active.readingCompletedAt = clock.time;
      } else if (action === "lab-complete") {
        if (p.group !== "A" || !progress.active?.materialServedAt || progress.active.labCompleted || !result || result.method !== progress.active.methodId || typeof result.score !== "number" || !Number.isFinite(result.score) || result.score < 0 || result.score > 1) fail(400, "Matching completed assigned Method Lab report required");
        progress.active.labCompleted = true; progress.active.labReportedAt = clock.time;
        progress.active.reportedMethodId = result.method;
        progress.active.labReport = { method: result.method, score: result.score, provenance: "client-reported-normal-lab-contract-not-accepted-evidence" };
      } else if (action === "mini") {
        if (!progress.active?.labCompleted || typeof outsideStudy !== "boolean") fail(409, "Finish the Lab and report outside study before mini-questions");
        const scored = grade(t.id, checkAssessment(p, clock, "mini", t.id), answers).map(o => ({ ...o, topicId: t.id, eventId: event.id, methodId: progress.active.methodId }));
        p.observations.push(...scored);
        const active = progress.active, durationMs = clock.time - active.startedAt;
        progress.encounters.push({ ...active, completedAt: clock.time, durationMs, timeAllowanceMs: 30 * 60000, timeDeviation: Math.abs(durationMs - 30 * 60000) > 60000, outsideStudy, mini: scored });
        delete progress.active;
      } else if (action === "immediate" || action === "delayed") {
        checkAssessment(p, clock, action, t.id);
        if (action === "immediate" && clock.time - progress.encounters[1].completedAt > 3600000) event.deviation = "immediate-check-more-than-one-hour-after-study";
        if (action === "delayed" && clock.time > progress.immediate.at + 8 * DAY) event.deviation = "later-than-seven-to-eight-day-window";
        const scored = grade(t.id, t.forms[action], answers).map(o => ({ ...o, topicId: t.id, eventId: event.id, methodId: null }));
        progress[action] = { at: clock.time, observations: scored, review: curriculum.assessmentReview, validForGainClaims: false, deviation: event.deviation ?? null };
        p.observations.push(...scored);
      } else if (action === "decline") { if (!progress.active) fail(409, "No active activity"); progress.declined ??= []; progress.declined.push({ ...progress.active, declinedAt: clock.time }); delete progress.active;
      } else fail(400, "Unknown research action");
    }
    p.events.push(event);
    const response = { eventId: event.id, participant: view(p, clock), syntheticOnly: true, normalTrainingWrites: 0 };
    p.receipts[requestId] = { requestHash, response }; return { write: true, value: response };
  });
  route("post", "/api/research/reward-confirm", ({ researcher, req, state, clock }) => {
    researcher(); const { uid, code } = req.body ?? {}, p = state.participants[uid];
    if (!p?.reward || p.reward.code !== code || p.withdrawn || !complete(p) || clock.day < 21) fail(409, "Eligible synthetic claim required");
    p.reward.cash = "simulated-manual-confirmation"; p.reward.premium = "simulated-three-months-no-billing-call";
    return { write: true, value: { simulated: true, paid: false, premiumGranted: false } };
  });
  app.use("/api/research", (_req, res) => res.status(404).json({ error: "Unknown private research endpoint" }));
  app.use("/api", (_req, res) => res.status(404).json({ error: "Ordinary services are not proxied by this private experiment" }));
  app.use((error, _req, res, _next) => res.status(error.type === "entity.too.large" ? 413 : 400).json({ error: "Invalid research request" }));
  return app;
}
