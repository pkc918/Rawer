import { defineConfig, lazyPlugins } from "vite-plus";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
const host = process.env.TAURI_DEV_HOST;
const nativeRoot = fileURLToPath(new URL("./src-tauri", import.meta.url)).replaceAll("\\", "/");
const previewShader = `${nativeRoot}/crates/rawer-engine/src/preview.frag`;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: lazyPlugins(() => [react(), tailwindcss()]),
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@agent": fileURLToPath(new URL("./agent/src", import.meta.url)),
      "@shared": fileURLToPath(new URL("./shared", import.meta.url)),
    },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // Ignore native build churn, but watch the shared preview shader and its
      // parent directories so imported GLSL cannot remain stale during HMR.
      ignored: (path: string) => {
        const normalized = path.replaceAll("\\", "/");
        return (
          normalized.startsWith(`${nativeRoot}/`) &&
          normalized !== previewShader &&
          !previewShader.startsWith(`${normalized}/`)
        );
      },
    },
  },
}));
