import { expect, it, vi } from "vitest";
import { createFirebaseProfileChatReader, createProfileChatService, educationalProfileInstructions } from "../profileChat.js";
import { profileChatMethodContext, profileChatRecordLabels, profileSessionHref } from "../dist-backend/profileChatHistory.js";
import { prepareLocalRecordContext } from "../scripts/profile-chat-records.mjs";
const metadata = [{ methodId: "abbreviation", phase: "lab", context: { subject: "Economics 9708 AS", topic: "1.5 Production possibility curves",
  exerciseTopic: "ec9708-1_5-2026-v2-pilot-1-lab-abbreviation-mapped1", contentSetId: "ec9708-1_5-2026-v2-pilot-1-lab-pool", contentVersion: "2026-v2-pilot-1" } }];
const when = "2026-11-02T12:00:00.000Z";
it("requests concise structured answers without weakening evidence or numerical qualifications",()=>{
  const instructions=educationalProfileInstructions({status:"available",qualifiedPillars:"not-authorized"});
  expect(instructions).toContain("40–80 words");expect(instructions).toContain("not a rigid limit");
  expect(instructions).toContain("selective **bold**");expect(instructions).toContain("never force a table");
  expect(instructions).toContain("separate recorded observations from interpretation");expect(instructions).toContain("practical next step");
  expect(instructions).toContain("never derive counts from a percentage");expect(instructions).toContain("not a controlled comparison");
});
const payload = (id, date, verificationCounts = false) => ({ schemaVersion: 1, mode: "manual", sessionId: id, completedAt: date, metadata,
  methodLab: { experiments: [{ method: "abbreviation", score: 1, correct: 4, total: 4, confidence: 4, ease: 3, willingnessToUse: 5 }] },
  methodMatch: { methods: [{ method: "abbreviation", verificationScore: 1, ...(verificationCounts ? { correct: 4, total: 4 } : {}), confidence: 2 }] }, reflection: { reflectionText: "PRIVATE_DO_NOT_SEND" } });
async function summary({ ratings = false, verificationCounts = false, withBaseline = false } = {}) {
  const manual = ["session-new", "session-old"].map((id, i) => {
    const p = payload(id, i ? "2026-11-01T12:00:00.000Z" : when, verificationCounts);
    return { id, data: () => ({ kind: "legacy-manual", schemaVersion: 1, sessionId: id, completedAt: p.completedAt, payloadJSON: JSON.stringify(p) }) };
  });
  const root = { get: async () => ({ exists: true, data: () => ({ learningProfile: { methodEvidence: [{ method: "abbreviation", labScore: .75 }] } }) }), collection: name => {
    const q = { orderBy: () => q, limit: () => q, get: async () => ({ docs: name === "manualTrainingSessions" ? manual : [{ id: "assessment-new", data: () => ({ ...payload("actual-auto-session", "2026-11-03T12:00:00.000Z"), status: "completed",
      ...(withBaseline ? { baseline: { memory: { score: 1, correct: 2, total: 2 }, understanding: { score: .5, correct: 1, total: 2 } } } : {}) }) }] }) }; return q;
  } };
  const read = createFirebaseProfileChatReader({ getFirestore: () => ({ collection: () => ({ doc: () => root }) }), includeProvenance: true, includeRatings: ratings,
    methodContextFor: profileChatMethodContext, contextFor: profileChatRecordLabels, sessionHref: profileSessionHref });
  const result = await read("owner");
  return { ...result, state: { ...result.state, qualifiedPillars: "not-authorized", suggestions: [{ name: "Active Recall", sourceKind: "edulience-suggestion", source: "Previous Edulience Suggestion; advice, not assessment" }] } };
}
async function answer(text, { question = "Show my latest Individual Training", counts = false, ratings = false } = {}) {
  const full = await summary({ verificationCounts: counts, ratings });
  const create = vi.fn(({ input }) => {
    const profile = JSON.parse(input).SERVER_PROFILE;
    return { withResponse: async () => ({ data: { model: "gpt-6-luna", output_text: JSON.stringify({ answer: text, supported: true, answerKind: "profile-evidence", factIds: profile.facts.map(f => f.id) }) } }) };
  });
  const service = createProfileChatService({ client: { responses: { create } }, readProfile: async () => full, model: "gpt-6-luna", enabled: true, conversationMode: "educational", selectProfileContext: prepareLocalRecordContext });
  return { result: await service.answer("owner", { question, messages: [] }), create };
}
it("preserves canonical method, source, actual session, recorded topic/date and phase counts in model input and returned citations", async () => {
  const { result, create } = await answer("- **ABBREVIATION!** · Individual Training · November 2, 2026\n- Lab: 100% (4/4).\n- Verification: 100%; question counts not recorded.");
  expect(result.status).toBe(200);
  const facts = JSON.parse(create.mock.calls[0][0].input).SERVER_PROFILE.facts;
  expect(facts).toHaveLength(2);
  expect(facts[0]).toMatchObject({ checkpoint: "manual:session-new", date: when, correct: 4, total: 4, value: 1,
    provenance: { kind: "individual-training", sessionId: "session-new", recordId: "session-new", methodId: "abbreviation", methodName: "ABBREVIATION!", subject: "Economics 9708 AS", topic: "1.5 Production possibility curves", phase: "Lab" },
    href: "#/training/profile?session=manual%3Asession-new" });
  expect(facts[1]).toMatchObject({ correct: null, total: null, provenance: { phase: "Verification" } });
  expect(result.body.facts).toEqual(facts); expect(JSON.stringify(facts)).not.toContain("PRIVATE_DO_NOT_SEND");
});
it("keeps different sessions of the same method separate and enforces explicit source selection even for a conflicting checkpoint", async () => {
  const full = await summary();
  const individual = prepareLocalRecordContext(full, "Show my Individual Training results");
  expect(new Set(individual.facts.map(f => f.checkpoint))).toEqual(new Set(["manual:session-new", "manual:session-old"]));
  expect(individual.facts.every(f => f.provenance.kind === "individual-training")).toBe(true);
  expect(prepareLocalRecordContext(full, "Individual Training only: was a Baseline recorded?").facts.every(f => f.provenance.kind === "individual-training")).toBe(true);
  const testMe = prepareLocalRecordContext(full, "Show my latest Test Me assessment");
  expect(testMe.facts.every(f => f.checkpoint === "assessment:assessment-new")).toBe(true);
  expect(testMe.facts[0].provenance.sessionId).toBe("actual-auto-session");
  expect(prepareLocalRecordContext(full, "Individual Training only", { checkpoint: "assessment:assessment-new" }).facts).toEqual([]);
  const comparison = prepareLocalRecordContext(full, "Compare my latest Individual Training and Test Me");
  expect(new Set(comparison.facts.map(f => f.provenance.kind))).toEqual(new Set(["test-me", "individual-training"]));
  expect(comparison.facts).toHaveLength(4);
});
it.each(["Lab: 4/4; Verification: 4/4.", "Verification: 4 out of 4.", "Verification4/4.", "Verification: four correct answers out of four.", "| Method | Lab | Verification |\n| --- | --- | --- |\n| ABBREVIATION! | 4/4 | 4/4 |"])("rejects unsupported Verification counts borrowed from Lab: %s", async text => {
  expect((await answer(text)).result.status).toBe(503);
});
it("permits Verification counts only when that phase actually records them", async () => {
  expect((await answer("Lab: 4/4; Verification: 4/4.", { counts: true })).result.status).toBe(200);
});
it("preserves actual saved Baseline task counts without deriving them from a snapshot percentage", async () => {
  const selected = prepareLocalRecordContext(await summary({ withBaseline: true }), "Show latest Test Me Baseline");
  const baseline = selected.facts.find(f => f.label.startsWith("Memory Baseline"));
  expect(baseline).toMatchObject({ value: 1, correct: 2, total: 2, checkpoint: "assessment:assessment-new", provenance: { kind: "test-me", phase: "Baseline" } });
});
it("separates qualified evidence, saved suggestions, and personal ratings without exposing private reflections", async () => {
  const full = await summary({ ratings: true });
  const ratings = prepareLocalRecordContext(full, "My latest Individual Training personal ratings?");
  expect(ratings.facts).toHaveLength(4); expect(ratings.facts.every(f => f.unit === "rating" && f.provenance.kind === "personal-rating")).toBe(true);
  expect(ratings.state.sourceAvailability.privateReflections).toBe("withheld");
  expect(JSON.stringify(ratings)).not.toContain("PRIVATE_DO_NOT_SEND");
  const qualified = prepareLocalRecordContext(full, "Show qualified six-pillar evidence");
  expect(qualified.facts).toEqual([]); expect(qualified.state.qualifiedPillars).toBe("not-authorized");
  const advice = prepareLocalRecordContext(full, "Show previous Edulience Suggestions");
  expect(advice.facts).toEqual([]); expect(advice.state.suggestions[0].sourceKind).toBe("edulience-suggestion");
  expect((await answer("My confidence rating was 4/5.", { question: "My latest Individual Training personal ratings?", ratings: true })).result.status).toBe(200);
  expect((await answer("You answered 4/5 questions correctly.", { question: "My latest Individual Training personal ratings?", ratings: true })).result.status).toBe(503);
});
it("does not split a session's Lab and Verification when applying the fact limit", () => {
  const facts = Array.from({ length: 9 }, (_, i) => ["Lab", "Verification"].map(phase => ({ id: `manual:${i}:abbreviation:${phase}`, checkpoint: `manual:${i}`, label: `Abbreviation ${phase}`, date: null, value: 1, unit: "ratio", source: "individual practice" }))).flat();
  const selected = prepareLocalRecordContext({ facts, limitations: [], state: {} }, "Show Individual Training");
  expect(selected.facts).toHaveLength(12); expect(selected.state.retrieval.truncated).toBe(true);
  for (const key of new Set(selected.facts.map(f => f.checkpoint))) expect(selected.facts.filter(f => f.checkpoint === key)).toHaveLength(2);
});
