import { makeThumbnail, sniffMedia } from '../mediaInBrowser.js';
import { demoUrl, pcFileUrl, readPcFile } from '../pretendPc.js';

// Stand-in for "@tauri-apps/api/core" in the demo build: the app's Rust commands, done in the
// browser against the pretend PC. Same names, arguments and answers as src-tauri/src/lib.rs.

/**
 * @param {string} command
 * @param {Record<string, any>} [args]
 * @returns {Promise<any>}
 */
export async function invoke(command, args = {}) {
  switch (command) {
    case 'compute_sha256_streaming': {
      const digest = await crypto.subtle.digest('SHA-256', await readPcFile(args.path));
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    }

    case 'inspect_media_header':
      return sniffMedia((await readPcFile(args.path)).slice(0, 32));

    case 'generate_thumbnail':
      return makeThumbnail(pcFileUrl(args.path), false, args.maxDimension);

    case 'generate_video_thumbnail':
      return makeThumbnail(pcFileUrl(args.path), true, args.maxDimension);

    // Checks each file is still in the folder and still matches its hash, then "moves it to
    // the Recycle Bin" (the pretend PC keeps a list, shown on the demo page).
    case 'move_uploaded_to_recycle_bin': {
      const response = await fetch(demoUrl('demo-device/pc/recycle'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: args.folder, files: args.files })
      });
      if (!response.ok) throw new Error('The pretend Recycle Bin did not answer');
      return response.json();
    }

    default:
      throw new Error(`The command "${command}" is not part of the browser demo`);
  }
}

/** Where the page can load a local file from (Tauri's asset protocol in the real app). @param {string} path */
export function convertFileSrc(path) {
  return pcFileUrl(path);
}
