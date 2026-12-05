// Dedicated dev frontend; never changes .env, localhost:5173 or production.
if (process.env.NODE_ENV !== "test" || !process.env.NODE_OPTIONS?.includes("no-dotenv.cjs")) throw new Error("Use the existing sanitized launcher");
if (process.argv.includes("--empty")) {
  const { EMPTY_CHAT_UID, EMPTY_CHAT_EMAIL } = await import("./profile-chat-empty-session.mjs");
  Object.assign(process.env, { VITE_PROFILE_CHAT_CONVERSATION_MODE: "educational", VITE_PROFILE_CHAT_SYNTHETIC_UID: EMPTY_CHAT_UID,
    VITE_PROFILE_CHAT_SYNTHETIC_EMAIL: EMPTY_CHAT_EMAIL, VITE_PROFILE_CHAT_SYNTHETIC_LOGIN_FILE: "edulience-profile-chat-empty-2026-11-17-01.synthetic-local-login.json" });
}
Object.assign(process.env, { VITE_PROFILE_CHAT: "owner-approved-local", VITE_PROFILE_CHAT_API_BASE_URL: "http://127.0.0.1:18086",
  VITE_PROFILE_CHAT_SYNTHETIC_SESSION: "owner-only" });
const { createServer } = await import("vite");
Object.assign(process.env, { VITE_TRAINING_COMPLETION_PHASE2B: "emulator-only", VITE_TRAINING_COMPLETION_PROJECT_ID: "demo-edulience-phase2a",
  VITE_API_BASE_URL: "http://127.0.0.1:18084" });
const server = await createServer({ envDir: false, plugins: [{ name: "local-synthetic-chat-login", transformIndexHtml: { order: "pre", handler() {
  return [{ tag: "script", attrs: { type: "module", src: "/src/services/localProfileChatLogin.ts" }, injectTo: "body" }];
} } }], server: { host: "127.0.0.1", port: 5174, strictPort: true } });
await server.listen(); console.log("Synthetic Profile Assistant: http://127.0.0.1:5174/#/training/profile?view=latest — no accepted-evidence flags; Training API stays 18084.");
