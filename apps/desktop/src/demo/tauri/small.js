import { PC_FOLDER } from '../pretendPc.js';

// Stand-ins for the small Tauri packages in the demo build. vite.config.js points each
// package name at this file; each package only needs the one call below.

/** "@tauri-apps/plugin-dialog": the folder picker always picks the pretend PC's folder. */
export async function open() {
  return PC_FOLDER;
}

/** "@tauri-apps/plugin-http": the page's own fetch (the demo vault is on the same site). */
export const fetch = globalThis.fetch.bind(globalThis);

/** "@tauri-apps/plugin-opener": opening the folder in File Explorer does nothing here. */
export async function openPath() {}

/** "@tauri-apps/api/path": joins a folder and a file name the Windows way. @param {...string} parts */
export async function join(...parts) {
  return parts.join('\\').replace(/\\{2,}/g, '\\');
}
