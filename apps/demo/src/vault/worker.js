/// <reference lib="webworker" />
import { deviceRouter } from './deviceRoutes.js';
import { problem } from './http.js';
import { ensureSeeded } from './seed.js';
import { handleBucket } from './storageRoutes.js';
import { vaultRouter } from './vaultRoutes.js';

// The demo's service worker: a whole Onefold vault running inside the visitor's browser.
//
// It sits between the three apps and the network. Requests to the vault's API ("/api",
// "/auth"), its storage ("/u/demo/…") and the pretend PC and phone ("/demo-device",
// "/demo-world") are answered here from the browser database. Everything else (the apps'
// own pages and scripts) goes to the network as usual.
//
// Nothing leaves the browser: there is no real vault behind this, and no uploads.

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

sw.addEventListener('install', () => {
  sw.skipWaiting();
});

sw.addEventListener('activate', (event) => {
  // Take over the demo page at once, so it does not need a reload before the apps work.
  event.waitUntil(sw.clients.claim());
});

sw.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== sw.location.origin) return;

  const path = sitePath(url);
  if (isPretendVaultPath(path)) {
    event.respondWith(answer(event.request, url, path));
  } else if (event.request.mode === 'navigate' && isWebsiteRoute(path)) {
    event.respondWith(websitePage());
  }
});

/** The path under the demo's root ("/api/tags" even when the demo lives at "/onefold/"). @param {URL} url */
function sitePath(url) {
  const root = new URL(sw.registration.scope).pathname; // ends with "/"
  return url.pathname.startsWith(root) ? `/${url.pathname.slice(root.length)}` : url.pathname;
}

/** @param {string} path */
function isPretendVaultPath(path) {
  return /^\/(api|auth|demo-device|demo-world)(\/|$)/.test(path) || path.startsWith('/u/');
}

/**
 * Answers one request from the pretend vault.
 * @param {Request} request
 * @param {URL} url
 * @param {string} path
 */
async function answer(request, url, path) {
  try {
    await ensureSeeded();

    if (path.startsWith('/u/')) {
      return await handleBucket(request, path);
    }
    // CORS preflights: everything is same-origin here, so just say yes.
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204 });
    }

    const router = path.startsWith('/demo-') ? deviceRouter : vaultRouter;
    const found = router.find(request.method, path.replace(/\/$/, '') || '/');
    if (!found) return problem(404, 'Not found');
    return await found.handler({ request, url, params: found.params });
  } catch (error) {
    console.error('The demo vault failed to answer', path, error);
    return new Response(JSON.stringify({ code: 'error', message: 'The demo vault hit a problem. Try "Start over".' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// --- The website's pages -----------------------------------------------------------------
//
// The website is a single-page app served from the demo's root. A static host only has files
// for "/" and "/access", so "/browse" or "/image/<id>" opened directly get the app's fallback
// page, which then shows the right screen.

/** @param {string} path */
function isWebsiteRoute(path) {
  return /^\/(browse|random|image)(\/|$)/.test(path);
}

async function websitePage() {
  const response = await fetch(new URL('200.html', sw.registration.scope));

  // Some hosts (Cloudflare Pages) answer "200.html" with a redirect to "/200", which fetch
  // follows. Browsers refuse a followed redirect as the answer to a page load, so hand back a
  // fresh copy of the final answer instead.
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers
  });
}
