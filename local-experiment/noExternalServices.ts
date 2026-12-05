// Private Vite entry only. Shared Labs can import optional writing-feedback UI,
// but this rehearsal has no Firebase identity, judge, provider or ordinary data.
// This does NOT authenticate participants: server.mjs verifies fixture cookies.
export const auth = Object.freeze({ currentUser: null });
export const db = null;
export const functions = null;
export default null;
