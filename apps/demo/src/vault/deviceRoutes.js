import * as db from './db.js';
import { PC_FOLDER } from './config.js';
import { announce } from './events.js';
import { sha256Hex } from './hashing.js';
import { json, problem, readJson, Router } from './http.js';
import { serveBlob } from './storageRoutes.js';
import { activeItems, deletedItems } from './vaultStore.js';
import { loadSamples, resetWorld } from './seed.js';

// The pretend PC and phone, under "/demo-device/…" and "/demo-world/…".
//
// The desktop and phone apps cannot reach a real disk or photo gallery from a web page, so in
// the demo build their native calls (Tauri, Capacitor) are swapped for small stand-ins that
// call these routes instead. The demo page uses them too, for its "Add a photo" buttons and
// its counters.

/**
 * @typedef {{ name: string, blob: Blob, modifiedAt: number }} PcFile
 * @typedef {{ id: string, name: string, blob: Blob, addedAt: number }} PhoneFile
 * @typedef {{ device: 'pc' | 'phone', name: string, size: number, at: number }} TrashEntry
 */

/** "C:\…\Onefold\sunset.jpg" → "sunset.jpg". @param {string} path */
function fileNameOf(path) {
  return path.split(/[\\/]/).pop() || '';
}

/** @param {string} path */
function isInWatchedFolder(path) {
  return path.slice(0, path.length - fileNameOf(path).length - 1).toLowerCase() === PC_FOLDER.toLowerCase();
}

/** @param {string} name */
const pcPath = (name) => `${PC_FOLDER}\\${name}`;

/** @param {TrashEntry} entry */
async function addToTrash(entry) {
  await db.put('trash', `${entry.device}:${entry.name}:${entry.at}`, entry);
}

export const deviceRouter = new Router()

  // ---- The PC's watched folder ----

  .add('GET', '/demo-device/pc/files', async () => {
    const files = /** @type {PcFile[]} */ (await db.values('pcFiles'));
    return json(200, files.map((file) => ({ name: file.name, size: file.blob.size, modifiedAt: file.modifiedAt })));
  })

  // One file's bytes, by its full path (for reading, hashing and previews).
  .add('GET', '/demo-device/pc/file', async ({ request, url }) => {
    const path = url.searchParams.get('path') || '';
    const file = isInWatchedFolder(path) ? /** @type {PcFile | undefined} */ (await db.get('pcFiles', fileNameOf(path))) : undefined;
    return file ? serveBlob(request, file.blob) : new Response('No such file', { status: 404 });
  })

  // The demo page's "Add to folder": copies a sample photo in, like saving from a camera.
  .add('POST', '/demo-device/pc/add', async ({ request }) => {
    const body = await readJson(request);
    const sample = (await loadSamples()).find((s) => s.id === body?.sampleId);
    if (!sample) return problem(404, 'Unknown sample');

    const name = sample.file.split('/').pop() || `${sample.id}.jpg`;
    await db.put('pcFiles', name, { name, blob: await sample.load(), modifiedAt: Date.now() });
    announce({ type: 'pc-changed', paths: [pcPath(name)] });
    return json(200, { added: name });
  })

  // The stand-in for the Rust command move_uploaded_to_recycle_bin: each file must sit directly
  // in the watched folder and still hash to what the vault confirmed, or it stays.
  .add('POST', '/demo-device/pc/recycle', async ({ request }) => {
    const body = await readJson(request);
    const files = Array.isArray(body?.files) ? body.files : [];
    const moved = [];
    const errors = [];

    for (const { path, hash } of files) {
      if (!isInWatchedFolder(String(path))) {
        errors.push(`${path}: not inside the synced folder`);
        continue;
      }
      const name = fileNameOf(path);
      const file = /** @type {PcFile | undefined} */ (await db.get('pcFiles', name));
      if (!file) {
        errors.push(`${path}: The system cannot find the file specified.`);
      } else if ((await sha256Hex(file.blob)) !== String(hash).toLowerCase()) {
        errors.push(`${path}: changed since it was uploaded`);
      } else {
        await db.remove('pcFiles', name);
        await addToTrash({ device: 'pc', name, size: file.blob.size, at: Date.now() });
        moved.push(path);
      }
    }

    if (moved.length) announce({ type: 'pc-changed', paths: moved });
    return json(200, { moved, errors });
  })

  // ---- The phone's gallery ----

  .add('GET', '/demo-device/phone/files', async () => {
    const files = /** @type {PhoneFile[]} */ (await db.values('phoneFiles'));
    return json(200, files
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((file) => ({ id: file.id, name: file.name, size: file.blob.size, mimeType: file.blob.type })));
  })

  .add('GET', '/demo-device/phone/file', async ({ request, url }) => {
    const file = /** @type {PhoneFile | undefined} */ (await db.get('phoneFiles', url.searchParams.get('id') || ''));
    return file ? serveBlob(request, file.blob) : new Response('No such photo', { status: 404 });
  })

  // The demo page's "Take a photo": a sample photo appears in the phone's gallery.
  .add('POST', '/demo-device/phone/add', async ({ request }) => {
    const body = await readJson(request);
    const sample = (await loadSamples()).find((s) => s.id === body?.sampleId);
    if (!sample) return problem(404, 'Unknown sample');

    const id = `photo-${Date.now().toString(36)}`;
    const name = sample.file.split('/').pop() || `${sample.id}.jpg`;
    await db.put('phoneFiles', id, { id, name, blob: await sample.load(), addedAt: Date.now() });
    announce({ type: 'phone-changed' });
    return json(200, { added: id });
  })

  // Android's "Allow Onefold to move these items to trash?" has been answered yes.
  .add('POST', '/demo-device/phone/delete', async ({ request }) => {
    const body = await readJson(request);
    const ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
    for (const id of ids) {
      const file = /** @type {PhoneFile | undefined} */ (await db.get('phoneFiles', id));
      if (!file) continue;
      await db.remove('phoneFiles', id);
      await addToTrash({ device: 'phone', name: file.name, size: file.blob.size, at: Date.now() });
    }
    announce({ type: 'phone-changed' });
    return json(200, { deleted: true });
  })

  // ---- The whole world, for the demo page ----

  .add('GET', '/demo-world/state', async () => {
    const [vaultItems, deleted, pcFiles, phoneFiles, trash, samples] = await Promise.all([
      activeItems(), deletedItems(), db.values('pcFiles'), db.values('phoneFiles'), db.values('trash'), loadSamples()
    ]);
    const trashOf = (/** @type {string} */ device) => trash.filter((entry) => entry.device === device);
    const bytes = (/** @type {{ size: number }[]} */ list) => list.reduce((sum, entry) => sum + entry.size, 0);

    return json(200, {
      vault: { items: vaultItems.length, deleted: deleted.length },
      pc: {
        folder: PC_FOLDER,
        files: pcFiles.map((file) => ({ name: file.name, size: file.blob.size })).sort((a, b) => a.name.localeCompare(b.name)),
        recycled: { count: trashOf('pc').length, bytes: bytes(trashOf('pc')) }
      },
      phone: {
        files: phoneFiles.length,
        deleted: { count: trashOf('phone').length, bytes: bytes(trashOf('phone')) }
      },
      freedBytes: bytes(trash),
      // Spare samples start nowhere: they are the demo page's "Add a photo" choices.
      samples: samples.map(({ id, file, thumb, tags, startsOn }) => ({ id, file, thumb, tags, spare: startsOn.length === 0 }))
    });
  })

  .add('POST', '/demo-world/reset', async () => {
    await resetWorld();
    announce({ type: 'world-reset' });
    return json(200, { reset: true });
  });
