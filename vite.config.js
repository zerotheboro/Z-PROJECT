import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react(), {
    name: "local-experiment-preview",
    apply: "serve",
    async configureServer(server) {
      const [{ default: express }, { mountOwnerExperimentPreview }] = await Promise.all([
        import("express"), import("./ownerExperimentPreview.js")
      ]);
      const app = express();
      app.use(express.json({ limit: "16kb" }));
      mountOwnerExperimentPreview(app, {
        localDevelopment: true,
        loadCatalog: () => server.ssrLoadModule("/local-experiment/catalog.ts")
      });
      server.middlewares.use(app);
    }
  }],
  base: "/",
  // Preserve Vite's default secret-file exclusions and never serve private
  // backend allowance receipts through the development website.
  server: {
    watch: { ignored: ["**/local-experiment/**", "**/.local-experiment-state/**"] },
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local-profile-chat-state/**", "**/.local-experiment-state/**", "**/local-experiment/**"] }
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        memory_palace: resolve(__dirname, "Memory_palace.html"),
        interleaving: resolve(__dirname, "Interleaving.html"),
      },
    },
  },
});

