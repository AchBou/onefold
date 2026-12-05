# Showing Onefold: demo, video and downloads

Three ways to show the project, from quickest to look at to most thorough:

1. **The live demo** (`apps/demo`): all three apps in one page, against a pretend vault in the
   visitor's browser. See [apps/demo/README.md](../apps/demo/README.md) to build and publish it.
2. **A walkthrough video** of the real apps on a real PC and phone (script below).
3. **Downloads**: a Windows installer and an Android APK on a GitHub release (steps below).

Once each exists, put its link in `SITE_LINKS` in `apps/demo/static/demo-site/demo.js`, and the
demo page shows it.

## Before publishing anything

- [x] License: MIT ([LICENSE](../LICENSE)). The Windows installer contains a GPL ffmpeg: attach
      ffmpeg's license text to the release and link its source, as
      [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) explains.
- [ ] Use a test vault with sample pictures for the video, never your real library.
- [ ] Check no `.env`, `samconfig.toml`, `mobile.private.json` or keystore is committed:
      `git status --short --untracked-files=all` and `git log --stat`.

## The walkthrough video (2–3 minutes)

Record against a **test vault** (a separate stack from `cd backend && npm run deploy`) filled with the demo's sample
pictures (`apps/demo/static/demo-samples/photos/`). Record the PC with the Windows Game Bar
(Win+Alt+R) or OBS, and the phone with Android's built-in screen recorder. Keep each shot short;
cut them together with captions instead of a voice-over if you prefer.

| # | Shot | What to show | Caption |
|---|------|--------------|---------|
| 1 | Title | The Onefold logo on the indigo background | One copy of every photo. Then free your devices. |
| 2 | PC, Explorer | A folder with ~10 photos and a video, two of them already uploaded earlier | Photos pile up on every device. |
| 3 | Desktop app | Choose the folder. The list fills, files are hashed and checked | Each file is identified by its SHA-256. |
| 4 | Desktop app | The two known photos go straight to the Recycle Bin | Already in the vault: not sent again. |
| 5 | Desktop app | Upload all; the bar fills; "moved to the Recycle Bin" | Uploaded, confirmed, then removed from the PC. |
| 6 | Explorer + Recycle Bin | The folder is empty; the files are in the Recycle Bin | Nothing is deleted until the vault has it. |
| 7 | Desktop, Watch tab | Scroll the shuffled grid, add a tag, filter by it | Rediscover old photos. |
| 8 | Phone | Unlock, Browse, open a photo, swipe | The whole vault on your phone. |
| 9 | Phone | Add → pick photos (one already uploaded from the PC) → Saved / Already saved | Duplicates are found before upload. |
| 10 | Phone | Free up space → Android's trash question → Allow; gallery shrinks | Space back on the phone, safely. |
| 11 | Browser | The website: grid, tag filter, viewer, Discreet mode | Any browser, through your own CloudFront. |
| 12 | Terminal | `npm run deploy` scrolling by (no secrets on screen) | Self-hosted: one command into your AWS account. |
| 13 | End card | Link to the live demo and the source | Try it in your browser. |

Export at 1080p. For the demo page, either upload to YouTube (unlisted is fine) and use its
`https://www.youtube-nocookie.com/embed/<id>` address in `SITE_LINKS.video`, or put an `.mp4`
under `apps/demo/static/demo-site/` and link to it.

## Downloads (GitHub release)

### Windows installer

```powershell
cd apps/desktop
npm install
npm run tauri -- build
```

The installers are written to `apps/desktop/src-tauri/target/release/bundle/` (`nsis/*.exe` and
`msi/*.msi`). They are not code-signed, so Windows SmartScreen shows "Windows protected your PC"
on first run: say so next to the download link ("More info → Run anyway").

### Android APK

```powershell
cd apps/mobile
npm install
npm run cap:sync
cd android
./gradlew assembleDebug
```

The APK is `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`. A debug APK installs
on any phone that allows apps from unknown sources, which is enough for a portfolio. For a
release-signed APK, the app needs a signing setup (a keystore kept out of git and a
`signingConfigs` block in `android/app/build.gradle`); that is not set up yet.

### The release

Create a release on GitHub (for example `v0.1.0`), attach the `.exe`, the `.apk` and ffmpeg's
license text (`LICENSE` from the ffmpeg zip, or the GPL v3 text) with a link to ffmpeg's source
(see THIRD_PARTY_NOTICES.md), and say in the notes that both are unsigned test builds that need a vault (link to the deploy steps in the
README). Then put the release page address in `SITE_LINKS.releases`.
