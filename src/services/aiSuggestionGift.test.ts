// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { beginAISuggestionGift, revealAISuggestionGift } from "./aiSuggestionGift";
beforeEach(() => { vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_AI_SUGGESTION_GIFT", "local-only"); localStorage.clear(); });
afterEach(() => vi.unstubAllEnvs());
it("persists delivery/reveal identity per account without storing recommendations or learning data", () => {
  const a = { kind: "user" as const, uid: "synthetic-a" }, b = { kind: "user" as const, uid: "synthetic-b" };
  const id = beginAISuggestionGift(a, "request-one")!;
  revealAISuggestionGift(b, id);
  expect(localStorage.getItem("edulience.aiSuggestionGift.v1.user:synthetic-a")).toContain('"delivered"');
  revealAISuggestionGift(a, id);
  expect(localStorage.getItem("edulience.aiSuggestionGift.v1.user:synthetic-a")).toContain('"revealed"');
  expect(beginAISuggestionGift(a, "request-one")).toBeNull();
  const next = beginAISuggestionGift(a, "request-two"); expect(next).not.toBe(id);
  expect(beginAISuggestionGift(b, "request-three")).not.toBe(next);
});
it("supports ordinary production delivery but skips cached responses and already delivered identities", () => {
  vi.stubEnv("PROD", true); vi.stubEnv("VITE_AI_SUGGESTION_GIFT", "");
  const owner = { kind: "user" as const, uid: "synthetic" };
  expect(beginAISuggestionGift(owner, "cached", true)).toBeNull(); expect(localStorage.length).toBe(0);
  expect(beginAISuggestionGift(owner, "fresh")).toBe("fresh"); expect(beginAISuggestionGift(owner, "fresh")).toBeNull();
  expect(beginAISuggestionGift(owner, "second")).toBe("second"); expect(beginAISuggestionGift(owner, "fresh")).toBeNull();
});
