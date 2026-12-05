import { CHANNEL_NAME_FOR_APPS } from '../channel.js';
import { isInFolder, listPcFiles, PC_FOLDER, readPcFile } from '../pretendPc.js';

// Stand-in for "@tauri-apps/plugin-fs" in the demo build: only the four calls the uploader
// makes (src/lib/uploader/folderReader.js, src/lib/vault/uploads.js, thumbnails.js).

/** @param {string} path */
const nameOf = (path) => path.split(/[\\/]/).pop() || '';

/**
 * The entries of a folder. The pretend PC only has the watched folder.
 * @param {string} folder
 */
export async function readDir(folder) {
  if (folder.toLowerCase() !== PC_FOLDER.toLowerCase()) return [];
  return (await listPcFiles()).map((file) => ({ name: file.name, isDirectory: false, isFile: true, isSymlink: false }));
}

/** Size and date of one file. @param {string} path */
export async function stat(path) {
  const file = isInFolder(path) ? (await listPcFiles()).find((f) => f.name === nameOf(path)) : undefined;
  if (!file) throw new Error(`${path}: The system cannot find the file specified. (os error 2)`);
  return { size: file.size, mtime: new Date(file.modifiedAt), isFile: true, isDirectory: false, isSymlink: false };
}

/** @param {string} path */
export function readFile(path) {
  return readPcFile(path);
}

/**
 * Calls back when files in the folder change. The demo's service worker announces every
 * change (a photo added on the demo page, a file moved to the Recycle Bin).
 * @param {string} folder
 * @param {(event: { paths: string[] }) => void} callback
 * @returns {Promise<() => void>} stops watching
 */
export async function watch(folder, callback) {
  const channel = new BroadcastChannel(CHANNEL_NAME_FOR_APPS);
  channel.onmessage = ({ data }) => {
    if (data?.type === 'pc-changed') callback({ paths: data.paths || [] });
    if (data?.type === 'world-reset') callback({ paths: [folder] });
  };
  return () => channel.close();
}
