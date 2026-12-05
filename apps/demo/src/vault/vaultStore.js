import * as db from './db.js';
import { PHONE_SESSION_SECONDS, RESTORE_WINDOW_DAYS } from './config.js';
import { originalKey, thumbnailKey } from './rules.js';

// The pretend vault's data (Repository pattern): its item rows, its stored files, its paired
// PCs and its phone sessions. Routes go through these functions and never touch the
// database directly, the same split as the real backend's repositories.

// --- Items -------------------------------------------------------------------------------

/**
 * @typedef {{
 *   id: string, ext: string, date: string, status: 'active' | 'deleted', randomKey: number,
 *   tags?: string[], deletedAt?: string, restorableUntil?: string
 * }} Item
 */

/** @param {string} id @returns {Promise<Item | undefined>} */
export function getItem(id) {
  return db.get('items', id);
}

/** @param {Item} item */
export function saveItem(item) {
  return db.put('items', item.id, item);
}

/** Items that browse shows. @returns {Promise<Item[]>} */
export async function activeItems() {
  return (await db.values('items')).filter((item) => item.status === 'active');
}

/** Deleted items that can still be restored, newest first. @returns {Promise<Item[]>} */
export async function deletedItems() {
  return (await db.values('items'))
    .filter((item) => item.status === 'deleted')
    .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
}

/** Marks an item deleted; its files stay until the restore window ends. @param {Item} item */
export async function markDeleted(item) {
  const now = new Date();
  const restorableUntil = new Date(now.getTime() + RESTORE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const deleted = { ...item, status: /** @type {const} */ ('deleted'), deletedAt: now.toISOString(), restorableUntil: restorableUntil.toISOString() };
  await saveItem(deleted);
  return deleted;
}

/** Brings a deleted item back. @param {Item} item */
export async function markActive(item) {
  const { deletedAt, restorableUntil, ...rest } = item;
  const active = { ...rest, status: /** @type {const} */ ('active') };
  await saveItem(active);
  return active;
}

// --- Stored files (the pretend S3 bucket) ------------------------------------------------

/** @param {string} key @returns {Promise<Blob | undefined>} */
export function getObject(key) {
  return db.get('objects', key);
}

/** @param {string} key @param {Blob} blob */
export function putObject(key, blob) {
  return db.put('objects', key, blob);
}

/**
 * Which of an item's files are missing: 'original', 'thumbnail', both or none.
 * @param {string} id
 * @param {string | null} ext  null when unknown, which counts the original as missing
 */
export async function findMissingFiles(id, ext) {
  const [original, thumbnail] = await Promise.all([
    ext ? getObject(originalKey(id, ext)) : undefined,
    getObject(thumbnailKey(id))
  ]);
  const missing = [];
  if (!original) missing.push('original');
  if (!thumbnail) missing.push('thumbnail');
  return missing;
}

// --- Paired PCs --------------------------------------------------------------------------

/**
 * @typedef {{ deviceId: string, name: string, pairedAt: string, lastUsedAt?: string, token: string }} Device
 */

/** @param {string} token @returns {Promise<Device | null>} */
export async function findDeviceByToken(token) {
  if (!token) return null;
  const devices = /** @type {Device[]} */ (await db.values('devices'));
  return devices.find((device) => device.token === token) || null;
}

/** @param {Device} device */
export function saveDevice(device) {
  return db.put('devices', device.deviceId, device);
}

/** Pairs a new PC and returns it with its token. @param {string} name */
export async function addDevice(name) {
  const device = {
    deviceId: `pc-${crypto.randomUUID().slice(0, 8)}`,
    name,
    pairedAt: new Date().toISOString(),
    token: `demo-device-${crypto.randomUUID()}`
  };
  await saveDevice(device);
  return device;
}

/** Every paired PC, newest first. @returns {Promise<Device[]>} */
export async function listDevices() {
  const devices = /** @type {Device[]} */ (await db.values('devices'));
  return devices.sort((a, b) => b.pairedAt.localeCompare(a.pairedAt));
}

/** @param {string} deviceId @returns {Promise<boolean>} true when it existed */
export async function removeDevice(deviceId) {
  const existing = await db.get('devices', deviceId);
  if (existing) await db.remove('devices', deviceId);
  return Boolean(existing);
}

/** The device as apps may see it (without its token). @param {Device} device */
export function toPublicDevice({ token, ...visible }) {
  return visible;
}

// --- Phone sessions ----------------------------------------------------------------------

/** Starts a phone session after a correct passphrase. */
export async function createPhoneSession() {
  const expiresAt = Math.floor(Date.now() / 1000) + PHONE_SESSION_SECONDS;
  const token = `demo-phone-${crypto.randomUUID()}`;
  await db.put('sessions', token, expiresAt);
  return { token, expiresAt };
}

/** @param {string} token */
export async function isPhoneSession(token) {
  if (!token) return false;
  const expiresAt = await db.get('sessions', token);
  return typeof expiresAt === 'number' && expiresAt > Date.now() / 1000;
}
