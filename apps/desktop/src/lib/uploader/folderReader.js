import { join } from '@tauri-apps/api/path';
import { readDir, stat, watch } from '@tauri-apps/plugin-fs';
import { isMediaFile, toWindowsPath } from './fileInfo.js';

// Reading the watched folder from disk: listing its media files and noticing changes.
//
// Only the folder's own files are listed (not sub-folders), and only photo and video types
// the vault accepts.

/** @typedef {import('./fileInfo.js').FileEntry} FileEntry */

/**
 * Lists the media files directly in a folder, with their date and size.
 *
 * `detailsCache` remembers date and size per path between calls, so a refresh only asks the
 * disk about files it has not seen. Remove a path from it when that file changes.
 *
 * @param {string} folderPath
 * @param {Map<string, { modifiedAt: number, size: number | null }>} detailsCache
 * @returns {Promise<FileEntry[]>}
 */
export async function listMediaFiles(folderPath, detailsCache) {
  const folder = toWindowsPath(folderPath);
  const entries = await readDir(folder);

  const mediaEntries = entries.filter((entry) => !entry.isDirectory && isMediaFile(entry.name || ''));
  return Promise.all(mediaEntries.map(async (entry) => {
    const name = entry.name || '';
    const path = toWindowsPath(await fullPath(folder, name));

    let details = detailsCache.get(path);
    if (!details) {
      const read = await readDetails(path);
      if (read) detailsCache.set(path, read); // a failed read is tried again next time
      details = read || { modifiedAt: 0, size: null };
    }

    return { name, path, isDirectory: false, ...details };
  }));
}

/**
 * @param {string} folder
 * @param {string} name
 */
async function fullPath(folder, name) {
  try {
    return await join(folder, name);
  } catch {
    return `${folder}\\${name}`;
  }
}

/**
 * Date changed and size of one file, or null when the disk would not say.
 * @param {string} path
 * @returns {Promise<{ modifiedAt: number, size: number | null } | null>}
 */
async function readDetails(path) {
  try {
    const info = await stat(path);
    return { modifiedAt: info.mtime ? new Date(info.mtime).getTime() : 0, size: info.size };
  } catch (error) {
    console.warn('Could not read file details for', path, error);
    return null;
  }
}

/**
 * Watches a folder and calls back once things settle.
 *
 * - `onPathsChanged(paths)` runs at once for every change, with the paths involved.
 * - `onSettled()` runs half a second after the last change, so a burst of changes (a big
 *   copy into the folder) refreshes the list only once.
 *
 * @param {string} folderPath
 * @param {{ onPathsChanged: (paths: string[]) => void, onSettled: () => void }} callbacks
 * @returns {Promise<() => void>} call it to stop watching
 */
export async function watchFolder(folderPath, { onPathsChanged, onSettled }) {
  /** @type {number | null} */
  let settleTimer = null;

  const unwatch = await watch(toWindowsPath(folderPath), (event) => {
    onPathsChanged((event.paths || []).map(toWindowsPath));

    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      settleTimer = null;
      onSettled();
    }, 500);
  }, { recursive: false, delayMs: 300 });

  return () => {
    if (settleTimer) clearTimeout(settleTimer);
    unwatch();
  };
}
