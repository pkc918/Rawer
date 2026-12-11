import { defineConfig, lazyPlugins } from "vite-plus";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execFileSync } from "node:child_process";
import { isBuiltin } from "node:module";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { version as packageVersion } from "./package.json";
const host = process.env.TAURI_DEV_HOST;
const nativeRoot = fileURLToPath(new URL("./src-tauri", import.meta.url)).replaceAll("\\", "/");
const previewShader = `${nativeRoot}/crates/rawer-engine/src/preview.frag`;

function agentSidecarName() {
  const target =
    process.env.TAURI_ENV_TARGET_TRIPLE ||
    execFileSync("rustc", ["--print", "host-tuple"], { encoding: "utf8" }).trim();
  const architectures: Partial<Record<typeof process.arch, string>> = {
    arm64: "aarch64",
    x64: "x86_64",
  };
  const platforms: Partial<Record<typeof process.platform, string>> = {
    darwin: "apple-darwin",
    linux: "unknown-linux-gnu",
    win32: "pc-windows-msvc",
  };
  const arch = architectures[process.arch];
  const platform = platforms[process.platform];
  if (!arch || !platform || target !== `${arch}-${platform}`) {
    throw new Error(`Build the Rawer Agent for ${target} using native Node.js on that target.`);
  }
  return `rawer-agent-${target}`;
}

// https://vite.dev/config/
export default defineConfig(() => ({
  define: {
    __APP_VERSION__: JSON.stringify(packageVersion),
  },
  plugins: lazyPlugins(() => [react(), tailwindcss()]),
  optimizeDeps: {
    include: [
      "@tensorflow/tfjs-core",
      "@tensorflow/tfjs-converter",
      "@tensorflow/tfjs-backend-cpu",
      "@tensorflow/tfjs-backend-wasm",
    ],
  },
  pack: {
    entry: ["agent/index.ts"],
    outDir: "agent/dist",
    deps: {
      alwaysBundle: (id) => !isBuiltin(id),
      onlyBundle: false,
      onlyImport: [],
    },
    exe: {
      fileName: agentSidecarName,
      outDir: "src-tauri/binaries",
      seaConfig: { execArgvExtension: "none" },
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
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
