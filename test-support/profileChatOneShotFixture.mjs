// Fabricated QA data only. No name, email, Reflection, real date or V2 evidence.
export const PROFILE_CHAT_RUN_ID = "edulience-profile-chat-live-2026-11-16-01";
export const PROFILE_CHAT_SYNTHETIC_UID = "profile-chat-one-shot-synthetic-20261116-01";
export const PROFILE_CHAT_SESSION_ID = "synthetic-chat-one-shot-v1";
export const PROFILE_CHAT_QUESTION = "This is a synthetic test profile. What does the recorded 65% Active Recall Lab result measure, and does it prove mastery or that Active Recall is my best method?";
const payload = { schemaVersion: 1, mode: "manual", sessionId: PROFILE_CHAT_SESSION_ID, completedAt: null,
  methodLab: { experiments: [{ method: "active-recall", score: .65, correct: 13, total: 20 }] } };
export const PROFILE_CHAT_SYNTHETIC_DOCUMENTS = Object.freeze({
  root: { syntheticProfileChatOneShot: PROFILE_CHAT_RUN_ID },
  manual: { schemaVersion: 1, kind: "legacy-manual", sessionId: PROFILE_CHAT_SESSION_ID, completedAt: null, payloadJSON: JSON.stringify(payload) }
});
export const PROFILE_CHAT_LOCAL_REQUEST = Object.freeze({ question: PROFILE_CHAT_QUESTION, messages: [], checkpoint: `manual:${PROFILE_CHAT_SESSION_ID}` });
/** Offline adapter to the unchanged real projection. No Firebase/network calls. */
export function offlineSyntheticProfileStore() {
  const root = {
    get: async () => ({ exists: true, data: () => structuredClone(PROFILE_CHAT_SYNTHETIC_DOCUMENTS.root) }),
    collection: name => {
      if (!["manualTrainingSessions", "assessments"].includes(name)) throw new Error("Unexpected fixture collection");
      const query = { orderBy: () => query, limit: () => query, get: async () => ({ docs: name === "manualTrainingSessions"
        ? [{ id: PROFILE_CHAT_SESSION_ID, data: () => structuredClone(PROFILE_CHAT_SYNTHETIC_DOCUMENTS.manual) }] : [] }) }; return query;
    }
  };
  return { collection: name => {
    if (name !== "users") throw new Error("Unexpected fixture namespace");
    return { doc: uid => { if (uid !== PROFILE_CHAT_SYNTHETIC_UID) throw new Error("Synthetic owner mismatch"); return root; } };
  } };
}
