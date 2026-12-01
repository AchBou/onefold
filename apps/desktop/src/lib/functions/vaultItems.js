import { buildApiUrl } from "../config/apiEnv.js";
import { vaultRequest } from "../vault/vaultApi.js";

/**
 * Deletes an item from the vault. It disappears from every app at once and stays
 * restorable for 30 days (restoreToVault).
 * @param {string} hex
 * @returns {Promise<{ id: string, deleted: boolean, deletedAt?: string, restorableUntil?: string }>}
 */
export function deleteFromVault(hex) {
  return vaultRequest(buildApiUrl(`/assets/${hex}`), { method: "DELETE" });
}

/**
 * Undoes a delete while the old files still exist (up to 30 days).
 * @param {string} hex
 * @returns {Promise<void>}
 */
export async function restoreToVault(hex) {
  await vaultRequest(buildApiUrl(`/assets/${hex}/restore`), { method: "POST" });
}

/**
 * @typedef {{ id: string, ext: string, tags: string[], deletedAt: string | null, restorableUntil: string | null, thumbnailUrl: string | null }} DeletedItem
 */

/** @returns {Promise<DeletedItem[]>} deleted items that can still be restored, newest first */
export async function fetchDeletedItems() {
  return (await vaultRequest(buildApiUrl("/desktop/deleted"))).items;
}
