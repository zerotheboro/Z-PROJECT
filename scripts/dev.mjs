// One normal local startup; Profile Chat stays credential-free and mock-only.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createConnection } from "node:net";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { createFrontendLoopbackAlias } from "./dev-loopback.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const preload = fileURLToPath(new URL("../test-support/no-dotenv.cjs", import.meta.url));
const directInvocation = Boolean(process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href);
export function chatChildEnvironment(source = process.env) {
  const env = {};
  for (const key of ["SystemRoot", "windir", "ComSpec", "PATHEXT", "OS", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PATH"])
    if (source[key]) env[key] = source[key];
  return { ...env, NODE_ENV: "development", DOTENV_CONFIG_QUIET: "true", METADATA_SERVER_DETECTION: "none" };
}
export async function chatIsListening() {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port: 18086 });
    socket.setTimeout(1500, () => socket.destroy(new Error("Port 18086 probe timed out")));
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", error => error.code === "ECONNREFUSED" ? resolve(false) : reject(error));
  });
}
export async function verifyChatHealth(fetchImpl = fetch) {
  const response = await fetchImpl("http://127.0.0.1:18086/api/profile-chat/health", { signal: AbortSignal.timeout(2000), redirect: "error" });
  const state = response.ok && await response.json();
  const mock = state?.transportMode === "mock" && state.paidInference === "disabled";
  const ownerTrial = state?.transportMode === "live" && state.paidInference === "owner-approved-bounded" && state.trialPolicy === "authenticated-owner-records-1" &&
    state.limits?.attempts === 10 && (state.limits?.durationMs === 3600000 || state.limits?.durationMs === null && state.wallClockExpiration === "owner-removed") && state.limits?.totalReservationMicrousd === 50000;
  if (ownerTrial) {
    const { loadOwnerTrial, ownerTrialTimePolicy } = await import("./profile-chat-owner-trial.mjs");
    const approval = await loadOwnerTrial();
    if (state.limits.durationMs === null && (await ownerTrialTimePolicy(approval)).expiresAt !== null) throw new Error("Owner time amendment unavailable");
  }
  if (!state || state.service !== "edulience-profile-chat" || state.protocolVersion !== 1 || state.connected !== true ||
    !mock && !ownerTrial || state.recordsPolicy !== "none")
    throw new Error("Port 18086 is occupied by an unexpected service. Stop that service explicitly; no process was killed.");
}

export async function startDevelopment({ viteFactory, args = process.argv.slice(2), isListening = chatIsListening, checkHealth = verifyChatHealth, spawnChat = spawn, aliasFactory = createFrontendLoopbackAlias } = {}) {
  if (process.env.NODE_ENV === "production") throw new Error("This launcher is for local development only");
  // Never silently change the browser's authentication/API environment or port.
  const options = { host: "localhost", port: 5173, strictPort: true };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--host") { const host = args[++i]; if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("Loopback development host required"); options.host = host; }
    else if (args[i] === "--port") { const port = Number(args[++i]); if (![5173, 5174].includes(port)) throw new Error("Use localhost port 5173 or 5174"); options.port = port; }
    else if (args[i] !== "--strictPort") throw new Error(`Unsupported development option: ${args[i]}`);
  }
  const useBothLoopbacks = options.host === "localhost";
  if (useBothLoopbacks) options.host = "127.0.0.1";
  let child, vite, alias, stopped = false, closing, onSignal;
  const onMessage = message => { if (message?.type === "shutdown") onSignal?.(); };
  const stop = () => closing ??= (async () => {
    stopped = true;
    if (onSignal) { process.removeListener("SIGINT", onSignal); process.removeListener("SIGTERM", onSignal); process.removeListener("disconnect", onSignal); }
    process.removeListener("message", onMessage);
    await alias?.close(); await vite?.close();
    if (child?.pid !== undefined && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      if (child.connected) child.send({ type: "shutdown" }); else child.kill();
      const force = setTimeout(() => child.kill(), 5000); force.unref();
      await exited; clearTimeout(force);
    }
    if (directInvocation && process.connected) process.disconnect();
  })();
  try {
    if (useBothLoopbacks) alias = await aliasFactory(options.port);
    if (await isListening()) {
      await checkHealth(); console.log("[dev] Reusing verified local Profile Chat on 18086; it remains owned by its original launcher.");
    } else {
      if (!existsSync(path.join(root, "dist-backend/backend/trainingCompletion.js")))
        throw new Error("Local backend bundle is missing. Run npm run build:backend once, then npm run dev. No service or authorization was started.");
      child = spawnChat(process.execPath, ["--require", preload, path.join(root, "scripts/run-local-profile-chat.mjs"), "--serve", "--local-auth-child"],
        { cwd: root, env: chatChildEnvironment(), stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: true });
      let childFailure;
      child.on("error", error => { childFailure = error; });
      child.once("exit", (code, signal) => {
        if (!stopped) { childFailure = new Error(`Profile Chat exited (${signal ?? code}); see its startup log above.`); console.error(`[dev] ${childFailure.message}`); process.exitCode = 1; void stop(); }
      });
      const deadline = Date.now() + 20000;
      while (true) {
        if (childFailure) throw childFailure;
        if (await isListening()) { await checkHealth(); break; }
        if (Date.now() >= deadline) throw new Error("Profile Chat failed to listen on 18086 within 20 seconds; frontend was not started.");
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      if (stopped || childFailure) throw childFailure ?? new Error("Development startup stopped");
      console.log("[dev] Profile Chat ready on 18086. Shared AI credits required for genuine replies; provider authorization is not renewed.");
    }
    const createServer = viteFactory ?? (await import("vite")).createServer;
    vite = await createServer({ root, server: options });
    await vite.listen(); alias?.activate(); vite.printUrls();
    if (useBothLoopbacks) console.log(`[dev] Same Edulience frontend on http://localhost:${options.port}/ (127.0.0.1 and ::1 reserved).`);
    console.log("[dev] Training configuration is unchanged; this launcher does not restart or replace port 18084.");
    onSignal = () => { void stop().catch(error => { console.error(`[dev] Shutdown failed: ${error.message}`); process.exitCode = 1; }); };
    process.once("SIGINT", onSignal); process.once("SIGTERM", onSignal);
    if (process.connected) process.once("disconnect", onSignal);
    process.on("message", onMessage);
    return { stop };
  } catch (error) { await stop(); throw error; }
}
if (directInvocation)
  startDevelopment().catch(error => { console.error(`[dev] Startup failed: ${error.message}`); process.exitCode = 1; });
