import { buildApiUrl } from "./vaultAddress.svelte.js";
import { vaultRequest } from "./vaultApi.js";

// Items in the vault: the shuffled feed of the Watch tab, deleting, and restoring.

/**
 * @typedef {{ id: string, ext: string, date?: string, tags?: string[], fileUrl: string, thumbnailUrl: string }} WatchItem
 * @typedef {{ items: WatchItem[], cursor: string | null, hasMore: boolean }} WatchPage
 * @typedef {{ id: string, ext: string, tags: string[], deletedAt: string | null, restorableUntil: string | null, thumbnailUrl: string | null }} DeletedItem
 */

/**
 * One page of the shuffled feed, optionally filtered to items with every one of `tags`,
 * or to items with no tags.
 * @param {{ cursor?: string | null, tags?: string[], untagged?: boolean, limit?: number }} options
 * @returns {Promise<WatchPage>}
 */
export function fetchWatchPage({ cursor = null, tags = [], untagged = false, limit = 36 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  if (untagged) params.set("untagged", "1");
  else if (tags.length > 0) params.set("tags", tags.join(","));

  return vaultRequest(buildApiUrl(`/desktop/browse/random?${params}`));
}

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

/** @returns {Promise<DeletedItem[]>} deleted items that can still be restored, newest first */
export async function fetchDeletedItems() {
  return (await vaultRequest(buildApiUrl("/desktop/deleted"))).items;
}
