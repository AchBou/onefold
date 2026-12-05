import adapter from '@sveltejs/adapter-static';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	kit: {
		// The browser demo (apps/demo) builds into its own folder, next to its other files.
		adapter: adapter({
			pages: process.env.ONEFOLD_BUILD_DIR || 'build',
			assets: process.env.ONEFOLD_BUILD_DIR || 'build',
			fallback: '200.html'
		}),
		prerender: {
			entries: ['/', '/access'],
			handleUnseenRoutes: 'ignore'
		}
	}
};

export default config;
