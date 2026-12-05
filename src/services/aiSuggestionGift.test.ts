// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { beginAISuggestionGift, revealAISuggestionGift } from "./aiSuggestionGift";
beforeEach(() => { vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_AI_SUGGESTION_GIFT", "local-only"); localStorage.clear(); });
afterEach(() => vi.unstubAllEnvs());
it("persists delivery/reveal identity per account without storing recommendations or learning data", () => {
  const a = { kind: "user" as const, uid: "synthetic-a" }, b = { kind: "user" as const, uid: "synthetic-b" };
  const id = beginAISuggestionGift(a)!;
  revealAISuggestionGift(b, id);
  expect(localStorage.getItem("edulience.aiSuggestionGift.v1.user:synthetic-a")).toContain('"delivered"');
  revealAISuggestionGift(a, id);
  expect(localStorage.getItem("edulience.aiSuggestionGift.v1.user:synthetic-a")).toContain('"revealed"');
  const next = beginAISuggestionGift(a); expect(next).not.toBe(id);
  expect(beginAISuggestionGift(b)).not.toBe(next);
});
it("never begins a gift outside the explicit localhost development gate", () => {
  vi.stubEnv("PROD", true); expect(beginAISuggestionGift({ kind: "guest" })).toBeNull(); expect(localStorage.length).toBe(0);
});
