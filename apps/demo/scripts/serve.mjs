// Serves apps/demo/dist on http://localhost:5180, the way a static host would, to try the demo
// before publishing it. Unknown paths get 404.html, like GitHub Pages.
//
// Usage:  npm run serve   (after npm run build)

import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'dist');
const port = Number(process.env.PORT || 5180);

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

/** The file for a URL path: the file itself, or index.html inside a folder. @param {string} urlPath */
function findFile(urlPath) {
  const target = path.normalize(path.join(dist, decodeURIComponent(urlPath)));
  if (!target.startsWith(dist)) return null; // no "../" outside dist
  if (existsSync(target) && statSync(target).isFile()) return target;
  const index = path.join(target, 'index.html');
  if (existsSync(index)) return index;
  const html = `${target}.html`; // SvelteKit writes "/access" as access.html
  return existsSync(html) ? html : null;
}

createServer((request, response) => {
  const urlPath = new URL(request.url || '/', 'http://localhost').pathname;

  // "/desktop" → "/desktop/", as static hosts do, so the app's relative paths work.
  if (!urlPath.endsWith('/') && !path.extname(urlPath) && existsSync(path.join(dist, urlPath, 'index.html'))) {
    response.writeHead(301, { Location: `${urlPath}/` });
    response.end();
    return;
  }

  const file = findFile(urlPath);
  const status = file ? 200 : 404;
  const body = readFileSync(file || path.join(dist, '404.html'));
  response.writeHead(status, {
    'Content-Type': TYPES[path.extname(file || '.html')] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  response.end(body);
}).listen(port, () => {
  console.log(`Onefold demo on http://localhost:${port}`);
});
