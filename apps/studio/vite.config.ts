import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: process.env.TEMBRIC_STUDIO_SERVER_URL ?? "http://127.0.0.1:4311",
        changeOrigin: true
      }
    }
  }
});
