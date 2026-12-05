// Tauri doesn't have a Node.js server to do proper SSR
// so we will use adapter-static to prerender the app (SSG)
// See: https://v2.tauri.app/start/frontend/sveltekit/ for more info
import adapter from "@sveltejs/adapter-static";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  kit: {
    // The browser demo (apps/demo) builds into its own folder, so a demo build never ends up
    // in the Tauri app.
    adapter: adapter({ pages: process.env.ONEFOLD_BUILD_DIR || "build", assets: process.env.ONEFOLD_BUILD_DIR || "build" }),
    // Empty for the Tauri app; "/desktop" when apps/demo serves this app inside its page.
    paths: { base: process.env.ONEFOLD_BASE_PATH || "" },
  },
};

export default config;
