# Onefold

**Free up your phone and PC without losing anything.** Onefold keeps one copy of every photo and video in a private cloud you own, checks it byte for byte, and only then takes the file off your device.

- **One copy of each.** Every file is identified by its SHA-256 hash, so duplicates are detected before they upload and never stored twice.
- **Safe to delete.** The desktop app moves a file to the Recycle Bin, and the phone app deletes it from the gallery, only after the server confirms the original and its thumbnail are stored and match the hash.
- **Yours.** Onefold is self-hosted: it deploys into your own AWS account. Nobody else holds your files.
- **Rediscover.** Browse everything as a shuffled feed, filter by tags, and rediscover old photos.

**[Try the live demo](https://onefold-412.pages.dev)**: the desktop uploader, the phone app and the website, side by side in your browser, against a pretend vault. Nothing to install and nothing leaves your browser. Downloads are on the [Releases](https://github.com/AchBou/onefold/releases) page.

> Status: early. Onefold is forked from a private single-user project. It runs today as a self-hosted, single-user vault. See [docs/tasks.md](docs/tasks.md) for the roadmap.

Onefold is a hash-based media library with three clients and one shared backend:

- `apps/web/`: passphrase-protected SvelteKit web vault for browsing, random discovery, and single-item viewing
- `apps/mobile/`: private Capacitor + SvelteKit mobile client for browse plus upload
- `apps/desktop/`: private Tauri desktop uploader for folder watching, duplicate detection, repair, and thumbnail generation
- `backend/`: AWS SAM backend for metadata, random browse, asset integrity, and presigned uploads
- `apps/demo/`: a live demo of all three apps in one page, against a pretend vault that runs in the browser (no AWS needed; see [apps/demo/README.md](apps/demo/README.md))

## Current State

The current implementation is centered on SHA-256 content hashes:

- DynamoDB metadata uses `id` as the canonical identifier.
- Everything belongs to an owner, so a vault can hold several people later without moving data. Today there is one default owner.
- Original media lives at `u/<ownerId>/files/<hash>.<ext>`, JPEG thumbnails at `u/<ownerId>/thumbnails/thumbnail-<hash>.jpeg`.
- Items are keyed by `ownerId` + `id`; browse reads a DynamoDB `OwnerStatusIndex` on `ownerId` + `status`.
- Upload clients never use AWS credentials directly; they request backend-issued presigned S3 URLs.

Implemented user-facing flows:

- Web vault browse at `/browse` with cursor-based randomized infinite scroll
- Web vault random item view at `/random`
- Web vault single-item detail at `/image/[id]`
- Mobile app that opens on Browse (shuffled grid, viewer over it) with an Add tab for uploads
- Mobile duplicate-aware upload queue with retry, cancel, and repair behavior
- Desktop folder watch flow with duplicate detection, repair, and manual thumbnail regeneration
- Backend asset integrity endpoint for checking metadata, original, and thumbnail presence

## Repository Layout

```text
apps/web/
apps/mobile/
apps/desktop/
apps/demo/
backend/
docs/
```

Legacy backend folders and older local scripts have been removed in favor of the current `backend/`, `apps/mobile/`, and `apps/desktop/` structure.

## Deploy Your Own Vault

You need an AWS account, the AWS SAM CLI, Node.js 22 and AWS credentials (`aws configure`).

```bash
cd backend
npm install
npm run deploy
```

It asks for a region and the passphrase that will open your vault, creates everything in your account (storage, database, API, website), and prints your vault's address and the API URL to put in the desktop and phone apps. Running it again updates the vault and keeps your data. See [backend/README.md](backend/README.md#deployment) for options such as your own domain.

## Quick Start


Frontend:

```bash
cd apps/web
npm install
npm run dev
```

Desktop uploader:

```bash
cd apps/desktop
npm install
npm run ffmpeg:ensure
npm run dev
npm run tauri -- dev
```

Mobile app:

```bash
cd apps/mobile
npm install
npm run dev
npm run cap:sync
```

Backend:

```bash
cd backend
npm install
npm run test
npm run build
sam local start-api
```

## Runtime Configuration

Frontend public env, optional same-origin overrides:

- `PUBLIC_API_BASE_URL`
- `PUBLIC_CLOUDFRONT_BASE_URL`

Desktop app: nothing to configure. On first launch it asks for your vault's address and passphrase. `VITE_API_BASE_URL` in `.env` is an optional default for development.

Phone app: nothing to configure either. On first launch it asks for your vault's address, then the passphrase. An optional `apps/mobile/mobile.private.json` (`apiBaseUrl`) builds in a starting address for development.

Backend: every SAM parameter has a default. The stack creates its own buckets and tables and reads its secrets from Secrets Manager by name (`<stack>/app-secrets`, see `backend/README.md`).

## Verification

Use checks that match the area changed:

- `apps/web/`: `npm run build`, `npm run test`
- `apps/mobile/`: `npm run check`, `npm run cap:sync`
- `apps/desktop/`: `npm run check`, `npm run build`, `npm run tauri -- build`
- `apps/desktop/src-tauri/`: `cargo check`
- `backend/`: `npm run test`, `npm run build`

## Documentation Map

- [AGENTS.md](AGENTS.md): repository instructions for coding agents
- [apps/web/README.md](apps/web/README.md): web vault behavior and deployment
- [apps/mobile/README.md](apps/mobile/README.md): private mobile client behavior and setup
- [apps/desktop/README.md](apps/desktop/README.md): desktop uploader behavior and setup
- [backend/README.md](backend/README.md): backend routes, config, and deployment
- [docs/upload-contract.md](docs/upload-contract.md): shared upload rules for desktop and mobile
- [docs/mobile-api-reference.md](docs/mobile-api-reference.md): mobile-facing API reference
- [docs/security.md](docs/security.md): current security and S3 notes
- [docs/tasks.md](docs/tasks.md): current status and remaining backlog

## License

Onefold is released under the [MIT license](LICENSE). Windows desktop builds ship a GPL-licensed
`ffmpeg.exe` for video thumbnails; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
