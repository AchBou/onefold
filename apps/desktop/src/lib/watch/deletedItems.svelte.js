import { fetchDeletedItems, restoreToVault } from "$lib/vault/items.js";

/**
 * @typedef {import('$lib/vault/items.js').DeletedItem} DeletedItem
 * @typedef {import('../messages.svelte.js').Messages} Messages
 */

/**
 * The "Recently deleted" view of the Watch tab: items deleted in the last 30 days, which
 * can still be restored with their tags.
 */
export class DeletedItems {
  /** Whether the view is shown instead of the feed. */
  visible = $state(false);
  /** @type {DeletedItem[]} */
  items = $state.raw([]);
  loading = $state(false);
  /** @type {Record<string, boolean>} items being restored, by id */
  restoring = $state({});

  #messages;
  #onRestored;

  /**
   * @param {{ messages: Messages, onRestored: (id: string) => void }} options
   */
  constructor({ messages, onRestored }) {
    this.#messages = messages;
    this.#onRestored = onRestored;
  }

  /** Shows the view and loads the list. */
  async show() {
    this.visible = true;
    this.loading = true;
    this.#messages.error = '';
    try {
      this.items = await fetchDeletedItems();
    } catch (error) {
      this.#messages.error = error instanceof Error ? error.message : "Loading deleted items failed";
    } finally {
      this.loading = false;
    }
  }

  hide() {
    this.visible = false;
  }

  /** @param {DeletedItem} item */
  async restore(item) {
    this.restoring[item.id] = true;
    this.#messages.error = '';
    try {
      await restoreToVault(item.id);
      this.items = this.items.filter((entry) => entry.id !== item.id);
      this.#onRestored(item.id);
      this.#messages.notice = "Restored. It is back in the feed.";
    } catch (error) {
      this.#messages.error = error instanceof Error ? error.message : "Restoring failed";
    } finally {
      this.restoring[item.id] = false;
    }
  }
}
