import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  build: {
    outDir: "../dist/public",
    emptyOutDir: true
  },
  server: {
    proxy: {
      "/api": "http://localhost:4174"
    }
  }
});
