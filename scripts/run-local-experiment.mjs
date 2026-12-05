// Explicit opt-in, isolated Vite root. No production build or paid provider.
import { build } from "esbuild";
import { createServer as httpServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { once } from "node:events";
if (process.env.NODE_ENV === "production" || process.argv.slice(2).join(" ") !== "--synthetic-only") throw new Error("Explicit --synthetic-only required; this workspace cannot enroll real students or run in production");
const root = fileURLToPath(new URL("../", import.meta.url)), privateDirectory = path.join(root, ".local-experiment-state");
await mkdir(privateDirectory, { recursive: true });
const bundle = path.join(privateDirectory, "catalog.mjs");
await build({ absWorkingDir: root, entryPoints: ["local-experiment/catalog.ts"], outfile: bundle, platform: "node", format: "esm", bundle: true, packages: "external" });
const catalog = await import(pathToFileURL(bundle).href);
const { createResearchApp, createResearchStore } = await import("../local-experiment/server.mjs");
const app = createResearchApp({ catalog, store: await createResearchStore(privateDirectory) });
const server = httpServer(app);
// Reserve the one experiment port before starting the dev compiler. Never kill
// another listener, replace normal localhost, or fall forward to another port.
server.listen({ host: "127.0.0.1", port: 5185, exclusive: true }); await once(server, "listening");
let vite;
try {
  const { createServer } = await import("vite"), { default: react } = await import("@vitejs/plugin-react");
  vite = await createServer({ configFile: false, envDir: false, root: path.join(root, "local-experiment"), publicDir: false,
    cacheDir: path.join(root, "local-experiment/node_modules/.vite"),
    plugins: [{ name: "private-research-no-production-firebase", enforce: "pre", async load(id) {
      if (path.resolve(id.split("?")[0]) === path.join(root, "src/firebase.ts")) {
        const { readFile } = await import("node:fs/promises");
        return readFile(path.join(root, "local-experiment/noExternalServices.ts"), "utf8");
      }
    } }, react()], server: { middlewareMode: true, hmr: { server }, fs: { allow: [root], deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local-profile-chat-state/**", "**/.local-experiment-state/**"] } } });
  app.use(vite.middlewares);
} catch (error) { server.close(); throw error; }
console.log("Private synthetic experiment: http://127.0.0.1:5185/\nFixture aliases: synth-01 to synth-24, researcher. Password: local-rehearsal-only\nNo real enrollment, normal Profile writes, paid inference or rewards.");
let closing;
const close = () => closing ??= (async () => { await vite.close(); server.closeAllConnections(); await new Promise(done => server.close(done)); })();
process.once("SIGINT", () => void close()); process.once("SIGTERM", () => void close());
if (process.connected) process.once("disconnect", () => void close());
