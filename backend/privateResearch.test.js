import { describe, it, expect } from "vitest";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createResearchApp, createResearchStore, SYNTHETIC_PASSWORD } from "../local-experiment/server.mjs";
import * as catalog from "../local-experiment/catalog.ts";
const answers = form => Object.fromEntries(form.map(q => [q.id, q.correct]));

describe("final isolated integrated-intervention protocol", () => {
  it("preserves earlier rehearsal participants, scores, timestamps and receipts across the new protocol epoch", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-research-replay-")), now = 1800000000000;
    const legacy = { uid:"synth-01",group:"B",baseline:{at:123,correct:2,total:9},topics:{},observations:[{questionId:"old-question",classificationVersion:"v1",correct:true}],events:[{at:456}],receipts:{old:{response:{score:.5}}} };
    await writeFile(path.join(directory,"synthetic-research-v1.json"), JSON.stringify({schemaVersion:1,syntheticOnly:true,start:now-21*86400000,offset:0,participants:{"synth-01":legacy},sessions:{},decks:{},rewards:{}}));
    const store = await createResearchStore(directory,{now:()=>now});
    const snapshot = await store.run((state,clock)=>({value:{legacy:state.participants["synth-01"],day:clock.day}}));
    expect(snapshot).toEqual({legacy,day:1});
    expect(JSON.parse(await readFile(path.join(directory,"synthetic-research-v1.json"),"utf8")).participants["synth-01"]).toEqual(legacy);
  });
  it("pins v3, six/seven-item baselines, separate practice and outcome forms, PED-only material and exact schedules", () => {
    const data = catalog.researchCatalog();
    expect(data.topics.map(t => t.id)).toEqual(["2.1", "2.4", "2.2"]);
    expect(data.policy.taxonomy).toBe("ec9708-task-classification-3-local-draft");
    expect(data.assessmentReview).toMatch(/^DRAFT/);
    for (const t of data.topics) {
      expect(t.methods.length).toBeGreaterThanOrEqual(3); expect(t.methods.length).toBeLessThanOrEqual(5);
      expect(t.forms.initial.length).toBeGreaterThanOrEqual(6); expect(t.forms.initial.length).toBeLessThanOrEqual(8);
      const questions = [...Object.values(t.forms).flat(2), ...t.practice];
      expect(new Set(questions.map(q => q.id)).size).toBe(questions.length);
      for (const q of questions) { expect(q.options).toHaveLength(4); expect(q.options.filter(o => o === q.correct)).toHaveLength(1); }
      for (const m of t.methods) expect(catalog.researchActivity(t.id, m.methodId).version).toBe(catalog.protocolVersion);
      expect(t.passages.length).toBeGreaterThan(0);
    }
    expect(catalog.researchSchedule("A").map(s => s.topicId)).toEqual(["2.1", "2.4", "2.2", "2.1", "2.4", "2.2"]);
    expect(catalog.researchSchedule("B").map(s => s.topicId)).toEqual(["2.1", "2.1", "2.4", "2.4", "2.2", "2.2"]);
    expect(catalog.researchSchedule("A").map(s => [s.opensDay, s.closesDay])).toEqual([[2,3],[4,5],[6,7],[8,9],[10,11],[12,13]]);
    expect(catalog.researchPassages("2.2").map(p => p.text).join(" ")).not.toMatch(/YED|XED/);
    expect(() => catalog.researchActivity("2.2", "strooper-effect")).toThrow();
  });
  it("prioritizes actual experimental mistakes deterministically without claiming accepted evidence or method effectiveness", () => {
    const q = catalog.candidateForms("2.2").initial[1];
    const observed = [{ questionId: q.id, topicId: "2.2", correct: false, eventId: "experimental-answer-1", methodId: null }];
    const rec = catalog.researchRecommendation("synth-01", "2.2", observed);
    expect(rec).toEqual(catalog.researchRecommendation("synth-01", "2.2", observed));
    expect(rec.status).toBe("recommended"); expect(rec.experimentalReferences).toEqual(["experimental-answer-1"]);
    expect(rec.personalMethodEffectiveness).toBe("not-established");
    expect(rec.recommendation.evidenceReferences).toEqual([]);
    expect(rec.recommendation.intelligence.context.source).toBe("curriculum-only");
    expect(catalog.researchRecommendation("synth-01", "2.2", [{ ...observed[0], correct: true }]).experimentalReferences).toEqual([]);
  });
  it("runs both synthetic arms through Day 21, server restrictions, overlap, missing/extended sessions, rewards and restart without normal writes", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-private-research-test-"));
    const start = Date.UTC(2026, 11, 4), now = () => start;
    const store = await createResearchStore(directory, { now });
    let app;
    const server = createServer((req, res) => app(req, res)); server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    app = createResearchApp({ store, catalog, origin: base });
    async function raw(tail, cookie = "", body) {
      const response = await fetch(`${base}${tail}`, { method: body === undefined ? "GET" : "POST", headers: { Origin: base, Cookie: cookie, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
    }
    const call = (tail, cookie, body) => raw(`/api/research/${tail}`, cookie, body);
    const event = (cookie, action, extra = {}, id = randomUUID()) => call("event", cookie, { requestId: id, action, ...extra });
    const all = catalog.researchCatalog(), byTopic = id => all.topics.find(t => t.id === id);
    const clock = async (day, minute = 0) => expect((await call("clock", researcher, { day, minute })).status).toBe(200);
    let researcher;
    try {
      expect((await call("me")).status).toBe(401);
      expect((await call("login", "", { alias: "real@example.com", password: SYNTHETIC_PASSWORD })).status).toBe(401);
      researcher = (await call("login", "", { alias: "researcher", password: SYNTHETIC_PASSWORD })).cookie;
      const cookies = [], assigned = [];
      for (const alias of ["synth-01", "synth-02", "synth-03", "synth-04"]) {
        const cookie = (await call("login", "", { alias, password: SYNTHETIC_PASSWORD })).cookie; cookies.push(cookie);
        expect((await call("access", cookie)).body.ordinaryTraining).toBe(true);
        expect((await event(cookie, "baseline", { answers: {} })).status).toBe(409);
        await event(cookie, "consent", { eligibility: true, guardianConsent: true, assent: true });
        expect((await event(cookie, "enroll")).status).toBe(200);
        expect((await call("access", cookie)).body.ordinaryTraining).toBe(false);
        expect((await raw("/api/training/reserve", cookie, {})).status).toBe(403);
        expect((await raw("/api/profile-chat/chat", cookie, {})).status).toBe(403);
        const baseline = await call("assessment", cookie, { action: "baseline" });
        expect(baseline.body.questions).toHaveLength(20);
        const id = randomUUID(), result = await event(cookie, "baseline", { answers: answers(baseline.body.questions) }, id);
        expect(result.status).toBe(200); assigned.push(result.body.participant.group);
        expect((await event(cookie, "baseline", { answers: answers(baseline.body.questions) }, id)).body).toEqual(result.body);
        expect((await event(cookie, "baseline", { answers: {} }, id)).status).toBe(409);
      }
      expect(assigned.filter(g => g === "A")).toHaveLength(2); expect(assigned.filter(g => g === "B")).toHaveLength(2);
      const a = cookies[assigned.indexOf("A")], b = cookies[assigned.indexOf("B")], missed = cookies[assigned.lastIndexOf("B")], late = cookies[assigned.lastIndexOf("A")];
      expect((await call("dashboard", b)).status).toBe(403);
      expect((await call("catalog", b)).body.topics.every(t => !t.methods && !t.forms && !t.passages && !t.objectives)).toBe(true);
      expect((await call("me", b)).body.participant.recommendations).toEqual([]);
      expect((await call("material", b, { topicId: "2.1" })).status).toBe(409);
      expect((await call("clock", a, { day: 2 })).status).toBe(403);
      for (let day = 2; day <= 21; day++) {
        await clock(day);
        if ([2,4,6,8,10,12].includes(day)) {
          for (const [cookie, group] of [[a,"A"],[b,"B"]]) {
            if (day === 10 && group === "B") continue;
            const slot = catalog.researchSchedule(group).find(s => s.opensDay === day), t = byTopic(slot.topicId);
            expect((await event(cookie, "start", { topicId: t.id, methodId: "unsupported" })).status).toBe(400);
            const started = await event(cookie, "start", { topicId: t.id }); expect(started.status).toBe(200);
            const active = started.body.participant.topics[t.id].active;
            expect(active.methodId === null).toBe(group === "B");
            if (group === "A") expect(t.methods.map(m => m.methodId)).toContain(active.methodId);
            const material = await call("material", cookie, { topicId: t.id }); expect(material.status).toBe(200);
            expect(material.body.passages).toEqual(t.passages);
            expect(Boolean(material.body.practice)).toBe(group === "A");
            expect((await call("assessment", cookie, { action: "mini", topicId: t.id })).status).toBe(409);
            if (group === "A") expect((await event(cookie, "lab-complete", { topicId: t.id, result: { method: active.methodId, score: .5 } })).status).toBe(200);
            else { expect((await event(cookie, "lab-complete", { topicId: t.id, result: { method: "active-recall", score: 1 } })).status).toBe(400); expect((await event(cookie, "reading-complete", { topicId: t.id })).status).toBe(200); }
          }
          await clock(day, 30);
          for (const [cookie, group] of [[a,"A"],[b,"B"]]) {
            if (day === 10 && group === "B") continue;
            const slot = catalog.researchSchedule(group).find(s => s.opensDay === day), t = byTopic(slot.topicId);
            const mini = await call("assessment", cookie, { action: "mini", topicId: t.id }); expect(mini.body.questions).toEqual(t.forms.mini[slot.encounter - 1]);
            const done = await event(cookie, "mini", { topicId: t.id, answers: answers(mini.body.questions), outsideStudy: true }); expect(done.status).toBe(200);
            expect(done.body.participant.topics[t.id].encounters[slot.encounter - 1].durationMs).toBe(30 * 60000);
            if (slot.encounter === 2) {
              expect((await event(cookie, "immediate", { topicId: t.id, answers: answers(t.forms.immediate) })).status).toBe(200);
              expect((await event(cookie, "delayed", { topicId: t.id, answers: answers(t.forms.delayed) })).status).toBe(409);
            }
          }
        }
        // B retention overlaps the later PED study window (Day 11).
        if (day === 11) {
          const early = await event(b, "delayed", { topicId: "2.1", answers: answers(byTopic("2.1").forms.delayed) }); expect(early.status).toBe(409);
          expect((await event(b, "start", { topicId: "2.2" })).status).toBe(200);
          await call("material", b, { topicId: "2.2" });
        }
        await clock(day, 30);
        for (const cookie of [a,b]) {
          const p = (await call("me", cookie)).body.participant;
          for (const r of p.retention.filter(r => !r.completed && p.now >= r.opensAt)) {
            const result = await event(cookie, "delayed", { topicId: r.topicId, answers: answers(byTopic(r.topicId).forms.delayed) });
            expect(result.status).toBe(200); expect(result.body.participant.topics[r.topicId].delayed.validForGainClaims).toBe(false);
            expect(result.body.participant.topics[r.topicId].delayed.deviation).toBeNull();
          }
        }
        if (day === 11) {
          expect((await call("me", b)).body.participant.topics["2.2"].active).toBeTruthy();
          expect((await event(b, "reading-complete", { topicId: "2.2" })).status).toBe(200);
          expect((await event(b, "mini", { topicId: "2.2", answers: answers(byTopic("2.2").forms.mini[0]), outsideStudy: false })).status).toBe(200);
        }
        if (day === 13) {
          const lp = (await call("me", late)).body.participant;
          expect((await call("extension", researcher, { uid: lp.uid, slot: 1, reason: "Documented synthetic absence" })).status).toBe(200);
        }
        if (day === 14) {
          expect((await event(late, "start", { topicId: "2.4" })).status).toBe(409);
          expect((await event(late, "start", { topicId: "2.1" })).status).toBe(200);
          await call("material", late, { topicId: "2.1" });
          expect((await event(late, "decline", { topicId: "2.1" })).status).toBe(200);
        }
      }
      const pa = (await call("me", a)).body.participant, pb = (await call("me", b)).body.participant;
      expect(pa.complete).toBe(true); expect(pb.complete).toBe(true); expect(pa.uid).not.toBe(pb.uid);
      expect(pa.missingData).toEqual([]); expect(pb.missingData).toEqual([]);
      expect((await call("access", a)).body.ordinaryTraining).toBe(true);
      expect((await raw("/api/training/reserve", a, {})).body.writes).toBe(0);
      const reward = await event(a, "claim-reward"); expect(reward.status).toBe(200);
      expect(reward.body.participant.reward).toMatchObject({ cashAmountVND: 25000, premiumMonths: 3, scoresUsed: false });
      expect((await event(b, "claim-reward")).body.participant.reward.code).not.toBe(reward.body.participant.reward.code);
      expect((await call("reward-confirm", researcher, { uid: pa.uid, code: reward.body.participant.reward.code })).body).toMatchObject({ paid: false, premiumGranted: false });
      expect((await event(missed, "claim-reward")).status).toBe(409);
      expect((await call("me", missed)).body.participant.schedule.filter(s => s.missed)).toHaveLength(6);
      expect((await event(missed, "withdraw")).status).toBe(200);
      expect((await call("access", missed)).body.ordinaryTraining).toBe(true);
      expect((await event(missed, "start", { topicId: "2.1" })).status).toBe(409);
      const reopened = await createResearchStore(directory, { now });
      expect(await reopened.run(state => ({ value: state.participants[pa.uid].reward.code }))).toBe(reward.body.participant.reward.code);
      expect((await call("logout", a, {})).status).toBe(200); expect((await call("me", a)).status).toBe(401);
      const saved = await readFile(path.join(directory, "synthetic-research-v1.json"), "utf8");
      expect(saved).not.toContain("acceptedEvidence"); expect(saved).not.toContain("users/");
    } finally { server.closeAllConnections(); await new Promise(done => server.close(done)); }
  }, 30000);
});
