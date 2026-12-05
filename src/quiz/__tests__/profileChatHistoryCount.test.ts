import { expect, it, vi } from "vitest";
vi.mock("../../firebase", () => ({ auth: {}, db: {} }));
import { countProfileChatHistory } from "../../services/profileChatHistory";
import { buildSavedLearningProfileView } from "../savedLearningProfileView";
import { savedProfileConsistencyFixture } from "../../../test-support/savedProfileConsistencyFixture";
import { createProfileChatService } from "../../../profileChat.js";
import { createRecordGroundedPreviewClient } from "../../../scripts/profile-chat-records.mjs";

it("matches the actual Profile metric: one Test Me + two practices, without snapshot/firstScore duplication", () => {
  const f = savedProfileConsistencyFixture();
  const view = buildSavedLearningProfileView("consistency-student", f.profile, { ...f.page, uid: "consistency-student", loading: false, error: null, hasMore: false });
  const count = countProfileChatHistory("consistency-student", f.records.map(r => ({ id: r.sessionId, data: r })), [{ id: f.automatic.sessionId, data: f.assessmentDocument }]);
  expect(count).toBe(view.counts.observations); expect(count).toBe(10);
  expect(countProfileChatHistory("consistency-student", [], [])).toBe(0);
});
it.each([0, 10, null])("answers the exact observation-count question with %s, without conflating qualification", async count => {
  const fact = { id: "loaded-history-observations", label: "Task observations in loaded history", value: count, unit: "count", source: "historical records, not qualified/published evidence", date: null, definition: "Some selected records could not be read." };
  const service = createProfileChatService({ client: createRecordGroundedPreviewClient(), enabled: true, model: "gpt-6-luna", conversationMode: "educational", messageQuota: undefined, readProfile: async () => ({ facts: [fact], limitations: [], state: { status: "available", acceptedEvidence: "not-enabled" } }) });
  const result = await service.answer("student-a", { question: "How many Task observations are in loaded history?", messages: [] });
  expect(result.status).toBe(200);
  expect(result.body.text).toContain(count === null ? "unavailable, not zero" : `There are ${count} Task observations in loaded history`);
  expect(result.body.text).not.toContain("No learning records are shared");
});
