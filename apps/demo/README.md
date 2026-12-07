# Onefold live demo

One web page where visitors try all three Onefold apps — the desktop uploader, the phone app and
the website — against a pretend vault that runs entirely in their browser. Nothing is uploaded
anywhere, there is no server to pay for, and nothing can be broken: **Start over** puts every
sample back.

## How it works

```
 demo page (static/index.html)
 ├── iframe /desktop/   the real desktop app, built with --mode demo
 ├── iframe /phone/     the real phone app, built with --mode demo
 └── iframe /browse     the real website, normal build
          │  every request to /api, /auth, /u/…, /demo-device, /demo-world
          ▼
 service worker /sw.js  (src/vault/)  ── the pretend vault, PC and phone, kept in IndexedDB
```

- **The pretend vault** (`src/vault/`) is a service worker that answers the same routes as the
  real backend, with the same checks and answers: who may call what, tag rules, the shuffled
  browse feed, the integrity answer, and S3's rule that an original must hash to its id. The
  rules are in `src/vault/rules.js` and tested in `tests/`.
- **The desktop app** reaches the disk, the Recycle Bin and its Rust commands through Tauri. With
  `--mode demo`, `apps/desktop/vite.config.js` swaps each Tauri package for a stand-in from
  `apps/desktop/src/demo/` (Adapter pattern), which asks the service worker for the pretend PC
  instead. The app's own code is the same as in the real app.
- **The phone app** does the same for Capacitor (`apps/mobile/src/demo/`). Its photo picker and
  Android's "move to trash?" question are shown as look-alikes of Android's own sheets.
- **The website** needs no stand-in: it already talks to `/api` and loads media from `/u/…`.

The samples and where each starts (vault, PC, phone, or spare for the "Add a photo" buttons) are
in `static/demo-samples/manifest.json`. A few start in two places, so visitors see duplicates
being skipped.

## Commands

```bash
npm install
npm run build        # builds the three apps and the service worker into dist/ (about a minute)
npm run build:site   # only the service worker and static/, reusing the app builds
npm run serve        # http://localhost:5180
npm run test         # the pretend vault's rules
npm run samples -- <folder>   # replace the sample pictures (see below)
```

## Publishing

The demo runs at https://onefold.madebyach.dev (Cloudflare Pages, project `onefold`, also at
https://onefold-412.pages.dev). To update
it after `npm run build`:

```bash
npx wrangler pages deploy dist --project-name onefold --branch main
```

`dist/` is a static site. It must be served from the **root** of a domain or subdomain (for
example `https://onefold-demo.example.com/`), because the website calls `/api` and loads media
from `/u/…`. Any free static host works:

- **Cloudflare Pages / Netlify**: build command `cd apps/demo && npm install && npm run build`
  (the three apps need their own `npm install` first), output folder `apps/demo/dist`.
  `static/_redirects` already sends `/browse`, `/random` and `/image/…` to the website.
- **GitHub Pages** with a custom (sub)domain: publish `dist/`. Unknown paths get `404.html`,
  which is a copy of the website's app page.

Then point your portfolio at that address.

## Making it yours

- **Links**: set `SITE_LINKS` at the top of `static/demo-site/demo.js` (source code, the
  walkthrough video, the releases page). Empty links are hidden.
- **Pictures**: `npm run samples -- <folder>` turns a folder of photos and short videos into the
  sample set. File names become tags (`beach-sunset-2.jpg` → `beach`, `sunset`). Use pictures you
  are happy to publish; the current ones are generated illustrations.

## Limits

- Browsers that turn off service workers (some private windows) see a short message instead.
- The apps keep their real size and are scaled down on small screens; the demo is easiest on a
  computer.
- Each visitor has their own pretend vault, kept in their browser until they press Start over.
