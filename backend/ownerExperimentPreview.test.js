import { describe, expect, it } from "vitest";
import express from "express";
import { createServer } from "node:http";
import { once } from "node:events";
import { mountOwnerExperimentPreview } from "../ownerExperimentPreview.js";
import * as source from "../local-experiment/catalog.ts";
import { createRecommendationApp } from "../server.js";

describe("owner-only experiment walkthrough", () => {
  it("denies guests and other users, serves keyless candidate content, and never writes normal evidence", async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { const uid = req.headers["x-test-uid"]; req.auth = uid ? { verified: true, uid } : null; next(); });
    mountOwnerExperimentPreview(app, { ownerUid: "owner-preview", loadCatalog: async () => source });
    const server = createServer(app); server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/experiment-preview`;
    const call = async (path, uid, body) => {
      const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: {
        ...(uid ? { "x-test-uid": uid } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    };
    try {
      expect((await call("/access")).status).toBe(401);
      expect((await call("/access", "other-user")).status).toBe(404);
      expect((await call("/journey?group=A", "other-user")).status).toBe(404);
      expect((await call("/check", "other-user", { topicId: "2.1", phase: "initial", answers: {} })).status).toBe(404);
      expect((await call("/access", "owner-preview")).body).toEqual({ available: true, previewOnly: true });
      const a = await call("/journey?group=A", "owner-preview");
      const b = await call("/journey?group=B", "owner-preview");
      expect((await call("/journey?group=A", "owner-preview")).body).toEqual(a.body);
      expect(a.status).toBe(200); expect(b.status).toBe(200);
      expect(a.body.topics.map(topic => topic.id)).toEqual(["2.1", "2.4", "2.2"]);
      expect(a.body.schedule.map(slot => slot.topicId)).toEqual(["2.1", "2.4", "2.2", "2.1", "2.4", "2.2"]);
      expect(b.body.schedule.map(slot => slot.topicId)).toEqual(["2.1", "2.1", "2.4", "2.4", "2.2", "2.2"]);
      expect(b.body.topics.every(topic => topic.methods.length === 0 && topic.suggestion === null)).toBe(true);
      for (const topic of a.body.topics) for (const question of [...topic.forms.initial, ...topic.forms.mini.flat(), ...topic.forms.immediate, ...topic.forms.delayed, ...topic.practice])
        expect(question).not.toHaveProperty("correct");
      const topic = source.researchCatalog().topics[0];
      const answers = Object.fromEntries(topic.forms.initial.map(question => [question.id, question.correct]));
      const score = await call("/check", "owner-preview", { topicId: topic.id, phase: "initial", answers });
      expect(score.body).toEqual({ previewOnly: true, correct: topic.forms.initial.length, total: topic.forms.initial.length,
        acceptedEvidence: false, normalTrainingWrites: 0 });
      expect((await call("/check", "owner-preview", { topicId: "2.1", phase: "initial", answers: {} })).status).toBe(400);
    } finally { await new Promise(resolve => server.close(resolve)); }
  });
  it("fails closed without a configured owner", async () => {
    const app = express(); app.use((req, _res, next) => { req.auth = { verified: true, uid: "owner-preview" }; next(); });
    mountOwnerExperimentPreview(app, { loadCatalog: async () => source });
    const server = createServer(app); server.listen(0, "127.0.0.1"); await once(server, "listening");
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/experiment-preview/access`);
      expect(response.status).toBe(404);
    } finally { await new Promise(resolve => server.close(resolve)); }
  });
  it("uses the existing verified Firebase bearer token on the actual backend route", async () => {
    const app = createRecommendationApp({
      ownerExperimentPreviewUid: "owner-preview",
      ownerExperimentPreviewCatalog: source,
      verifyFirebaseToken: async token => token === "owner-token"
        ? { uid: "owner-preview", firebase: { sign_in_provider: "google.com" } }
        : token === "other-token" ? { uid: "other-user", firebase: { sign_in_provider: "google.com" } }
          : (() => { throw new Error("invalid token"); })(),
      openAIClient: {},
      profileChatProductionConfig: null
    });
    const server = createServer(app); server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/experiment-preview`;
    try {
      const response = token => fetch(`${base}/access`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      expect((await response()).status).toBe(401);
      expect((await response("other-token")).status).toBe(404);
      expect((await response("owner-token")).status).toBe(200);
      expect((await fetch(`${base}/journey?group=B`, { headers: { Authorization: "Bearer other-token" } })).status).toBe(404);
    } finally { await new Promise(resolve => server.close(resolve)); }
  });
});
