// Genuine demo Auth + Firestore + protected acceptance + worker/publication +
// generation reader + real React component. DOM assertions are NOT visual QA.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithCustomToken, signOut } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, terminate } from "firebase/firestore";
import { JSDOM } from "jsdom";

assert.equal(process.env.NODE_ENV, "test"); assert.equal(process.env.FIREBASE_PROJECT_ID, "demo-edulience-phase2a");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:18787"); assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
for (const flag of ["TRAINING_JOURNAL_STAGE2", "TRAINING_AUTHORITY_STAGE4A", "TRAINING_BOOTSTRAP_STAGE4B1", "TRAINING_ORIGIN_STAGE4B2",
  "TRAINING_SEAL_STAGE4D", "TRAINING_PROTECTED_STAGE4E", "TRAINING_SHADOW_STAGE3A", "TRAINING_PUBLICATION_STAGE3B"]) process.env[flag] = "emulator-only";
process.env.TRAINING_PUBLICATION_STAGE4G = "synthetic-emulator-only";
const compiled = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: [
  'export * from "./backend/scalability/syntheticPublicationApp";', 'export * from "./backend/scalability/syntheticPublication";',
  'export * from "./backend/scalability/origin";', 'export * from "./backend/scalability/bootstrapTransport";',
  'export * from "./backend/scalability/authority";', 'export * from "./src/services/syntheticPublishedProfile";',
  'export * from "./src/quiz/economics9708/studyRecommendations";', 'export * from "./src/quiz/economics9708/pillarProgress";',
  'export * from "./src/quiz/economics9708/learningIntelligencePolicy";', 'export * from "./src/quiz/economics9708/learningPillars";',
  'export * from "./src/quiz/economics9708/recommendationFollowThrough";',
  'export {createTrainingDraft} from "./src/quiz/trainingProgress";',
  'export {completionFromDraft} from "./src/services/trainingCompletion";',
  'export {resolveEconomicsAssessment} from "./src/quiz/economics9708/assessmentEvidence";',
  'export {BASELINE_ANSWER_SLOTS, trainingAnswerBindings} from "./src/quiz/trainingDraftValidation";',
  'export * from "./test-support/economicsEvidenceFixtures";', 'export * from "./src/services/individualStudyHandoff";',
  'export {default as Strategy} from "./src/components/YourStudyStrategy";',
  'export {default as IndividualGuidance} from "./src/components/IndividualStudyGuidance";'
].join("\n") }, bundle: true, packages: "external", platform: "node", target: "node24", format: "esm", jsx: "automatic", write: false,
  // Only Vite asset discovery is stubbed in Node. No teaching image is rendered
  // by this strategy component; this does not constitute diagram/browser QA.
  banner: { js: "import.meta.glob = () => ({});" },
  loader: { ".scss": "empty" }, define: { "import.meta.env": "globalThis.__PILLAR_TEST_ENV" },
  plugins: [{ name: "actual-demo-auth-for-profile", setup(b) {
    b.onResolve({ filter: /(^|\/)firebase$/ }, () => ({ path: "demo-client", namespace: "learning-intelligence-test" }));
    b.onLoad({ filter: /.*/, namespace: "learning-intelligence-test" }, () => ({ contents: 'export const auth=globalThis.__PILLAR_TEST_AUTH, db=globalThis.__PILLAR_TEST_DB, functions=null; export default auth.app;', loader: "js" }));
  } }] });
await mkdir("dist-stage2", { recursive: true }); await writeFile("dist-stage2/learning-intelligence-api.mjs", compiled.outputFiles[0].text);
const browserApp = initializeApp({ projectId: "demo-edulience-phase2a", apiKey: "demo-local-only", authDomain: "localhost" }, "pillar-real-auth-" + crypto.randomUUID());
const auth = getAuth(browserApp); connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
const browserDb = getFirestore(browserApp); connectFirestoreEmulator(browserDb, "127.0.0.1", 18787);
globalThis.__PILLAR_TEST_AUTH = auth;
globalThis.__PILLAR_TEST_DB = browserDb;
globalThis.__PILLAR_TEST_ENV = { DEV: true, PROD: false, VITE_LEARNING_INTELLIGENCE: "six-pillars-local", VITE_LEARNING_INTELLIGENCE_TRANSFER: "synthetic-nonresearch-only",
  VITE_TRAINING_COMPLETION_PHASE2B: "emulator-only", VITE_TRAINING_PROTECTED_STAGE4E: "emulator-only", VITE_TRAINING_COMPLETION_PROJECT_ID: "demo-edulience-phase2a",
  VITE_CUMULATIVE_PROFILE_PHASE2C: "emulator-only", VITE_CUMULATIVE_PROFILE_STAGE4G: "synthetic-emulator-only", VITE_API_BASE_URL: "http://127.0.0.1:18084" };
const api = await import("../dist-stage2/learning-intelligence-api.mjs");
const operator = api.createBootstrapTransport(), db = operator.getFirestore(), origin = api.createOriginPrototype(), authority = api.createAuthorityPrototype();
const publication = api.createSyntheticPublicationService(), app = api.createSyntheticPublicationApp({ enabled: true });
const server = app.app.listen(0, "127.0.0.1"); await once(server, "listening"); const base = `http://127.0.0.1:${server.address().port}`;
globalThis.__PILLAR_TEST_ENV.VITE_API_BASE_URL = base;
async function student() {
  const requestId = "pillar-e2e-" + crypto.randomUUID(), p = await origin.prepare({ requestId, identityForm: "ascii" });
  const response = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-pillar-only", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: p.customToken, returnSecureToken: true }) });
  assert.equal(response.status, 200); const token = (await response.json()).idToken;
  await origin.finalize(token, { requestId }); return { uid: p.uid, token, customToken: p.customToken, root: db.doc(`users/${p.uid}`) };
}
async function request(s, path, method = "GET", body) {
  const response = await fetch(base + path, { method, headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data;
}
const usage = async s => (await s.root.collection("trainingUsage").get()).docs.map(r => ({ id: r.id, data: r.data() }));
function completedDraft(uid, expected) {
  const draft = api.createTrainingDraft({ owner: { kind: "user", uid }, mode: expected.mode,
    selectedMethods: expected.selectedMethods, sessionId: expected.sessionId,
    economicsTopicId: expected.economicsResponses.topicId, economicsActivityVersion: "mapped-1" });
  draft.createdAt = expected.economicsResponses.sessionStartedAt;
  draft.phase = "final-save"; draft.section = 6;
  for (const name of ["methodIntroduction", "methodLab", "methodMatch", "reflection", "learningSituation", "baseline"])
    draft.completed[name] = expected[name] ?? null;
  draft.labContentSetIds = expected.economicsResponses.activities.filter(a => api.resolveEconomicsAssessment(a.contentSetId).phase === "lab").map(a => a.contentSetId);
  draft.matchContentSetIds = expected.economicsResponses.activities.filter(a => api.resolveEconomicsAssessment(a.contentSetId).phase === "match").map(a => a.contentSetId);
  draft.verificationMethodOrder = expected.methodMatch.methods.map(r => r.method);
  for (const activity of expected.economicsResponses.activities) {
    const form = api.resolveEconomicsAssessment(activity.contentSetId), baseline = !form.methodId;
    const scopeName = baseline ? "baseline" : `${form.phase}:${form.methodId}:${activity.contentSetId}`;
    const scope = draft.internalState[scopeName] ??= { slots: [], named: {} };
    const bindings = baseline ? [{ answerSlot: api.BASELINE_ANSWER_SLOTS[form.phase], role: "scored" }]
      : api.trainingAnswerBindings(form.methodId, form.phase);
    for (const response of activity.responses) {
      const binding = bindings.find(b => b.role === response.role);
      assert.ok(binding, "Actual renderer must have a saved-answer binding.");
      const q = [...form.scored, ...form.practice].find(q => q.id === response.questionId);
      (scope.slots[binding.answerSlot] ??= {})[q.id] = q.options[Number(response.answerOptionId.split(":option-")[1])];
      (scope.named["answer-option-orders"] ??= {})[q.id] = [...q.options];
    }
  }
  return draft;
}
async function accept(s, options, wrong = false) {
  const expected = api.economicsEvidenceFixture({ ...options, sessionId: "pillar-" + crypto.randomUUID(),
    ...(wrong ? { incorrectLabQuestions: ["ec9708-1.5-lab-1-v1"] } : {}) });
  // Synthetic answers occupy the same saved slots as actual Training renderers.
  // Use the real frontend collector, not a hand-authored completion wire payload.
  const input = api.completionFromDraft(completedDraft(s.uid, expected), expected.completedAt);
  assert.equal(input.economicsResponses.taskClassificationVersion, api.PILLAR_TAXONOMY_VERSION);
  assert.deepEqual(input.economicsResponses.activities, expected.economicsResponses.activities);
  assert.deepEqual(input.methodLab, expected.methodLab); assert.deepEqual(input.baseline, expected.baseline);
  await request(s, "/api/training/reserve", "POST", { sessionId: input.sessionId, mode: input.mode, methodIds: input.mode === "auto" ? [] : input.selectedMethods, timezone: "UTC" });
  const receipt = await request(s, "/api/development/training/complete-protected-v2", "POST", input);
  const quota = await usage(s);
  assert.deepEqual(await request(s, "/api/development/training/complete-protected-v2", "POST", input), receipt);
  assert.deepEqual(await usage(s), quota);
  const row = (await s.root.collection("learningEvidence").doc(receipt.evidenceId).get()).data();
  assert.equal(row.objectiveEvidence.taskClassificationVersion, api.PILLAR_TAXONOMY_VERSION);
  assert.equal(row.objectiveEvidence.activities[0].answers[0].task.version, api.PILLAR_TAXONOMY_VERSION);
  return { input, receipt };
}
async function published(s) {
  const aggregate = await publication.aggregate(s.token); assert.equal(aggregate.job.state, "ready"); const id = aggregate.handle.generationId;
  const quota = await usage(s), result = await publication.publish(s.token, id);
  assert.equal(result.authority, "NOT VERIFIED"); assert.deepEqual(await publication.publish(s.token, id), result); assert.deepEqual(await usage(s), quota);
  const read = api.createSyntheticPublishedProfileReader(path => request(s, "/api/development/profile/" + path), uid => assert.equal(auth.currentUser?.uid, uid), async () => []);
  return { id, view: await read(s.uid), read };
}
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://127.0.0.1:5174/#/training/profile" });
for (const key of ["window", "document", "HTMLElement", "Node", "MutationObserver"]) globalThis[key] = dom.window[key];
globalThis.localStorage = dom.window.localStorage;
await import("fake-indexeddb/auto");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let cleanup;
try {
  await test("six-pillar real Emulator pipeline and normal Profile/Training handoff, preserving old contracts", async () => {
    const s = await student(), other = await student(); await signInWithCustomToken(auth, s.customToken);
    const empty = api.recommendEconomicsStudy(s.uid, "2.2", [], { policy: api.freezeLearningPolicy(), source: "curriculum-only", objectiveId: "ec9708-objective-2.2.2" });
    assert.equal(empty.recommendation.methodId, "divide-steps"); assert.equal(empty.recommendation.intelligence.task.primary, "CALCULATE");
    const first = await accept(s, { topic: "1.5", methods: ["one-sentence"] });
    const changedRetry = structuredClone(first.input); delete changedRetry.economicsResponses.taskClassificationVersion;
    const rejectedRetry = await fetch(base + "/api/development/training/complete-protected-v2", { method: "POST",
      headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json" }, body: JSON.stringify(changedRetry) });
    assert.equal(rejectedRetry.status, 409); assert.equal((await s.root.collection("learningEvidence").get()).size, 1);
    const initial = await published(s);
    assert.equal(initial.view.strategyEvidence.rows.length, 1);
    const decision = { policy: api.freezeLearningPolicy(), source: "synthetic-published-generation", objectiveId: "ec9708-objective-2.5.1" };
    const transfer = api.recommendEconomicsStudy(s.uid, "2.5", initial.view.strategyEvidence.rows, decision);
    assert.equal(transfer.recommendation.methodId, "one-sentence"); assert.equal(transfer.recommendation.intelligence.crossTopic.changedMethod, true);
    assert.equal(transfer.recommendation.intelligence.comparativeSelection, "gated-no-reviewed-cross-topic-comparisons");
    const React = await import("react"), { MemoryRouter } = await import("react-router-dom"), ui = await import("@testing-library/react"); cleanup = ui.cleanup;
    const render = snapshot => React.createElement(MemoryRouter, null, React.createElement(api.Strategy, { ownerUid: auth.currentUser.uid, snapshot }));
    const page = ui.render(render(initial.view));
    ui.fireEvent.change(ui.screen.getByLabelText("Economics topic"), { target: { value: "2.5" } });
    assert.ok(ui.screen.getByText(/^This focus involves interpreting diagrams or results/));
    assert.ok(ui.screen.getByText("Synthetic preview only — not verified personal evidence."));
    const link = ui.screen.getByRole("link", { name: "Practise with 1 sentence" }), href = link.getAttribute("href");
    const beforeNavigate = await usage(s); ui.fireEvent.click(link);
    assert.equal(api.readIndividualStudyHandoff(auth.currentUser, new URL(href, base).search).methodId, "one-sentence");
    assert.deepEqual(await usage(s), beforeNavigate); cleanup();
    // Actual Training guidance re-fetches through the existing isolated reader,
    // verifies the current owner, and recomputes under the remembered policy.
    const onUse = [];
    ui.render(React.createElement(MemoryRouter, { initialEntries: [href] }, React.createElement(api.IndividualGuidance,
      { user: auth.currentUser, disabled: false, limit: 3, onUse: (...args) => onUse.push(args) })));
    const useSuggestion = await ui.screen.findByRole("button", { name: "Use suggested topic and method" }, { timeout: 20000 });
    assert.equal(onUse.length, 0); ui.fireEvent.click(useSuggestion);
    assert.deepEqual(onUse, [["2.5", "one-sentence"]]); assert.deepEqual(await usage(s), beforeNavigate); cleanup();
    const sessions = [first];
    for (const options of [
      { mode: "auto", topic: "1.5", methods: ["active-recall", "feynman", "cornell"] },
      { mode: "auto", topic: "2.2", methods: ["active-recall", "feynman", "cornell", "memory-palace"] }
    ]) sessions.push(await accept(s, options));
    sessions.push(await accept(s, { topic: "1.5", methods: ["one-sentence", "feynman", "cornell"] }, true));
    const final = await published(s);
    assert.notEqual(final.id, initial.id); assert.equal(final.view.history.length, 4);
    assert.equal(final.view.publication.acceptedSessions, 4); assert.equal(final.view.publication.pendingSessions, 0);
    assert.equal((await s.root.collection("learningEvidence").get()).size, 4);
    const quotaBeforeExcess = await usage(s);
    const excess = await fetch(base + "/api/training/reserve", { method: "POST", headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json" },
      body: JSON.stringify({ sessionId: "quota-pillar-" + crypto.randomUUID(), mode: "manual", methodIds: ["one-sentence"], timezone: "UTC" }) });
    assert.equal(excess.status, 403); assert.equal((await excess.json()).code, "training_quota_exceeded"); assert.deepEqual(await usage(s), quotaBeforeExcess);
    const progress = api.buildQualifiedPillarProgress(s.uid, final.view.strategyEvidence.rows);
    assert.equal(progress.pillars.reduce((n, p) => n + (p.total ?? 0), 0), progress.scoredResponseCount);
    for (const { input, receipt } of sessions) {
      const h = final.view.history.find(h => h.evidence.sessionId === input.sessionId);
      assert.equal(h.evidence.completedAt, input.completedAt);
      for (const lab of input.methodLab.experiments) assert.equal(h.evidence.observations.find(o => o.phase === "lab" && o.methodId === lab.method).performance.score, lab.score);
      assert.deepEqual(await request(s, "/api/development/training/complete-protected-v2", "POST", input), receipt);
    }
    const firstPage = await publication.history(s.token, final.id, 0, 2), second = await publication.history(s.token, final.id, firstPage.next, 2);
    assert.equal(firstPage.generationId, second.generationId); assert.equal(new Set([...firstPage.rows, ...second.rows].map(r => r.id)).size, 4);
    const conflict = api.recommendEconomicsStudy(s.uid, "2.5", final.view.strategyEvidence.rows, decision);
    assert.equal(conflict.recommendation.intelligence.crossTopic.influence, "none");
    assert.ok(conflict.recommendation.intelligence.crossTopic.reasons.includes("contradictory-related-performance-no-personal-winner"));
    const badReader = api.createSyntheticPublishedProfileReader(async path => {
      const result = await request(s, "/api/development/profile/" + path);
      if (path.startsWith("history") && result.rows?.length) result.rows[0].data.objectiveEvidence.activities[0].answers[0].task.primary = "INVALID";
      return result;
    }, uid => assert.equal(auth.currentUser.uid, uid), async () => []);
    await assert.rejects(badReader(s.uid));
    await assert.rejects(publication.history(other.token, final.id));
    await signInWithCustomToken(auth, other.customToken);
    await assert.rejects(final.read(s.uid));
    ui.render(render(final.view)); assert.equal(ui.screen.queryByRole("article", { name: "Suggested study method" }), null); cleanup();
    await signOut(auth);
    const current = await authority.read(s.token);
    await authority.transition(s.token, { uid: current.uid, lifecycleEpoch: current.lifecycleEpoch, writerProtocol: current.writerProtocol,
      namespaceVersion: current.namespaceVersion, fence: current.fence, revision: current.revision }, "deleting");
    await assert.rejects(publication.status(s.token));
    console.log(JSON.stringify({ learningIntelligence: "PASS", sessions: 4, automatic: "3/4", manual: "1/3", source: "real-demo-Auth-Firestore",
      relatedExploratoryChange: "feynman -> one-sentence", contradictoryEvidence: "no influence", originalScoresAndTimestamps: "preserved",
      duplicateAcceptanceAndPublication: "idempotent-no-extra-quota", visualQA: "NOT VERIFIED", productionAuthority: "NOT VERIFIED" }));
  });
  await test("a recommended future-topic method completes normally and new accepted evidence updates qualified progress", async () => {
    const s = await student(); await signInWithCustomToken(auth, s.customToken);
    await accept(s, { topic: "1.5", methods: ["one-sentence"] });
    const initial = await published(s), context = { policy: api.freezeLearningPolicy(), source: "synthetic-published-generation", objectiveId: "ec9708-objective-2.5.1" };
    const before = api.recommendEconomicsStudy(s.uid, "2.5", initial.view.strategyEvidence.rows, context);
    assert.equal(before.recommendation.methodId, "one-sentence");
    const displayTime = new Date().toISOString();
    const observation = api.observeStudyRecommendation(s.uid, "2.5", initial.view.strategyEvidence.rows, displayTime, initial.view.strategyEvidence.acceptanceHead, context);
    assert.ok(observation);
    // A real HTTP round trip separates the subsequent synthetic session start
    // from the local display observation. These remain reported study times,
    // not proof of student intent, independence or causal effectiveness.
    await request(s, "/api/development/profile/status");
    const startedAt = new Date().toISOString();
    await accept(s, { topic: "2.5", methods: [before.recommendation.methodId], startedAt, completedAt: startedAt });
    const after = await published(s), progress = api.buildQualifiedPillarProgress(s.uid, after.view.strategyEvidence.rows);
    assert.equal(after.view.history.length, 2);
    assert.equal(progress.objectives.find(o => o.objectiveId === "ec9708-objective-2.5.1").state, "DEMONSTRATED_PERFORMANCE");
    const follow = api.reassessStudyRecommendation(s.uid, observation, after.view.strategyEvidence.rows, after.view.strategyEvidence.acceptanceHead);
    assert.equal(follow.status, "evaluated"); assert.equal(follow.newPerformance, "recorded"); assert.equal(follow.targetAssessment, "recorded");
    assert.equal(follow.demonstratedImprovement, "not-established"); assert.equal(follow.causalMethodEffectiveness, "not-established");
    assert.equal(follow.updatedRecommendation.policyVersion, api.LEARNING_INTELLIGENCE_POLICY);
    assert.equal(progress.objectives.find(o => o.objectiveId === "ec9708-objective-2.5.1").mastery, "not-established");
    console.log(JSON.stringify({ followThrough: "PASS", path: "PPC accepted -> surplus task suggestion -> normal method completion -> accepted evidence -> refreshed progress",
      acceptedSessions: 2, policyFrozen: true, improvement: "not-established", methodCausation: "not-established" }));
  });
} finally {
  cleanup?.(); dom.window.close(); await signOut(auth); await terminate(browserDb); await deleteApp(browserApp);
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  await app.close(); await publication.close(); await authority.close(); await origin.close(); await operator.close();
  delete globalThis.__PILLAR_TEST_AUTH;
  delete globalThis.__PILLAR_TEST_DB; delete globalThis.__PILLAR_TEST_ENV;
}
