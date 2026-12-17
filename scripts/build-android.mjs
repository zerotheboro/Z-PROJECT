import { build } from "vite";
import react from "@vitejs/plugin-react";
import { rename } from "node:fs/promises";
import { resolve } from "node:path";

// Keep the native package independent of local emulator and preview flags.
for (const key of Object.keys(process.env)) {
  if (key.startsWith("VITE_")) delete process.env[key];
}
process.env.VITE_ANDROID_BUILD = "1";
await build({
  configFile: false,
  envDir: false,
  plugins: [react()],
  base: "/",
  build: {
    outDir: "dist-android",
    rollupOptions: { input: resolve("android.index.html") },
  },
});
await rename(resolve("dist-android/android.index.html"), resolve("dist-android/index.html"));
