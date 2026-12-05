// Local read-only adapter; reuse existing validators without browser/Firebase UI imports.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
await build({ absWorkingDir: fileURLToPath(new URL("../", import.meta.url)), entryPoints: ["src/services/profileChatHistory.ts"], outfile: "dist-backend/profileChatHistory.js",
  bundle: true, platform: "node", format: "esm", target: "node22", packages: "external" });
await build({ absWorkingDir: fileURLToPath(new URL("../", import.meta.url)), entryPoints: ["src/services/profileChatGuidance.ts"], outfile: "dist-backend/profileChatGuidance.js",
  bundle: true, platform: "node", format: "esm", target: "node22", packages: "external" });
await build({ absWorkingDir: fileURLToPath(new URL("../", import.meta.url)), stdin: { contents: 'export { validateAIRecommendationAccess } from "./src/services/aiRecommendationAccess.ts"; export { DEFAULT_RECOMMENDATION_API_BASE, resolveRecommendationApiBase } from "./src/services/recommendationApi.ts";', resolveDir: fileURLToPath(new URL("../", import.meta.url)) }, outfile: "dist-backend/aiRecommendationAccess.js",
  bundle: true, platform: "node", format: "esm", target: "node22", packages: "external" });
