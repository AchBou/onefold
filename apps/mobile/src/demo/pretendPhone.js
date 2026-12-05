// The pretend Android phone the demo build of the phone app runs on.
//
// In the real app, Capacitor and the OnefoldMedia plugin (android/…/OnefoldMediaPlugin.java)
// open the phone's photo picker and ask Android to delete files. In the demo
// (`npm run build -- --mode demo`, used by apps/demo), vite.config.js swaps the Capacitor
// packages for the stand-ins in this folder (Adapter pattern). They show look-alikes of
// Android's own sheets and ask the demo's service worker (apps/demo/src/vault/deviceRoutes.js)
// for the gallery. The app's own code is the same.

/** The demo site's root, where the service worker answers "/demo-device/…". */
const DEMO_ROOT = '/';

/** @param {string} path e.g. "demo-device/phone/files" */
export function demoUrl(path) {
  return `${DEMO_ROOT}${path}`;
}

/** @param {string} id */
export function photoUrl(id) {
  return demoUrl(`demo-device/phone/file?id=${encodeURIComponent(id)}`);
}

/** Android's address for a gallery photo, which the app keeps to delete it later. @param {string} id */
export function contentUriFor(id) {
  return `content://media/external/images/media/${id}`;
}

/** @param {string} uri */
export function idFromContentUri(uri) {
  return uri.split('/').pop() || '';
}

/**
 * @typedef {{ id: string, name: string, size: number, mimeType: string }} GalleryPhoto
 * @returns {Promise<GalleryPhoto[]>} newest first
 */
export async function listGallery() {
  const response = await fetch(demoUrl('demo-device/phone/files'));
  if (!response.ok) throw new Error('The pretend phone did not answer');
  return response.json();
}

/** Moves photos to the phone's trash. @param {string[]} ids */
export async function deleteFromGallery(ids) {
  const response = await fetch(demoUrl('demo-device/phone/delete'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids })
  });
  if (!response.ok) throw new Error('The pretend phone did not answer');
}
