import { buildApiUrl } from "./vaultAddress.svelte.js";
import { vaultRequest } from "./vaultApi.js";

// Tags in the vault: the list of tags in use, and changing an item's tags.
// What a tag may look like is decided in tags/tagRules.js.

/**
 * @typedef {{ tag: string, count: number }} TagCount
 * @typedef {{ tags: TagCount[], total: number, untagged: number }} TagSummary
 */

/** @returns {Promise<TagSummary>} every tag in use with its item count */
export function fetchTagSummary() {
  return vaultRequest(buildApiUrl("/desktop/tags"));
}

/** @type {Map<string, Promise<unknown>>} */
const pendingChanges = new Map();

/**
 * Adds and removes tags on an item in the vault. Changes to the same item are sent one after
 * another: the server reads then writes the tag list, so two at once could lose one.
 * @param {string} id
 * @param {{ add?: string[], remove?: string[] }} change
 * @returns {Promise<string[]>} the item's tags afterwards
 */
export function updateItemTags(id, change) {
  const previous = pendingChanges.get(id) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => sendTagChange(id, change));
  pendingChanges.set(id, next);
  next.finally(() => {
    if (pendingChanges.get(id) === next) pendingChanges.delete(id);
  }).catch(() => {});
  return next;
}

/**
 * @param {string} id
 * @param {{ add?: string[], remove?: string[] }} change
 * @returns {Promise<string[]>}
 */
async function sendTagChange(id, change) {
  const answer = await vaultRequest(buildApiUrl(`/assets/${id}/tags`), { method: "PATCH", body: change });
  return answer.tags;
}
