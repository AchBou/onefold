# Third-party software

Onefold's own code is under the MIT license (see [LICENSE](LICENSE)). Its npm, Cargo and Gradle
dependencies keep their own licenses, listed in each package's metadata.

## ffmpeg (Windows desktop builds only)

The Windows build of the desktop app ships `ffmpeg.exe` next to the app, to make video
thumbnails. It is not in this repository: `apps/desktop/scripts/ensure-ffmpeg.mjs` downloads the
"release essentials" build from https://www.gyan.dev/ffmpeg/builds/ when the app is built, unless
an `ffmpeg.exe` is already in `apps/desktop/src-tauri/binaries/`. Run `ffmpeg.exe -version` to see
which build a given installer contains.

| Release | Bundled ffmpeg build |
|---|---|
| v0.1.0 | `2025-06-08-git-5fea5e3e11-full_build-www.gyan.dev` (gyan.dev "git full" build) |

These builds of ffmpeg are licensed under the **GNU GPL version 3**. Onefold runs it as a separate
program and does not link to it, so Onefold's own code stays under MIT. Anyone who passes on an
installer that contains `ffmpeg.exe` must follow the GPL for ffmpeg itself:

- include ffmpeg's license text with the installer or the release, and
- say where its source code is: ffmpeg's source is at https://ffmpeg.org/download.html, and the
  exact build's version and configuration are listed on https://www.gyan.dev/ffmpeg/builds/.
