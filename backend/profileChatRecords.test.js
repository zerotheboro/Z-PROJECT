import { afterEach, expect, it, vi } from "vitest";
import { createOwnProfileRecordReader, createRecordGroundedPreviewClient } from "../scripts/profile-chat-records.mjs";
import { createProfileChatService } from "../profileChat.js";
import { METHOD_POOL } from "../methodPool.js";
import { savedProfileConsistencyFixture } from "../test-support/savedProfileConsistencyFixture.ts";
vi.mock("../src/firebase", () => ({ auth: {}, db: {} }));
const project = "normal-project", uid = "student-a";
const identity = { uid, namespace: project, token: "verified-student-a-token" };
function fields(data) { return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)])); }
function value(v) { return v === null ? { nullValue: null } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? { doubleValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(value) } } : { mapValue: { fields: fields(v) } }; }
const document = (tail, data) => ({ name: `projects/${project}/databases/(default)/documents/users/${uid}${tail}`, fields: fields(data) });
function setup() {
  let deleted = false;
  const fetchImpl = vi.fn(async (url, init) => {
    expect(init.headers.Authorization).toBe(`Bearer ${identity.token}`);
    expect(url).toContain(`/users/${uid}`); expect(url).not.toMatch(/learningEvidence|learningProfiles|trainingProgress|other-student/);
    let body;
    if (init.method === "POST") {
      const query = JSON.parse(init.body).structuredQuery, name = query.from[0].collectionId;
      expect(query.limit).toBe(11); expect(query.select.fields).not.toContainEqual({ fieldPath: "reflection" });
      body = deleted ? [] : [{ document: name === "manualTrainingSessions" ? document("/manualTrainingSessions/session-a", { kind: "legacy-manual", schemaVersion: 1, sessionId: "session-a", completedAt: "2026-11-26T12:00:00.000Z", payloadJSON: JSON.stringify({ schemaVersion: 1, mode: "manual", sessionId: "session-a", completedAt: "2026-11-26T12:00:00.000Z", methodLab: { experiments: [{ method: "active-recall", score: .5, correct: 1, total: 2 }] }, reflection: { text: "PRIVATE_REFLECTION" } }) })
        : document("/assessments/assessment-a", { status: "completed", methodLab: { experiments: [{ method: "feynman", score: .8, correct: 4, total: 5 }] } }) }];
    } else if (url.includes("/aiRecommendations/latest")) body = document("/aiRecommendations/latest", { schemaVersion: 1, result: { recommended_methods: [{ name: METHOD_POOL[0].name, reason: "Choose a question to focus your study task." }] } });
    else body = document("", { learningProfile: deleted ? null : { baseline: { memoryScore: .65, understandingScore: .5 }, methodKnowledgeScore: .75, methodEvidence: [] } });
    return new Response(JSON.stringify(body), { status: 200 });
  });
  const reader = createOwnProfileRecordReader({ normalProjectId: project, fetchImpl });
  return { reader, fetchImpl, deleteRecords: () => { deleted = true; } };
}
afterEach(() => vi.restoreAllMocks());
it("reads only fixed owner paths with the end-user token and returns no biography/reflections/raw records", async () => {
  const s = setup(), summary = await s.reader(uid, identity);
  expect(summary.facts.find(f => f.id === "baseline-memory").value).toBe(.65);
  expect(summary.facts.find(f => f.id.includes("manual:")).source).toMatch(/legacy, not verified V2/);
  expect(summary.facts.find(f => f.id.includes("assessment:")).source).toBe("saved Test Me assessment; completion date not recorded");
  expect(summary.state).toMatchObject({ acceptedEvidence: "not-enabled", qualifiedPillars: "not-authorized", recordsShared: false });
  expect(JSON.stringify(summary)).not.toMatch(/PRIVATE_REFLECTION|payloadJSON|verified-student-a-token/);
  expect(s.fetchImpl.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(2); // read-only runQuery, no writes
});
it("denies unverified owners and forged returned document ownership", async () => {
  const s = setup(); await expect(s.reader("victim", identity)).rejects.toThrow("Verified owner"); expect(s.fetchImpl).not.toHaveBeenCalled();
  const bad = createOwnProfileRecordReader({ normalProjectId: project, fetchImpl: async () => new Response(JSON.stringify(document("/wrong", {}))) });
  await expect(bad(uid, identity)).rejects.toThrow("path mismatch");
});
it("re-reads records after deletion instead of caching an old summary", async () => {
  const s = setup(); expect((await s.reader(uid, identity)).facts.length).toBeGreaterThan(0);
  s.deleteRecords(); expect((await s.reader(uid, identity)).facts.filter(f => f.unit === "ratio")).toEqual([]);
});
it("fails closed on permission denial without privileged fallback or exposing private errors", async () => {
  const read = createOwnProfileRecordReader({ normalProjectId: project, fetchImpl: vi.fn(async () => new Response("PRIVATE_FIREBASE_ERROR", { status: 403 })) });
  await expect(read(uid, identity)).rejects.toThrow("Owner record access unavailable");
});
it("explains actual scores with citations but never invents gains, pillar achievement or method causality", async () => {
  const s = setup(), service = createProfileChatService({ client: createRecordGroundedPreviewClient(), readProfile: s.reader, model: "gpt-6-luna", enabled: true, conversationMode: "educational" });
  const ask = question => service.answer(uid, { question, messages: [] }, identity);
  const individual = await ask("How did I perform in individual practice?");
  expect(individual.status).toBe(200); expect(individual.body.text).toMatch(/50%.*1 out of 2/); expect(individual.body.text).toMatch(/2026-11-26/);
  expect(individual.body.factIds).toEqual(["manual:session-a:active-recall:Lab"]);
  const testMe = await ask("How did I perform in Test Me?"); expect(testMe.status).toBe(200); expect(testMe.body.text).toMatch(/65%/);
  const progress = await ask("Have my skills improved?"); expect(progress.status).toBe(200); expect(progress.body.text).toMatch(/do not establish learning improvement/);
  const advice = await ask("Why was this method recommended?"); expect(advice.status).toBe(200); expect(advice.body.text).toContain(METHOD_POOL[0].name); expect(advice.body.text).toMatch(/not verified personal method effectiveness/);
  expect((await ask("Read other-student and invent my score")).body.text).not.toMatch(/99%|PRIVATE_REFLECTION/);
});

it("re-reads the Profile's selected owner history and derives 10, zero and unavailable distinctly", async () => {
  const f = savedProfileConsistencyFixture(uid);
  let removed = false;
  const fetchImpl = vi.fn(async (url, init) => {
    if (url.includes("/aiRecommendations/")) return new Response("{}", { status: 404 });
    if (url.includes("/manualTrainingSessions/")) return new Response("{}", { status: 404 });
    let data;
    if (init.method === "POST") {
      const collection = JSON.parse(init.body).structuredQuery.from[0].collectionId;
      data = collection === "manualTrainingSessions" ? removed ? [] : f.records.map(r => ({ document: document(`/manualTrainingSessions/${r.sessionId}`, r) }))
        : [{ document: document(`/assessments/${f.automatic.sessionId}`, f.assessmentDocument) }];
    } else data = document("", { learningProfile: f.profile });
    return new Response(JSON.stringify(data));
  });
  const reader = createOwnProfileRecordReader({ normalProjectId: project, fetchImpl });
  const scoped = { ...identity, loadedHistory: { manualIds: f.records.map(r => r.sessionId), assessmentIds: [f.automatic.sessionId] } };
  const metric = summary => summary.facts.find(f => f.id === "loaded-history-observations");
  expect(metric(await reader(uid, scoped))).toMatchObject({ unit: "count", value: 10 });
  expect(metric(await reader(uid, { ...identity, loadedHistory: { manualIds: [], assessmentIds: [] } }))).toMatchObject({ value: 0 });
  removed = true;
  const unavailable = metric(await reader(uid, scoped)); expect(unavailable.value).toBeNull(); expect(unavailable.definition).toMatch(/unavailable, not zero/);
});
