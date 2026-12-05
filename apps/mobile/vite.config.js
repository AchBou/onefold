import { sveltekit } from '@sveltejs/kit/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The browser demo (apps/demo) builds this app with `--mode demo`. The Capacitor packages are
// then swapped for stand-ins from src/demo/ that act like an Android phone inside a web page,
// against the demo's pretend vault and gallery. The app's own code is unchanged.
const demoFile = (/** @type {string} */ path) => fileURLToPath(new URL(`./src/demo/${path}`, import.meta.url));
const demoAliases = [
  { find: /^@capacitor\/core$/, replacement: demoFile('capacitor/core.js') },
  { find: /^@capacitor\/app$/, replacement: demoFile('capacitor/app.js') }
];

export default defineConfig(({ mode }) => ({
  plugins: [sveltekit()],
  resolve: {
    alias: mode === 'demo' ? demoAliases : []
  }
}));
