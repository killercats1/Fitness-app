import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.fitforge.app",
  appName: "FitForge",
  webDir: "dist/client",
  // The app is self-contained (no FitForge server). It only talks to the Anthropic API
  // and GitHub (for update checks), both over HTTPS.
  server: {
    androidScheme: "https",
  },
};

export default config;
