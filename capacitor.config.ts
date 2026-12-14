import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.fitforge.app",
  appName: "FitForge",
  webDir: "dist/client",
  server: {
    // Serve the bundled UI from http://localhost so the app can reach a FitForge
    // server over plain HTTP on your home network (e.g. http://192.168.1.20:3001).
    // An https:// server address works too.
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
