import * as db from './db.js';
import { SAMPLES_PATH, SEEDED_DEVICE } from './config.js';
import { sha256Hex } from './hashing.js';
import { originalKey, thumbnailKey } from './rules.js';
import { putObject, saveDevice, saveItem } from './vaultStore.js';

// Fills the pretend world the first time the demo opens, and again after "Start over".
//
// The sample photos and where each one starts are listed in demo-samples/manifest.json
// (made by scripts/prepare-samples.mjs). A sample can start in several places: one that is
// both in the vault and on the PC shows how the uploader skips files the vault already has.

/**
 * @typedef {{
 *   id: string, file: string, thumb: string, tags: string[],
 *   startsOn: ('vault' | 'pc' | 'phone')[]
 * }} SampleEntry
 * @typedef {SampleEntry & { load: () => Promise<Blob>, loadThumbnail: () => Promise<Blob> }} Sample
 */

/** @type {Promise<Sample[]> | null} */
let samples = null;

/** @param {string} path */
async function fetchBlob(path) {
  const response = await fetch(new URL(SAMPLES_PATH + path, self.registration.scope));
  if (!response.ok) throw new Error(`Could not load the sample ${path} (${response.status})`);
  return response.blob();
}

/** The sample photos, read once from the manifest. @returns {Promise<Sample[]>} */
export function loadSamples() {
  samples ||= (async () => {
    const response = await fetch(new URL(`${SAMPLES_PATH}manifest.json`, self.registration.scope));
    if (!response.ok) throw new Error('Could not load the sample list');
    /** @type {{ samples: SampleEntry[] }} */
    const manifest = await response.json();
    return manifest.samples.map((entry) => ({
      ...entry,
      load: () => fetchBlob(entry.file),
      loadThumbnail: () => fetchBlob(entry.thumb)
    }));
  })().catch((error) => {
    samples = null; // try again on the next request
    throw error;
  });
  return samples;
}

/** @type {Promise<void> | null} */
let seeding = null;

/** Fills the world once; later calls wait for the same work. */
export function ensureSeeded() {
  seeding ||= (async () => {
    if (await db.get('meta', 'seeded')) return;
    await seedWorld();
    await db.put('meta', 'seeded', true);
  })().catch((error) => {
    seeding = null;
    throw error;
  });
  return seeding;
}

/** Empties everything and fills it again. */
export async function resetWorld() {
  await seeding?.catch(() => {});
  await db.clearAll();
  seeding = null;
  await ensureSeeded();
}

async function seedWorld() {
  const list = await loadSamples();
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();

  for (const [index, sample] of list.entries()) {
    if (sample.startsOn.length === 0) continue; // spare: for the "Add a photo" buttons
    const blob = await sample.load();
    const name = sample.file.split('/').pop() || `${sample.id}.jpg`;
    const ext = name.split('.').pop()?.toLowerCase() || 'jpg';

    if (sample.startsOn.includes('vault')) {
      const id = await sha256Hex(blob);
      await putObject(originalKey(id, ext), blob);
      await putObject(thumbnailKey(id), await sample.loadThumbnail());
      await saveItem({
        id,
        ext,
        date: new Date(now - (index + 1) * 2.5 * day).toISOString(),
        status: 'active',
        randomKey: Math.random(),
        ...(sample.tags.length ? { tags: [...sample.tags].sort() } : {})
      });
    }
    if (sample.startsOn.includes('pc')) {
      await db.put('pcFiles', name, { name, blob, modifiedAt: now - index * 60 * 60 * 1000 });
    }
    if (sample.startsOn.includes('phone')) {
      const id = `photo-${sample.id}`;
      await db.put('phoneFiles', id, { id, name, blob, addedAt: now - index * 60 * 1000 });
    }
  }

  await saveDevice({
    deviceId: SEEDED_DEVICE.deviceId,
    name: SEEDED_DEVICE.name,
    token: SEEDED_DEVICE.token,
    pairedAt: new Date(now - 40 * day).toISOString()
  });
}
