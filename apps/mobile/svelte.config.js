import adapter from '@sveltejs/adapter-static';

const config = {
  kit: {
    // The browser demo (apps/demo) builds into its own folder, so a demo build never ends up
    // in the Android app through `cap sync`.
    adapter: adapter({
      pages: process.env.ONEFOLD_BUILD_DIR || 'build',
      assets: process.env.ONEFOLD_BUILD_DIR || 'build',
      fallback: 'index.html'
    }),
    // Empty for the Android app; "/phone" when apps/demo serves this app inside its page.
    paths: { base: process.env.ONEFOLD_BASE_PATH || '' }
  }
};

export default config;
