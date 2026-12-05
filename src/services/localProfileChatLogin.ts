// Injected only by the dedicated dev launcher. No production entry imports this.
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";
import { auth } from "../firebase";
import { profileChatBase } from "./profileChat";
if (import.meta.env.DEV && !import.meta.env.PROD && import.meta.env.VITE_PROFILE_CHAT_SYNTHETIC_SESSION === "owner-only" &&
  location.origin === "http://127.0.0.1:5174" && auth.app.options.projectId === "demo-edulience-phase2a" && profileChatBase() === "http://127.0.0.1:18086") {
  const empty = import.meta.env.VITE_PROFILE_CHAT_CONVERSATION_MODE === "educational";
  const uid = empty ? import.meta.env.VITE_PROFILE_CHAT_SYNTHETIC_UID : "profile-chat-one-shot-synthetic-20261116-01";
  const email = empty ? import.meta.env.VITE_PROFILE_CHAT_SYNTHETIC_EMAIL : "profile-chat-synthetic-20261116@example.invalid";
  if (typeof uid !== "string" || !uid.startsWith("profile-chat-empty-synthetic-") && empty || typeof email !== "string" || !email.endsWith("@example.invalid")) throw new Error("Designated synthetic owner required");
  const banner = document.createElement("aside"), button = document.createElement("button"), status = document.createElement("span");
  banner.setAttribute("aria-label", "Synthetic chat test controls");
  banner.style.cssText = "position:relative;z-index:9999;display:flex;flex-wrap:wrap;align-items:center;gap:1rem;padding:0.6rem 1rem;background:#203E5F;color:#FFD63A;";
  button.type = "button"; button.textContent = "Sign in to synthetic chat account";
  status.textContent = empty ? "EMPTY SYNTHETIC ACCOUNT · 60 minutes / 10 turns · awaiting separate approval" : "SYNTHETIC ONLY · local 30-minute / 5-turn chat test";
  banner.append(status, button); document.body.prepend(banner);
  button.onclick = () => { void (async () => {
    const file = empty ? import.meta.env.VITE_PROFILE_CHAT_SYNTHETIC_LOGIN_FILE : "-03.synthetic-local-login.json";
    const password = window.prompt(`Enter the synthetic Emulator password from the local ${file} file. Do not enter a real account password.`);
    if (!password) return;
    button.disabled = true;
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      if (result.user.uid !== uid) { await signOut(auth); throw new Error("Wrong synthetic owner"); }
      button.hidden = true;
    } catch { status.textContent = "Synthetic sign-in failed. Use only the designated Emulator credentials."; }
    finally { button.disabled = false; }
  })(); };
  async function update() {
    const user = auth.currentUser;
    button.hidden = user?.uid === uid;
    if (!user || user.uid !== uid) { status.textContent = "SYNTHETIC ONLY · sign in with the designated test account"; return; }
    try {
      const token = await user.getIdToken();
      if (auth.currentUser !== user) return;
      const response = await fetch("http://127.0.0.1:18086/api/profile-chat/access", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000), credentials: "omit" });
      const data = await response.json();
      if (auth.currentUser !== user) return;
      if (!response.ok || !data.localSession) throw new Error("Access unavailable");
      status.textContent = data.localSession.expiresAt === null ? "EMPTY SYNTHETIC ACCOUNT · zero learning records · paid chat awaiting separate owner approval"
        : `SYNTHETIC ONLY · ${data.localSession.turnsRemaining} turns left · expires ${new Date(data.localSession.expiresAt).toLocaleTimeString()} · ${data.localSession.reason}`;
    } catch { if (auth.currentUser === user) status.textContent = "SYNTHETIC ONLY · bounded chat unavailable or expired"; }
  }
  onAuthStateChanged(auth, user => {
    if (user && user.uid !== uid) { void signOut(auth); return; }
    void update();
  }); setInterval(() => { void update(); }, 10000);
}
