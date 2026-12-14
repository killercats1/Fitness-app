import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "client",
  plugins: [react()],
  build: { outDir: "../dist/client", emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { "/api": { target: `http://localhost:${process.env.PORT ?? 3001}`, changeOrigin: false } },
  },
  test: { root: ".", include: ["server/**/*.test.ts", "shared/**/*.test.ts"], environment: "node" },
} as any);
