// Starting a transport is not permission to activate or renew an AI session.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createMockProfileChatSession } from "./profile-chat-development.mjs";

export async function resumeLocalMockSession(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code !== "ENOENT") throw error; entries = []; }
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-zA-Z0-9_-]{8,100}$/.test(entry.name)) continue;
    const folder = path.join(directory, entry.name);
    let manifest;
    try { manifest = JSON.parse(await readFile(path.join(folder, "session.json"), "utf8")); }
    catch (error) { if (error.code === "ENOENT") continue; throw new Error("Stored mock session is unreadable; no renewal attempted", { cause: error }); }
    if (manifest.ownerUid !== undefined) continue; // Do not broaden old owner-only sessions.
    if (manifest.id !== entry.name || manifest.authentication !== "configured-firebase-projects" || manifest.mode !== "mock" ||
      manifest.paidInference !== "disabled" || manifest.recordsPolicy !== "none" || !Number.isSafeInteger(manifest.activatedAt))
      throw new Error("Stored mock session is invalid; no renewal attempted");
    candidates.push({ folder, manifest });
  }
  // Never fall back to an older authorization when the newest is closed/expired.
  candidates.sort((a, b) => b.manifest.activatedAt - a.manifest.activatedAt || a.manifest.id.localeCompare(b.manifest.id));
  if (!candidates.length) return {
    manifest: { mode: "mock", paidInference: "disabled", recordsPolicy: "none", activatedAt: null, expiresAt: null },
    status: async () => ({ available: false, reason: "disabled", mode: "mock", expiresAt: null }),
    client: { responses: { create() { throw new Error("No mock session has been activated"); } } }
  };
  const selected = candidates[0];
  return createMockProfileChatSession({ directory: selected.folder, id: selected.manifest.id, durationMs: selected.manifest.durationMs, allowCreate: false });
}
