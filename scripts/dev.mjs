// Native Chat uses the same API origin as Suggestion. No Chat child process,
// local trial, bridge handshake or provider authorization is started here.
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { createFrontendLoopbackAlias } from "./dev-loopback.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directInvocation = Boolean(process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href);
export function developmentChatMode() { return "native"; }
export async function startDevelopment({ viteFactory, args = process.argv.slice(2), aliasFactory = createFrontendLoopbackAlias } = {}) {
  if (process.env.NODE_ENV === "production") throw new Error("This launcher is for local development only");
  const options = { host: "localhost", port: 5173, strictPort: true };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--host") { const host = args[++i]; if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("Loopback development host required"); options.host = host; }
    else if (args[i] === "--port") { const port = Number(args[++i]); if (![5173, 5174].includes(port)) throw new Error("Use localhost port 5173 or 5174"); options.port = port; }
    else if (args[i] !== "--strictPort") throw new Error(`Unsupported development option: ${args[i]}`);
  }
  const useBothLoopbacks = options.host === "localhost";
  if (useBothLoopbacks) options.host = "127.0.0.1";
  let vite, alias, closing, onSignal;
  const onMessage = message => { if (message?.type === "shutdown") onSignal?.(); };
  const stop = () => closing ??= (async () => {
    if (onSignal) { process.removeListener("SIGINT", onSignal); process.removeListener("SIGTERM", onSignal); process.removeListener("disconnect", onSignal); }
    process.removeListener("message", onMessage);
    await alias?.close(); await vite?.close();
    if (directInvocation && process.connected) process.disconnect();
  })();
  try {
    if (useBothLoopbacks) alias = await aliasFactory(options.port);
    const createServer = viteFactory ?? (await import("vite")).createServer;
    vite = await createServer({ root, server: options });
    await vite.listen(); alias?.activate(); vite.printUrls();
    console.log("[dev] Chat and Suggestion share the configured API origin. No separate Chat service is started.");
    if (useBothLoopbacks) console.log(`[dev] Edulience: http://localhost:${options.port}/`);
    console.log("[dev] Existing backend processes and authorizations are unchanged.");
    onSignal = () => { void stop().catch(error => { console.error(`[dev] Shutdown failed: ${error.message}`); process.exitCode = 1; }); };
    process.once("SIGINT", onSignal); process.once("SIGTERM", onSignal);
    if (process.connected) process.once("disconnect", onSignal);
    process.on("message", onMessage);
    return { stop };
  } catch (error) { await stop(); throw error; }
}
if (directInvocation)
  startDevelopment().catch(error => { console.error(`[dev] Startup failed: ${error.message}`); process.exitCode = 1; });
