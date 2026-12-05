// Builds the live demo into apps/demo/dist, a folder any static host can serve:
//
//   dist/                the website (its normal build), with the demo page as index.html
//   dist/desktop/        the desktop app, built with its Tauri stand-ins (--mode demo)
//   dist/phone/          the phone app, built with its Capacitor stand-ins (--mode demo)
//   dist/sw.js           the pretend vault (src/vault/), bundled into one service worker
//   dist/demo-samples/   the sample photos, and the rest of static/
//
// Usage:  npm run build              everything
//         npm run build:site         only the service worker and static/ (reuses the app builds)
//
// The demo must be served from the root of a site (e.g. https://onefold-demo.example.com/),
// because the website calls "/api" and loads media from "/u/…".

import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as bundle } from 'esbuild';

const demoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const appsRoot = path.dirname(demoRoot);
const dist = path.join(demoRoot, 'dist');
const appBuilds = path.join(demoRoot, '.app-builds');
const siteOnly = process.argv.includes('--site-only');

/** Settings that point every app at the pretend vault, whatever is in a local .env file. */
const DEMO_ENV = {
  PUBLIC_API_BASE_URL: '/api',
  PUBLIC_CLOUDFRONT_BASE_URL: '/',
  PUBLIC_USE_MOCK_GALLERY: 'false',
  VITE_API_BASE_URL: '',
  VITE_WRITE_API_KEY: ''
};

/**
 * Builds one app with Vite into .app-builds/<name>.
 * @param {{ name: string, folder: string, basePath: string, mode?: string }} app
 */
function buildApp({ name, folder, basePath, mode }) {
  console.log(`\n— Building the ${name} (${mode ? `--mode ${mode}` : 'normal build'})`);
  execSync(`npx vite build${mode ? ` --mode ${mode}` : ''}`, {
    cwd: path.join(appsRoot, folder),
    stdio: 'inherit',
    env: {
      ...process.env,
      ...DEMO_ENV,
      ONEFOLD_BASE_PATH: basePath,
      ONEFOLD_BUILD_DIR: path.join(appBuilds, name)
    }
  });
}

/** The phone build reads a generated config; make sure it carries no vault address. */
function writeBlankPhoneConfig() {
  const file = path.join(appsRoot, 'mobile', 'src', 'lib', 'generated', 'privateConfig.js');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, 'export const mobilePrivateConfig = {\n  "apiBaseUrl": ""\n};\n');
}

async function main() {
  if (!siteOnly) {
    rmSync(appBuilds, { recursive: true, force: true });
    buildApp({ name: 'web', folder: 'web', basePath: '' });
    buildApp({ name: 'desktop', folder: 'desktop', basePath: '/desktop', mode: 'demo' });
    writeBlankPhoneConfig();
    buildApp({ name: 'phone', folder: 'mobile', basePath: '/phone', mode: 'demo' });
  } else if (!existsSync(appBuilds)) {
    throw new Error('No app builds yet: run `npm run build` once first.');
  }

  console.log('\n— Putting the demo together in dist/');
  rmSync(dist, { recursive: true, force: true });
  cpSync(path.join(appBuilds, 'web'), dist, { recursive: true });
  cpSync(path.join(appBuilds, 'desktop'), path.join(dist, 'desktop'), { recursive: true });
  cpSync(path.join(appBuilds, 'phone'), path.join(dist, 'phone'), { recursive: true });

  // The demo page replaces the website's "/" (which only forwards to /browse anyway).
  cpSync(path.join(demoRoot, 'static'), dist, { recursive: true });

  // GitHub Pages answers unknown paths with 404.html: let that be the website's app page too.
  copyFileSync(path.join(dist, '200.html'), path.join(dist, '404.html'));

  await bundle({
    entryPoints: [path.join(demoRoot, 'src', 'vault', 'worker.js')],
    outfile: path.join(dist, 'sw.js'),
    bundle: true,
    format: 'iife',
    target: 'es2022',
    legalComments: 'none'
  });

  console.log(`\nDone: ${path.relative(process.cwd(), dist)} (try it with \`npm run serve\`)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
