// Read-only walkthrough of the existing synthetic research catalog.
// This route never enrolls a participant or writes Training/Profile evidence.
const PHASES = new Set(["initial", "mini-1", "mini-2", "immediate", "delayed", "practice"]);

function questionsFor(topic, phase) {
  if (phase === "practice") return topic.practice;
  if (phase === "mini-1") return topic.forms.mini[0];
  if (phase === "mini-2") return topic.forms.mini[1];
  return topic.forms[phase];
}

function withoutKey(question) {
  return {
    id: question.id,
    question: question.question,
    options: question.options,
    ...(question.diagram ? { diagram: question.diagram } : {})
  };
}

export function mountOwnerExperimentPreview(app, {
  ownerUid,
  localDevelopment = false,
  loadCatalog = () => import("./dist-backend/backend/ownerExperimentCatalog.js")
} = {}) {
  if (localDevelopment && process.env.NODE_ENV === "production") {
    throw new Error("Local experiment preview cannot run in production");
  }
  const owner = typeof ownerUid === "string" && /^[^/\s]{1,128}$/.test(ownerUid)
    ? ownerUid : null;
  let catalogPromise;
  const catalog = () => catalogPromise ??= loadCatalog();
  const onlyOwner = (req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (localDevelopment) {
      const address = req.socket.remoteAddress;
      const host = req.headers.host ?? "";
      const loopback = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address);
      const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\]):(?:5173|5174)$/.test(host);
      const expectedOrigin = `http://${host}`;
      if (!loopback || !localHost || req.method !== "GET" && req.headers.origin !== expectedOrigin) {
        res.status(403).json({ error: "Local experiment preview only" });
        return;
      }
      next();
      return;
    }
    if (!owner || !req.auth?.verified || req.auth.anonymous || req.auth.uid !== owner) {
      res.status(req.auth?.verified ? 404 : 401).json({ error: "Private experiment preview unavailable" });
      return;
    }
    next();
  };
  app.use("/api/experiment-preview", onlyOwner);
  app.get("/api/experiment-preview/access", (_req, res) => {
    res.json({ available: true, previewOnly: true });
  });
  app.get("/api/experiment-preview/journey", async (req, res) => {
    if (!["A", "B"].includes(req.query.group)) {
      res.status(400).json({ error: "Choose preview Group A or B" });
      return;
    }
    try {
      const source = await catalog();
      const study = source.researchCatalog();
      const group = req.query.group;
      res.json({
        previewOnly: true,
        protocolVersion: study.protocolVersion,
        assessmentReview: study.assessmentReview,
        group,
        schedule: source.researchSchedule(group),
        topics: study.topics.map(topic => ({
          id: topic.id,
          title: topic.title,
          passages: topic.passages,
          methods: group === "A" ? topic.methods.map(method => method.methodId) : [],
          suggestion: group === "A" ? source.researchRecommendation("synthetic-owner-preview", topic.id, []) : null,
          forms: {
            initial: topic.forms.initial.map(withoutKey),
            mini: topic.forms.mini.map(form => form.map(withoutKey)),
            immediate: topic.forms.immediate.map(withoutKey),
            delayed: topic.forms.delayed.map(withoutKey)
          },
          practice: topic.practice.map(withoutKey)
        }))
      });
    } catch {
      res.status(503).json({ error: "Private preview catalog unavailable" });
    }
  });
  app.post("/api/experiment-preview/check", async (req, res) => {
    const { topicId, phase, answers } = req.body ?? {};
    if (typeof topicId !== "string" || !PHASES.has(phase) ||
      !answers || typeof answers !== "object" || Array.isArray(answers)) {
      res.status(400).json({ error: "Invalid preview check" });
      return;
    }
    try {
      const source = await catalog();
      const topic = source.researchCatalog().topics.find(item => item.id === topicId);
      if (!topic) {
        res.status(400).json({ error: "Invalid preview topic" });
        return;
      }
      const scored = source.scoreResearchForm(topicId, questionsFor(topic, phase), answers);
      res.json({ previewOnly: true, correct: scored.filter(item => item.correct).length, total: scored.length,
        acceptedEvidence: false, normalTrainingWrites: 0 });
    } catch {
      res.status(400).json({ error: "Complete the candidate questions using their displayed options" });
    }
  });
}
