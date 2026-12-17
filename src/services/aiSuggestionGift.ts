import type { AIRecommendationOwner } from "./aiRecommendationPersistence";

const key = (owner: AIRecommendationOwner) => `edulience.aiSuggestionGift.v1.${owner.kind === "user" ? `user:${encodeURIComponent(owner.uid)}` : "guest"}`;
/** Called only after a newly successful, validated AI endpoint response. Saved
 * recommendations never call this. Store opaque delivery IDs, not student data.
 * The local browser receipt is a presentation preference, never evidence. */
export function beginAISuggestionGift(owner: AIRecommendationOwner, id: string, replayed = false): string | null {
  if (replayed || typeof id !== "string" || !id || id.length > 160) return null;
  try {
    const previous = JSON.parse(localStorage.getItem(key(owner)) ?? "null");
    const seen = previous?.schemaVersion === 1 ? [...new Set([previous.id, ...(Array.isArray(previous.seen) ? previous.seen : [])].filter(v => typeof v === "string"))] : [];
    if (seen.includes(id)) return null;
    localStorage.setItem(key(owner), JSON.stringify({ schemaVersion: 1, id, state: "delivered", seen: [...seen, id].slice(-100) }));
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
