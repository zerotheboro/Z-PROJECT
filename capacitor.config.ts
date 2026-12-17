import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "space.edulience.app",
  appName: "Edulience",
  webDir: "dist-android",
  plugins: {
    FirebaseAuthentication: { providers: ["google.com"], skipNativeAuth: true },
    Keyboard: { resize: "body" },
  },
};

export default config;
