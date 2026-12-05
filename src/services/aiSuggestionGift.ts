import type { AIRecommendationOwner } from "./aiRecommendationPersistence";
import { localStrategyGiftEnabled } from "../components/StudyStrategyGift";

const key = (owner: AIRecommendationOwner) => `edulience.aiSuggestionGift.v1.${owner.kind === "user" ? `user:${encodeURIComponent(owner.uid)}` : "guest"}`;
/** Called only after a newly successful, validated AI endpoint response. Saved
 * recommendations never call this. Store opaque delivery IDs, not student data.
 * The local browser receipt is a presentation preference, never evidence. */
export function beginAISuggestionGift(owner: AIRecommendationOwner): string | null {
  if (!localStrategyGiftEnabled()) return null;
  try {
    const id = crypto.randomUUID();
    localStorage.setItem(key(owner), JSON.stringify({ schemaVersion: 1, id, state: "delivered" }));
    return id;
  } catch { return null; } // Storage unavailable: show the normal suggestion.
}
export function revealAISuggestionGift(owner: AIRecommendationOwner, id: string): void {
  try {
    const receipt = JSON.parse(localStorage.getItem(key(owner)) ?? "null");
    if (receipt?.schemaVersion === 1 && receipt.id === id)
      localStorage.setItem(key(owner), JSON.stringify({ ...receipt, state: "revealed" }));
  } catch { /* Refresh/restoration always uses the normal result, never replays. */ }
}
