# Onefold App

Private Capacitor + SvelteKit mobile client for browsing and uploading Onefold media.

## Current UX

- On first launch the app asks **Which vault?**: the address `npm run deploy` printed. It checks the address with `GET /auth/vault` before saving it on the phone.
- Users enter the vault passphrase before anything private is shown or uploaded. The unlock screen shows the vault and a **Change** button; switching empties the upload list (the files stay on the phone).
- After unlocking, the app opens on **Browse**: tag chips over a shuffled 3-column grid that loads more as you scroll.
- **Add** (the other tab) picks files and shows the upload queue. The app opens on Add instead when uploads were interrupted, so you see them pick up again.
- Items open in a full-screen viewer over the grid; swipe moves through the grid, the phone's Back button closes it where you left off. A saved upload's Open button shows it in the same viewer.

## Implemented MVP

- Vault address typed on first launch; optional build-time default from `mobile.private.json`.
- Shared-code unlock flow backed by `POST /auth/mobile/session`.
- Browse and Add tabs on one page.
- Randomized browse feed backed by authenticated `GET /api/mobile/browse/random`.
- Native Android media selection preserves eligible MediaStore URIs for optional system-confirmed deletion after upload; web builds use the standard file picker.
- SHA-256 duplicate detection over original bytes.
- Integrity checks (duplicates and repair) through `GET /api/assets/{id}/integrity` with the passphrase session.
- Presigned original and thumbnail uploads through `POST /api/uploads/sign`.
- Metadata registration through `POST /api/`.
- Per-file upload states with retry, repair, cancellation, and duplicate outcomes.
- Android Capacitor shell with a native `OnefoldMedia` thumbnail plugin.

## Code Layout

The app has one page, `src/routes/+page.svelte`. It decides what is on screen and connects buttons to three small state classes (Svelte 5 runes):

- `src/lib/stores/vaultSession.svelte.js`: unlocking with the passphrase, and locking again
- `src/lib/stores/browseFeed.svelte.js`: the shuffled grid, its pages, tag filter and tag counts
- `src/lib/stores/uploadQueue.svelte.js`: the upload queue, saved to IndexedDB, and deleting saved files from the phone

Views live in `src/lib/components/` and only display props and report taps. Pure rules live in `src/lib/mobile/` and are tested in `tests/` (`uploadFlowCore.js` is the upload flow; `uploadDisplay.js` says when a file may be deleted from the phone). `src/lib/actions/nearViewport.js` loads the next page when the end of the grid comes near. Colours, resets and the classes several views share are in `src/lib/styles/app.css`.

## Stack

- Web layer: SvelteKit static app
- Mobile shell: Capacitor
- Primary target: Android
- Video thumbnailing: native Android media decoder through a Capacitor bridge

The Android plugin keeps WebM thumbnailing out of browser/video-canvas capture on mobile. It currently uses Android `MediaMetadataRetriever` instead of bundling ffmpeg, which avoids introducing an unreviewed binary and license surface. If strict ffmpeg parity is required later, keep the same `OnefoldMedia.createVideoThumbnail` bridge and replace the plugin internals after the ffmpeg licensing decision.

## Vault Address

Nothing has to be configured before building. The app asks for the vault address on its first screen and keeps it on the phone (`src/lib/vault/vaultAddress.svelte.js`).

For development you can build a starting address into the app, so you do not type it on every fresh install. Copy `mobile.private.example.json` to `mobile.private.json` (git-ignored):

```json
{
  "apiBaseUrl": "https://vault.example.com"
}
```

The app holds no API key. Browsing and uploading both use the session from the passphrase login, so the APK contains nothing that grants access on its own. While the vault is locked, the upload queue pauses and resumes after you unlock.

`npm run dev`, `npm run build`, and `npm run cap:sync` generate `src/lib/generated/privateConfig.js` from that file before starting (with an empty address when there is none).

The app now expects the user to enter the shared access code on first launch or after the 1-hour mobile read session expires. After unlock, read requests carry a short-lived bearer token and the backend returns signed media URLs instead of relying on a public asset base URL.

## Commands

```bash
npm install
npm run dev
npm run build
npm run cap:sync
npm run cap:open:android
```

Android Gradle builds require either `ANDROID_HOME` or `android/local.properties` with `sdk.dir` pointing at a local Android SDK. On this workstation the SDK was available at `C:\Users\super\AppData\Local\Android\Sdk`.

## Native Thumbnail Bridge

The web layer calls:

```js
OnefoldMedia.createVideoThumbnail({
  sourceDataUrl,
  sourcePath,
  mimeType: 'video/webm',
  maxDimension: 320,
  quality: 90
});
```

The Android implementation accepts either `sourcePath` or `sourceDataUrl` and returns:

```json
{
  "thumbnailBase64": "..."
}
```

The native picker uses `sourcePath` so video thumbnailing avoids a base64 transfer for newly selected files. The standard WebView picker continues to use `sourceDataUrl`.
