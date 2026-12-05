import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { fileURLToPath } from "node:url";

const host = process.env.TAURI_DEV_HOST;

// The browser demo (apps/demo) builds this app with `--mode demo`. Each Tauri package is then
// swapped for a stand-in from src/demo/ that works in a plain browser tab, against the demo's
// pretend vault and PC. The app's own code is unchanged.
const demoFile = (/** @type {string} */ path) => fileURLToPath(new URL(`./src/demo/${path}`, import.meta.url));
const demoAliases = [
  { find: /^@tauri-apps\/api\/core$/, replacement: demoFile("tauri/core.js") },
  { find: /^@tauri-apps\/plugin-fs$/, replacement: demoFile("tauri/fs.js") },
  { find: /^@tauri-apps\/(api\/path|plugin-dialog|plugin-http|plugin-opener)$/, replacement: demoFile("tauri/small.js") },
];

// https://vitejs.dev/config/
export default defineConfig(async ({ mode }) => ({
  plugins: [sveltekit()],

  resolve: {
    alias: mode === "demo" ? demoAliases : [],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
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
      // 3. tell vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
