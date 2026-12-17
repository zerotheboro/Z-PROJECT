// Build the existing private catalog for server-side owner walkthroughs only.
// Never place this bundle or its answer keys in Vite's public output.
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

await mkdir(new URL("../dist-backend/backend/", import.meta.url), { recursive: true });
await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  entryPoints: [fileURLToPath(new URL("../local-experiment/catalog.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("../dist-backend/backend/ownerExperimentCatalog.js", import.meta.url)),
  platform: "node",
  target: "node22",
  format: "esm",
  bundle: true,
  packages: "external"
});
