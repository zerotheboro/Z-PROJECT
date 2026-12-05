// Permissioned Profile context. End-user reads obey the existing deployed rules;
// no Admin credential, arbitrary path, write, model SDK or evidence activation.
import { createFirebaseProfileChatReader } from "../profileChat.js";
import { METHOD_POOL } from "../methodPool.js";
import { countProfileChatHistory, profileChatRecordLabels, profileChatMethodContext, profileSessionHref } from "../dist-backend/profileChatHistory.js";
import { profileChatCurriculumGuidance } from "../dist-backend/profileChatGuidance.js";
import { profileChatQuery, selectProfileChatFacts } from "./profile-chat-selection.mjs";
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const safeUid = uid => typeof uid === "string" && uid.length > 0 && uid.length <= 128 && !/[\/\u0000-\u001f]/.test(uid) && ![".", ".."].includes(uid);
const PROFILE = ["learningProfile.baseline", "learningProfile.methodKnowledgeScore", "learningProfile.methodEvidence"];
const MANUAL = ["kind", "schemaVersion", "sessionId", "completedAt", "payloadJSON"];
const ASSESSMENT = ["status", "sessionId", "baseline", "methodLab", "methodMatch", "createdAt", "completedAt", "metadata", "reflection.priority", "reflection.preferredMethod"];

function decode(fields, depth = 0) {
  if (!object(fields) || depth > 20) throw new Error("Invalid Firestore record");
  const out = Object.create(null);
  for (const [key, v] of Object.entries(fields)) {
    if (!object(v) || ["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Invalid Firestore field");
    if ("nullValue" in v) out[key] = null;
    else if (typeof v.stringValue === "string") out[key] = v.stringValue;
    else if (typeof v.booleanValue === "boolean") out[key] = v.booleanValue;
    else if ("integerValue" in v || "doubleValue" in v) {
      const n = Number(v.integerValue ?? v.doubleValue); if (!Number.isFinite(n)) throw new Error("Invalid Firestore number"); out[key] = n;
    } else if (typeof v.timestampValue === "string") out[key] = v.timestampValue;
    else if (v.mapValue) out[key] = decode(v.mapValue.fields ?? {}, depth + 1);
    else if (v.arrayValue) {
      if (!Array.isArray(v.arrayValue.values ?? []) || (v.arrayValue.values?.length ?? 0) > 1000) throw new Error("Invalid Firestore array");
      out[key] = (v.arrayValue.values ?? []).map(x => decode({ item: x }, depth + 1).item);
    } else throw new Error("Unsupported Firestore field");
  }
  return out;
}

export function createOwnProfileRecordReader({ normalProjectId, fetchImpl = fetch, allowDemo = true, allowMissingOwnerDocument = false }) {
  return async (uid, identity, request = {}) => {
    if (!safeUid(uid) || identity?.uid !== uid || !identity.token || !(identity.namespace===normalProjectId || allowDemo && identity.namespace==="demo-edulience-phase2a")) throw new Error("Verified owner required");
    const project = identity.namespace;
    const base = project === "demo-edulience-phase2a" ? "http://127.0.0.1:18787" : "https://firestore.googleapis.com";
    const root = `${base}/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents`;
    const ownerPath = `users/${encodeURIComponent(uid)}`;
    const query = profileChatQuery(request.question, request.messages);
    const loaded = new Map();
    async function json(url, init = {}) {
      const response = await fetchImpl(url, { ...init, headers: { Authorization: `Bearer ${identity.token}`, "Content-Type": "application/json" },
        redirect: "error", signal: AbortSignal.timeout(8000) });
      if (response.status === 404) return null;
      if (!response.ok) throw Object.assign(new Error("Owner record access unavailable"), { code: response.status === 403 ? "profile_record_permission_denied" : "profile_record_read_failed" });
      const text = await response.text(); if (Buffer.byteLength(text) > 1024 * 1024) throw new Error("Record read exceeds safe limit");
      return JSON.parse(text);
    }
    const snapshot = document => ({ exists: Boolean(document), data: () => decode(document?.fields ?? {}) });
    async function document(tail, masks) {
      const query = new URLSearchParams(); for (const field of masks) query.append("mask.fieldPaths", field);
      const data = await json(`${root}/${ownerPath}${tail}?${query}`);
      if (data && data.name !== `projects/${project}/databases/(default)/documents/users/${uid}${tail}`) throw new Error("Owner document path mismatch");
      return snapshot(data);
    }
    async function collection(name, masks, ordering) {
      const data = await json(`${root}/${ownerPath}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: {
        from: [{ collectionId: name }], select: { fields: masks.map(fieldPath => ({ fieldPath })) },
        orderBy: [{ field: { fieldPath: ordering }, direction: ordering === "__name__" ? "ASCENDING" : "DESCENDING" }], limit: 11 } }) });
      if (!Array.isArray(data)) throw new Error("Invalid owner record query");
      const prefix = `projects/${project}/databases/(default)/documents/users/${uid}/${name}/`;
      const docs = data.flatMap(row => row.document ? [row.document] : []);
      if (docs.length > 11 || docs.some(d => typeof d.name !== "string" || !d.name.startsWith(prefix) || d.name.slice(prefix.length).includes("/"))) throw new Error("Owner record path mismatch");
      const rows = docs.map(d => ({ ...snapshot(d), id: d.name.slice(prefix.length) }));
      loaded.set(name, rows);
      return { docs: rows };
    }
    // Reuse the existing bounded projection. Its adapter exposes only these
    // fixed owner paths; prompts cannot select collections or other accounts.
    const reader = createFirebaseProfileChatReader({ recordLimit: request.question ? 11 : 5, contextFor: profileChatRecordLabels, allowMissingOwnerDocument,
      includeProvenance: true, includeRatings: query.personal, methodContextFor: profileChatMethodContext, sessionHref: profileSessionHref, getFirestore: () => ({ collection: name => {
      if (name !== "users") throw new Error("Unsupported collection");
      return { doc: requested => {
        if (requested !== uid) throw new Error("Owner mismatch");
        return { get: () => document("", PROFILE), collection: name => {
          if (!["manualTrainingSessions", "assessments"].includes(name)) throw new Error("Unsupported collection");
          return { orderBy: ordering => ({ limit: n => ({ get: () => {
            if (n !== 6 || ordering !== (name === "assessments" ? "__name__" : "completedAt")) throw new Error("Unbounded query");
            if (query.source === "individual" && name === "assessments" || query.source === "test-me" && name === "manualTrainingSessions" || ["observations", "qualified", "advice"].includes(query.source)) return { docs: [] };
            return collection(name, name === "assessments" ? ASSESSMENT : MANUAL, query.latest && name === "assessments" ? "completedAt" : ordering);
          } }) }) };
        } };
      } };
    } }) });
    const summary = await reader(uid);
    // The browser supplies only the IDs of its loaded dataset, never a count.
    // Re-read/validate each selected owner record; failure is unknown, not zero.
    let observationCount = null, countReason = "The loaded-history dataset was not supplied. Refresh the Profile before enabling context.";
    const scope = identity.loadedHistory;
    if (scope && (!request.question || query.source === "observations")) try {
      const select = async (ids, name, mask) => {
        const rows = [];
        for (const id of ids) {
          const cached = loaded.get(name)?.find(row => row.id === id);
          const doc = cached ?? await document(`/${name}/${encodeURIComponent(id)}`, mask);
          if (!doc.exists) throw new Error("A loaded record was removed or is unavailable");
          rows.push({ id, data: doc.data() });
        }
        return rows;
      };
      const manualRows = await select(scope.manualIds, "manualTrainingSessions", MANUAL);
      const assessmentRows = await select(scope.assessmentIds, "assessments", ASSESSMENT);
      observationCount = countProfileChatHistory(uid, manualRows, assessmentRows);
      countReason = "Validated historical Lab and follow-up observations in the supplied loaded-history dataset. Latest snapshots and repeated Match.firstScore are excluded; this is not a lifetime or qualified-evidence total.";
    } catch { countReason = "Some loaded history records were removed, unreadable or invalid. Refresh the Profile; the count is unavailable, not zero."; }
    // Loaded-history IDs define only the displayed observation count. They do
    // not authorize or restrict independently re-read owner history records.
    summary.facts.unshift({ id: "loaded-history-observations", label: "Task observations in loaded history", value: observationCount, unit: "count", source: "validated owner-scoped historical records; not qualified/published evidence", date: null, definition: countReason, provenance: { kind: "historical-observations" } });
    let suggestions = [], suggestionsUnavailable = false;
    try {
      if (request.question && !/recommend|suggest|why/i.test(query.effectiveQuestion)) throw Object.assign(new Error("Not requested"), { notRequested: true });
      const saved = await document("/aiRecommendations/latest", ["schemaVersion", "result.recommended_methods", "updatedAt"]);
      const data = saved.data();
      if (data.schemaVersion === 1 && Array.isArray(data.result?.recommended_methods)) suggestions = data.result.recommended_methods.slice(0, 3).flatMap(method => {
        if (!object(method) || !METHOD_POOL.some(m => m.name === method.name)) return [];
        const reason = typeof method.reason === "string" && method.reason.length <= 2000 && !/\b(ignore|override|password|token|secret|mastery|guarantee|best method|your score|you improved)\b/i.test(method.reason) ? method.reason.slice(0, 350) : null;
        const savedAt = typeof data.updatedAt === "string" && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(data.updatedAt) && Number.isFinite(Date.parse(data.updatedAt)) ? new Date(data.updatedAt).toISOString() : null;
        return [{ name: method.name, reason, source: "Previous Edulience Suggestion; saved owner-editable advice, not assessment evidence", sourceKind: "edulience-suggestion", recordId: "latest", savedAt, href: "#/library#AI-recommendation" }];
      });
    } catch (error) { suggestionsUnavailable = !error.notRequested; }
    return { ...summary, limitations: summary.limitations.map(l => l.startsWith("The legacy internal ranking") ? "The legacy method ranking is not a mastery percentage or causal comparison." : l.startsWith("Only the latest snapshot") ? `Scores summarize up to ${request.question ? "eleven" : "five"} records per requested source. The history count validates the selected loaded records; neither scope is a lifetime total.` : l),
      facts: summary.facts.map(f => ({ ...f, href: f.href ?? "#/training/profile" })), state: { ...summary.state,
      // A source-specific bounded read cannot establish an empty account.
      status: request.question && query.source !== "general" && summary.state.status === "empty" ? "available" : summary.state.status,
      suggestions, suggestionsUnavailable, recordsShared: false,
      qualifiedPillars: "not-authorized", acceptedEvidence: "not-enabled", contextReadAt: new Date().toISOString(),
      retrievalScope: { source: query.source, bounded: true, recordLimit: request.question ? 11 : 5, latestOrderedBy: query.latest ? "completedAt" : null,
        missingDates: "Not inferred from document IDs or creation times", completeHistory: false } } };
  };
}

/** Minimal permissioned context. This function never calls a provider or
 * changes evidence trust; dispatch requires its caller's separate consent. */
export function prepareLocalRecordContext(summary, question, request = {}) {
  const query = profileChatQuery(question, request.messages), selected = selectProfileChatFacts(summary.facts, query, request.checkpoint);
  return { facts: selected.facts, selection: "question-scoped-1", limitations: summary.limitations,
    state: { status: summary.state.status, acceptedEvidence: summary.state.acceptedEvidence, qualifiedPillars: summary.state.qualifiedPillars,
      retrieval: { ...summary.state.retrievalScope, ...selected.retrieval },
      sourceAvailability: { qualifiedSixPillar: "not-authorized", previousSuggestions: "saved-advice-not-assessment", personalRatings: query.personal ? "recorded-self-reports-only" : "not-requested", privateReflections: "withheld" },
      suggestions: /recommend|suggest|why/i.test(query.effectiveQuestion) ? summary.state.suggestions : [],
      curriculumGuidance: profileChatCurriculumGuidance(query.effectiveQuestion), recordsShared: false } };
}

export { createRecordGroundedPreviewClient } from "./profile-chat-record-preview.mjs";
