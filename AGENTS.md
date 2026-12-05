# Agent Instructions

This repository contains Onefold, a self-hosted private media vault that stores one copy of each photo and video and safely frees space on devices. Use this file as the first stop for agent context before changing code.

## Repository Layout

- `apps/web/` is the SvelteKit web vault (passphrase-protected) for browsing, viewing a single item, and Rediscover (random).
- `apps/mobile/` is the private Capacitor + SvelteKit mobile client. On first launch it asks which vault (checked with `GET /auth/vault`), then the passphrase; "Change" on the unlock screen picks another vault. After unlocking it opens on Browse; a Browse/Add switch in the header leads to uploads.
- `apps/desktop/` is the Tauri 2 desktop uploader app. It watches a local folder, hashes image files, checks backend metadata for duplicates, uploads originals and thumbnails through server-issued presigned URLs, and never talks to AWS directly. Once the server confirms an item is complete, it can move the local file to the Recycle Bin (`move_uploaded_to_recycle_bin` re-hashes the file and only touches files directly in the synced folder), so files do not stay duplicated on the PC. "After upload: Move to Recycle Bin" is the default; in that mode files a scan finds already in the vault, and repaired files, leave the PC too.
- `apps/demo/` is the public live demo: one page with the three apps in frames, against a pretend vault that runs in the visitor's browser (a service worker in `src/vault/`). See `apps/demo/README.md`.
- `backend/` is the AWS SAM backend. It defines Lambda handlers, API Gateway HTTP routes, DynamoDB access, sample events, and Jest tests.
- `docs/` contains project planning notes and improvement tasks.
- `.junie/` contains IDE/assistant-facing development guidelines.

Legacy backend folders such as root `functions/`, old root `serverless/template.yaml`, and old local Node scripts were removed in favor of `backend/`, `apps/desktop/`, and `apps/mobile/`.

## Common Commands

Run commands from the directory listed.

Frontend:

```bash
cd apps/web
npm install
npm run dev
npm run build
npm run check
npm run test        # unit tests (node --test)
npm run test:e2e    # Playwright, on the built site with the mock gallery
npm run lint
```

Desktop app:

```bash
cd apps/desktop
npm install
npm run ffmpeg:ensure
npm run dev
npm run check
npm run test        # upload-safety rules (node --test)
npm run tauri -- dev
npm run tauri -- build
```

Mobile app:

```bash
cd apps/mobile
npm install
npm run dev
npm run build
npm run check
npm run test
npm run cap:sync
npm run cap:open:android
```

Live demo:

```bash
cd apps/demo
npm install
npm run build       # builds web, desktop (--mode demo) and phone (--mode demo) into dist/
npm run build:site  # only the service worker and static/, reusing the app builds
npm run serve       # http://localhost:5180
npm run test        # the pretend vault's rules
```

Serverless app:

```bash
cd backend
npm install
npm run test
npm run build       # sam build via npm, so SAM finds the project's esbuild
sam local start-api
npm run deploy      # secrets, sam deploy and the website, in one go
```

## Current Runtime Contracts

- DynamoDB items use `id` as the content hash. `id` is the only canonical identifier in current frontend and backend contracts.
- Everything belongs to an owner (`backend/src/config/owners.mjs`; one default owner, `owner`, for now). The SAM stack owns the DynamoDB items table: key `ownerId` (partition) + `id` (sort, the content hash), and `OwnerStatusIndex` on `ownerId` + `status` for browse and the Deleted view. Every caller carries an `ownerId` and every read or write passes it.
- Original files live at S3/CloudFront path `u/<ownerId>/files/<hash>.<ext>`, thumbnails at `u/<ownerId>/thumbnails/thumbnail-<hash>.jpeg`. Only `backend/src/items/storage.mjs` builds these keys: the website gets `fileKey`/`thumbnailKey` in API answers (falling back to the old `files/` layout for answers without them), and the apps get signed URLs. API answers never include `ownerId`.
- The frontend defaults to same-origin `/api` and `/` for API and media paths. `PUBLIC_API_BASE_URL` and `PUBLIC_CLOUDFRONT_BASE_URL` are optional overrides for non-standard deployments.
- The serverless app requires `LOOKUP_TABLE`, `BUCKET_NAME`, `BUCKET_REGION`, and `CORS_ALLOWED_ORIGINS` at runtime; the stack sets them from its own resources. Secrets (origin secret, mobile token secret, passphrase hash) are read at runtime from the Secrets Manager secret named in `APP_SECRETS_SECRET_ARN` (`<stack>/app-secrets`) via `src/config/app-secrets.mjs`; do not reintroduce `{{resolve:secretsmanager}}` env vars on Lambdas.
- Self-hosting: every `template.yaml` parameter has a default and the template holds nothing from one person's account (a unit test checks both). The stack creates its buckets and tables; secrets are found by name and created by `scripts/bootstrap-secrets.mjs`. `npm run deploy` (`scripts/deploy.mjs`) runs bootstrap, `sam deploy` and the website upload. Keep new settings optional with a sensible default.
- The mobile app needs no build config: the vault address is typed on first launch and saved on the phone. `apiBaseUrl` in the optional `mobile.private.json` is only a starting address. It holds no API key: browse and upload both use the bearer session from the passphrase login, and the upload queue pauses while the vault is locked.
- Upload, metadata, and integrity routes accept a paired device token or a mobile session token. Tags, delete, restore and device management need a paired device. Desktop PCs pair once with the passphrase (`POST /auth/devices`) and keep their own token (`apps/desktop/src/lib/vault/deviceSession.svelte.js`); there is no shared write key.
- Items may carry `tags` (a sorted list of lowercase strings, rules in `src/lib/tags.mjs`, mirrored in the desktop `src/lib/tags/tagRules.js`). Tagging is desktop-only: `PATCH /api/assets/{id}/tags` and tags on `POST /api` need a paired device. Browse routes accept `tags=a,b` (items with all of them) or `untagged=1`. `GET /api/mobile/tags` and `GET /api/desktop/tags` list tags with counts; `GET /api/desktop/browse/random` feeds the desktop Watch tab. The phone only shows and filters tags.
- Presigned uploads of originals carry `x-amz-checksum-sha256` derived from the id, so S3 rejects bodies that do not hash to their id. Clients must send the headers returned by `/api/uploads/sign`.
- The desktop uploader needs no build-time config: on first launch it asks for the vault address (checked with `GET /auth/vault`, saved in local storage by `src/lib/vault/vaultAddress.svelte.js`), then pairs with the passphrase. `VITE_API_BASE_URL` in `.env` is an optional default for development builds. Every request URL comes from `buildApiUrl`/`buildAuthUrl` in `vaultAddress.svelte.js`. Its window runs under a CSP (`app.security.csp` in `tauri.conf.json`): media may only come from the app, local files through the asset protocol, `blob:` and `https://*.amazonaws.com`, and network calls go through the Tauri HTTP plugin. Add a source there before loading media from anywhere new.
- On Windows, the desktop uploader fetches `src-tauri/binaries/ffmpeg.exe` on demand via `npm run ffmpeg:ensure`. `npm run tauri -- dev` and `npm run tauri -- build` run that step automatically. On non-Windows, the ensure script is a no-op and the Rust command falls back to `ffmpeg` on `PATH`.
- The upload bucket is created by the stack in its region (versioned, old versions kept 30 days); its CORS allows `http://localhost:1420` and `:5173` for browser development only.

## Environment And AWS Notes

Desktop app vault address: `apps/desktop/src/lib/vault/vaultAddress.svelte.js` (rules for typed addresses in `vaultUrl.js`, tested).
Mobile app vault address: `apps/mobile/src/lib/vault/vaultAddress.svelte.js` (`vaultUrl.js` is a copy of the desktop one; keep them alike). The optional `mobile.private.json` is copied into `src/lib/generated/privateConfig.js` by `npm run dev`/`build`.

Supported Vite env vars (optional):

- `VITE_API_BASE_URL`: default vault address for development builds

Frontend deployment is automated through `.github/workflows/web-deploy.yml`. It builds `apps/web/`, syncs `apps/web/build/` to the frontend S3 bucket, and invalidates the frontend CloudFront distribution using the GitHub OIDC role in `FRONTEND_DEPLOY_ROLE_ARN`.

Do not commit real AWS credentials, local `.env` files, generated SAM build folders, `node_modules`, or Tauri build output. If adding config examples, use placeholder values.

## Implementation Guidance

- Look and feel: follow `docs/design.md`. The three apps share one set of colour tokens (website `static/styles/theme.css`, desktop `src/lib/styles/theme.css`, phone `src/lib/styles/app.css`); use the tokens instead of fixed colours and change a token in all three. Fixed colours are only for things over photos or on the always-dark viewer. No downloaded fonts.
- Prefer existing SvelteKit and Svelte 5 patterns in each app. The desktop uploader uses Svelte runes such as `$state`.
- Desktop layout: `routes/+page.svelte` chooses the first-run screens (`lib/components/setup/`: vault address, then pairing) or the uploader. State and work live in small store classes (Svelte 5 runes): `lib/uploader/` has `FileStatusBook` (what is known about each file, which list tab it is in), `WatchedFolder` (choosing, listing, watching and checking the folder), `UploadTags` and `UploadActions` (upload, repair, cover, delete, batches, leaving the PC); `lib/watch/` has `WatchFeed` and `DeletedItems` for the Watch tab. `UploaderApp.svelte` and `WatchView.svelte` create the stores, ask before deleting or moving files, and pass props to the pieces in `lib/components/uploader/` and `lib/components/watch/`, which only display props and report clicks (a `FileRow` gets a `row` state object and an `actions` object). Other code is grouped by feature: `lib/vault/` talks to the vault (`vaultApi.js` facade, integrity, items, tags, uploads), `lib/media/` works on local files through Tauri (hashing, header check, thumbnails, video previews), `lib/tags/tagRules.js` holds the tag rules. Pure helpers (`lib/uploader/fileInfo.js`, `workerPool.js`, `uploadSafety.js`) are tested in `tests/`; shared buttons and badges are in `lib/styles/controls.css`.
- Keep frontend API response parsing compatible with both current object payloads and older string payloads where the code already does so.
- The frontend browse page now uses `GET /api/browse/random` with cursor-based infinite scroll. Preserve the cursor contract when iterating on browse.
- The website opens straight on Browse. Items open in `MediaViewer` over the grid through shallow routing (`pushState` to `/image/<id>`), so Back closes the viewer and the grid keeps its order and scroll; `/image/<id>` loaded directly shows the same viewer on its own. Random reads `GET /api/browse/random` without a cursor (a fresh shuffle) and follows the `?tags=`/`?untagged=` filter. Discreet mode (`src/lib/privacy.svelte.js`) swaps the tab title and icon; Hide (B key) blanks the page.
- Mobile layout: the one page (`src/routes/+page.svelte`) wires three state classes in `src/lib/stores/` (`VaultSession`, `BrowseFeed`, `UploadQueue`, Svelte 5 runes) to the views in `src/lib/components/` (`BrowseView`, `UploadView`, `MediaViewer`, `VaultAddressGate` and `ReadAccessGate` on a shared `GateCard`, `DeleteAllDialog`), which only display props and report taps. Upload rows change only through `UploadQueue`, which also saves them. Shared colours, resets and button classes live in `src/lib/styles/app.css` (loaded by `+layout.svelte`), scoped to `.vault-view` wrappers.
- The mobile app opens on Browse after unlocking (a product decision that replaced the old chooser screen). Items open in `MediaViewer` over the grid through shallow routing (`pushState` with `viewerId`), so the phone's Back button closes it and the grid keeps its filter, order and scroll; swiping moves through the grid's items. Open on a saved upload shows that one item in the same viewer. There is no separate detail route.
- The mobile app upload queue should stay explicit and understandable. Prefer clear per-file status and recovery actions over dense instructional copy.
- Rules deciding when a file may leave a device live in pure, tested modules: desktop `src/lib/uploader/uploadSafety.js` (what an integrity answer means, which files may go to the Recycle Bin) and phone `src/lib/mobile/uploadFlowCore.js` (upload flow) plus `isDeletableFromPhone` in `uploadDisplay.js`. Change them there and keep the tests passing.
- Keep desktop uploads hash-based. Duplicate detection depends on the uploaded DynamoDB `id` matching the SHA-256 content hash.
- New metadata writes must set `ownerId` and `status` (the `OwnerStatusIndex` keys) so browse, random and the Deleted view find them; `randomKey` is still written for older readers.
- Use Tauri commands for large local-file work when available. `compute_sha256_streaming` exists for memory-safe hashing.
- Keep WebM thumbnail generation native when possible. `generate_video_thumbnail` uses the locally ensured ffmpeg binary and should remain the primary video path; browser/canvas generation is only a fallback.
- Be careful changing S3 object key formats. Change them only in `backend/src/items/storage.mjs`, and keep the IAM resources (`u/*`) and the CloudFront `/u/*` behavior in `template.yaml` in step.
- Keep SAM handlers compatible with HTTP API v2 events. Existing handlers read the method from either `event.httpMethod` or `event.requestContext.http.method`.
- The backend runs three Lambdas (`AuthFunction`, `ReadFunction`, `WriteFunction`) that route by `event.routeKey`. A new route needs an `HttpApi` event in `template.yaml` and an entry in the matching `src/functions/*.mjs` route table; a unit test checks they match. Do not add per-route Lambdas back.
- Backend layout: `src/http/` (request helpers, responses, router, `defineRoute`), `src/auth/` (caller strategies, the `Access` table, passphrase login), `src/devices/` (device tokens and repository), `src/items/` (items repository, storage keys, tags, browse, deletion), `src/handlers/` (one route's logic each), `src/functions/` (route tables). Write handlers with `defineRoute({ name, method, access, handle })` and pick access from `Access`; keep DynamoDB calls in the repositories.
- Code style for all apps: plain, mid-level code that a person can follow. Name things for what they mean, keep a short comment at the top of each module saying what it is for, and prefer a small well-known pattern (factory, repository, strategy, facade) over clever tricks.
- Live demo: the desktop and phone apps reach native code only through their Tauri and Capacitor packages. Built with `--mode demo`, their `vite.config.js` swaps those packages for stand-ins in `apps/desktop/src/demo/` and `apps/mobile/src/demo/`, which talk to the demo's service worker. When a vault route's answer, a Tauri command or the OnefoldMedia plugin changes, change its stand-in too (`apps/demo/src/vault/vaultRoutes.js`, `apps/desktop/src/demo/tauri/`, `apps/mobile/src/demo/capacitor/`). Load app assets through `asset()` from `$app/paths`, since the demo serves the apps under `/desktop` and `/phone`. Demo builds go to `apps/demo/.app-builds` (`ONEFOLD_BUILD_DIR`), never to an app's own `build/`.
- Do not reintroduce deleted legacy backend scripts unless there is a specific migration reason.

## Verification Expectations

Choose checks based on the area changed:

- Frontend UI or routing: run `npm run check` and `npm run build` in `apps/web/`; run `npm run test` when behavior changes are testable, and `npm run test:e2e` (first time: `npx playwright install chromium`) after UI changes. E2E tests use the mock gallery, never the real Vault.
- Mobile app UI or routing: run `npm run check` (svelte-check) and `npm run test` in `apps/mobile/`; run `npm run cap:sync` when changing Capacitor-facing behavior or native plugin wiring.
- Desktop Svelte code: run `npm run check` and `npm run test` in `apps/desktop/`; run `npm run build` for frontend bundle changes and `npm run tauri -- build` when Tauri packaging or bundled resources change.
- Live demo, or a stand-in in `apps/*/src/demo/`: run `npm run test` and `npm run build` in `apps/demo/`, then try it with `npm run serve`.
- Tauri Rust code: run `cargo check` and `cargo test --lib` in `apps/desktop/src-tauri/`.
- Serverless handlers: run `npm run test` in `backend/`; run `npm run build` (not bare `sam build`) after template or dependency changes. Functions are bundled with esbuild (`Metadata` in `template.yaml`): each is one file named after its `src/functions/*.mjs` entry, and the handler is `<name>.handler`.

If dependencies are missing and installing them is outside the current task, report that verification was not run.

## Git And Change Hygiene

- Keep commits organized by subsystem: `front:`, `mobile-app:`, `desktop-app:`, `serverless:`, or `docs:`.
- Do not mix unrelated frontend, mobile, desktop, backend, and documentation changes in the same commit.
- Check `git status --short --untracked-files=all` before finishing.
- Preserve user changes in a dirty worktree. Do not revert unrelated files unless explicitly asked.
