// The pretend PC the demo build of the desktop app runs on.
//
// In the real app, Tauri gives the page a disk, a Recycle Bin and Rust commands. In the demo
// (`npm run build -- --mode demo`, used by apps/demo), vite.config.js swaps each Tauri package
// for a stand-in in this folder (Adapter pattern), and the stand-ins ask the demo's service
// worker (apps/demo/src/vault/deviceRoutes.js) instead. The app's own code is the same.

/** Must match PC_FOLDER in apps/demo/src/vault/config.js. */
export const PC_FOLDER = 'C:\\Users\\you\\Pictures\\Onefold';

/** The demo site's root, where the service worker answers "/demo-device/…". */
const DEMO_ROOT = '/';

/** @param {string} path e.g. "demo-device/pc/files" */
export function demoUrl(path) {
  return `${DEMO_ROOT}${path}`;
}

/** URL of one file on the pretend PC. @param {string} path a full Windows path */
export function pcFileUrl(path) {
  return demoUrl(`demo-device/pc/file?path=${encodeURIComponent(path)}`);
}

/**
 * @typedef {{ name: string, size: number, modifiedAt: number }} PcFileInfo
 * @returns {Promise<PcFileInfo[]>}
 */
export async function listPcFiles() {
  const response = await fetch(demoUrl('demo-device/pc/files'));
  if (!response.ok) throw new Error('The pretend PC did not answer');
  return response.json();
}

/** A file's bytes. Fails like a missing file does on a real disk. @param {string} path */
export async function readPcFile(path) {
  const response = await fetch(pcFileUrl(path));
  if (!response.ok) {
    throw new Error(`${path}: The system cannot find the file specified. (os error 2)`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

/** True when a path is inside the watched folder (not in a sub-folder). @param {string} path */
export function isInFolder(path) {
  const name = path.split(/[\\/]/).pop() || '';
  return path.slice(0, path.length - name.length - 1).toLowerCase() === PC_FOLDER.toLowerCase();
}
