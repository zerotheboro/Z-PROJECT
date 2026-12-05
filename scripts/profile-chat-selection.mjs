// Retrieval hints select only already-authorized owner paths/facts. Conversation
// supplies search context, never evidence or authority to read another account.
import { TRAINING_METHOD_IDS } from "../trainingMethodIds.js";
export function profileChatQuery(question = "", messages = []) {
  const classify = text => {
    const positive = text.replace(/\b(?:not|exclude|excluding) (?:from )?(?:test me|individual(?: training)?)/gi, "");
    const individual = /\bindividual\b|\bmanual\b|\b(?:test|train) (?:a |your )?method\b/i.test(positive);
    const explicitTestMe = /\btest me\b/i.test(positive);
    const testMe = explicitTestMe || /\bbaseline\b/i.test(positive);
    if (individual && (explicitTestMe || testMe && /\bcompare\b|\bversus\b|\bboth\b/i.test(positive))) return "comparison";
    if (individual) return "individual";
    if (testMe) return "test-me";
    if (/qualified|six.pillar/.test(positive.toLowerCase())) return "qualified";
    if (/\b(previous|saved|earlier|edulience)\b.*\bsuggestions?\b/i.test(positive)) return "advice";
    if (/\bobservations?\b|how many.*task/i.test(positive)) return "observations";
    if (/\bpractice\b/i.test(positive)) return "individual";
    if (/\bassessment\b/i.test(positive)) return "test-me";
    if (/\bratings?\b|\breflections?\b|\bconfidence\b|\bwillingness\b/i.test(positive)) return "personal";
    return "general";
  };
  let source = classify(question), effectiveQuestion = question;
  // Short follow-ups inherit only the last user's search topic, not claims in
  // an earlier assistant answer. Explicit new topics always take precedence.
  if (source === "general" && /\b(that|those|it|same|verification|lab|when|which method)\b/i.test(question)) {
    const previous = [...messages].reverse().find(m => m.role === "user" && classify(m.text) !== "general");
    if (previous) { source = classify(previous.text); effectiveQuestion = `${previous.text}\n${question}`; }
  }
  const methodIds = TRAINING_METHOD_IDS.filter(id => new RegExp(`\\b${id.replaceAll("-", "[ -]")}\\b`, "i").test(effectiveQuestion));
  return { source, latest: /\blatest\b|\bmost recent\b|\blast\b/i.test(effectiveQuestion), effectiveQuestion, methodIds,
    personal: /\bratings?\b|\breflections?\b|\bconfidence\b|\bwillingness\b|\bease\b/i.test(effectiveQuestion) };
}
export function selectProfileChatFacts(facts, query, checkpoint) {
  let selected = checkpoint ? facts.filter(f => f.checkpoint === checkpoint) : facts;
  const individual = f => f.checkpoint?.startsWith("manual:") || f.provenance?.kind === "individual-training" || /individual practice/i.test(f.source);
  const testMe = f => f.checkpoint?.startsWith("assessment:") || f.provenance?.kind === "test-me" || /test me/i.test(f.source);
  if (query.source === "individual") selected = selected.filter(individual);
  if (query.source === "test-me") selected = selected.filter(testMe);
  if (query.source === "comparison") selected = selected.filter(f => individual(f) || testMe(f));
  if (["qualified", "advice"].includes(query.source)) selected = []; // Their separate authorization/advice state is not legacy performance.
  if (query.personal && !/\bscores?\b|\bresults?\b|\blab\b|\bverification\b/i.test(query.effectiveQuestion)) selected = selected.filter(f => f.provenance?.kind === "personal-rating");
  if (!query.personal) selected = selected.filter(f => f.provenance?.kind !== "personal-rating");
  if (!checkpoint && query.source === "observations") selected = selected.filter(f => f.id === "loaded-history-observations");
  if (!checkpoint && query.source !== "observations" && query.methodIds?.length) selected = selected.filter(f => query.methodIds.some(id => f.id.includes(`:${id}:`) || f.label.toLowerCase().includes(id)));
  const dated = selected.filter(f => f.date !== null && Number.isFinite(Date.parse(f.date)));
  let latestDateKnown = null;
  if (query.latest && query.source === "comparison") {
    selected = [individual, testMe].flatMap(belongs => {
      const rows = selected.filter(belongs), datedRows = rows.filter(f => f.date && Number.isFinite(Date.parse(f.date)));
      const newest = [...datedRows].sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || String(a.checkpoint).localeCompare(String(b.checkpoint)))[0];
      return newest ? rows.filter(f => f.checkpoint === newest.checkpoint) : rows;
    });
  } else if (query.latest && ["individual", "test-me"].includes(query.source)) {
    latestDateKnown = dated.length > 0;
    if (dated.length) {
      const newest = [...dated].sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || String(a.checkpoint).localeCompare(String(b.checkpoint)))[0];
      selected = selected.filter(f => newest.checkpoint ? f.checkpoint === newest.checkpoint : f.date === newest.date);
    }
  } else if (!checkpoint && query.source === "general") {
    const ignored = new Set(["what", "does", "have", "with", "about", "latest", "training", "results", "record", "records"]);
    const words = query.effectiveQuestion.toLowerCase().split(/\W+/).filter(w => w.length > 3 && !ignored.has(w));
    const percent = /(\d{1,3})\s*%/.exec(query.effectiveQuestion);
    const matching = selected.filter(f => words.some(w => `${f.label} ${f.source}`.toLowerCase().includes(w)) || percent && f.unit === "ratio" && f.value !== null && Math.round(f.value * 100) === Number(percent[1]));
    if (matching.length) selected = matching;
  }
  // Keep each actual saved session together. A common method name is not a
  // session identity, and the fact cap must not split its Lab/Verification pair.
  const groups = new Map();
  for (const fact of selected) {
    const key = fact.checkpoint ?? fact.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(fact);
  }
  const bounded = [];
  for (const group of groups.values()) {
    if (bounded.length + group.length <= 12) bounded.push(...group);
    else if (!bounded.length) bounded.push(...group.slice(0, 12));
  }
  return { facts: bounded, retrieval: { source: query.source, requestedLatest: query.latest, latestDateKnown, truncated: selected.length > bounded.length } };
}
