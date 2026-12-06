import { useSyncExternalStore } from "react";
import { auth } from "../firebase";

const eventName = "edulience-profile-chat-consent-changed";
const policy = "profile-context-openai-1";
const withdrawn = new Set<string>();
function key(uid: string | null) {
  return uid && auth.currentUser?.uid === uid && !auth.currentUser.isAnonymous
    ? `edulience-profile-chat-consent:${auth.app?.options.projectId ?? "configured"}:${uid}` : null;
}
/** Browser-local consent, scoped to the verified account and disclosure version.
 * This is permission to share, never authentication or provider authorization. */
export function profileChatConsent(uid: string | null): boolean {
  const storageKey = key(uid);
  if (!storageKey || withdrawn.has(storageKey)) return false;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    return saved?.policy === policy && saved?.allowed === true;
  } catch { return false; }
}
export function setProfileChatConsent(uid: string, allowed: boolean): boolean {
  const storageKey = key(uid);
  if (!storageKey) return false;
  if (!allowed) withdrawn.add(storageKey);
  try {
    if (allowed) localStorage.setItem(storageKey, JSON.stringify({ policy, allowed: true }));
    else localStorage.removeItem(storageKey);
  } catch { window.dispatchEvent(new Event(eventName)); return false; }
  if (allowed) withdrawn.delete(storageKey);
  window.dispatchEvent(new Event(eventName));
  return true;
}
export function subscribeProfileChatConsent(listener: () => void) {
  window.addEventListener(eventName, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(eventName, listener); window.removeEventListener("storage", listener); };
}
export function useProfileChatConsent(uid: string | null) {
  return useSyncExternalStore(subscribeProfileChatConsent, () => profileChatConsent(uid), () => false);
}
