import { deleteFromVault, fetchWatchPage, restoreToVault } from "$lib/vault/items.js";
import { fetchTagSummary, updateItemTags } from "$lib/vault/tags.js";

/**
 * @typedef {import('$lib/vault/items.js').WatchItem} WatchItem
 * @typedef {import('$lib/vault/tags.js').TagCount} TagCount
 * @typedef {import('../messages.svelte.js').Messages} Messages
 */

const UNDO_SECONDS = 10;
// Start loading the next page this many items before the viewer reaches the end.
const LOAD_AHEAD = 3;

/** @param {unknown} error @param {string} fallback */
function messageOf(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

/**
 * The Watch tab's feed: a shuffled list of everything in the vault, loaded a page at a time,
 * with a tag filter, the full-size viewer's position, tagging, and delete with Undo.
 *
 * Deleted items leave the feed at once. The vault's item list can lag a minute, so items
 * deleted here stay hidden for the rest of the session (`#hidden`).
 */
export class WatchFeed {
  /** @type {WatchItem[]} */
  items = $state.raw([]);
  hasMore = $state(true);
  loading = $state(false);

  // The filter: everything, only untagged items, or items carrying every selected tag.
  untaggedOnly = $state(false);
  /** @type {string[]} */
  filterTags = $state.raw([]);

  // Counts for the filter chips.
  /** @type {TagCount[]} */
  tagCounts = $state.raw([]);
  totalCount = $state(0);
  untaggedCount = $state(0);

  /** @type {number | null} the item open in the viewer, by its place in `items` */
  openIndex = $state(null);
  /** How many tag changes are still being saved ("Saving…" / "Saved"). */
  pendingSaves = $state(0);
  deleting = $state(false);
  /** @type {{ item: WatchItem, index: number } | null} the last deleted item, while Undo is offered */
  undo = $state(null);

  openItem = $derived(this.openIndex == null ? null : this.items[this.openIndex] ?? null);
  canLoadMore = $derived(this.hasMore && !this.loading);
  isFiltered = $derived(this.untaggedOnly || this.filterTags.length > 0);

  /** @type {string | null} */
  #cursor = null;
  // Each restart gets a new number; a page that lands for an older filter is thrown away.
  #generation = 0;
  #hidden = new Set();
  /** @type {ReturnType<typeof setTimeout> | null} */
  #undoTimer = null;
  #messages;
  #onTagsSaved;

  /**
   * @param {{ messages: Messages, onTagsSaved: (tags: string[]) => void }} options
   *   onTagsSaved: tags just added, so the uploader can offer them as suggestions too
   */
  constructor({ messages, onTagsSaved }) {
    this.#messages = messages;
    this.#onTagsSaved = onTagsSaved;
  }

  // ==========================================================================================
  // Loading
  // ==========================================================================================

  /** Starts a new shuffle with the current filter. */
  async restart() {
    // A page still loading for the old filter is discarded when it lands, so it must not
    // keep this new load from starting.
    this.#generation += 1;
    this.loading = false;
    this.items = [];
    this.#cursor = null;
    this.hasMore = true;
    this.openIndex = null;
    this.#messages.error = '';
    await this.loadMore();
    void this.#loadCounts();
  }

  async loadMore() {
    if (this.loading || !this.hasMore) return;
    const generation = this.#generation;
    this.loading = true;
    try {
      const page = await fetchWatchPage({ cursor: this.#cursor, tags: this.filterTags, untagged: this.untaggedOnly });
      if (generation !== this.#generation) return;

      const known = new Set(this.items.map((item) => item.id));
      const fresh = page.items.filter((item) => !known.has(item.id) && !this.#hidden.has(item.id));
      this.items = [...this.items, ...fresh];
      this.#cursor = page.cursor;
      this.hasMore = page.hasMore;
    } catch (error) {
      if (generation === this.#generation) this.#messages.error = messageOf(error, "Loading the feed failed");
    } finally {
      if (generation === this.#generation) this.loading = false;
    }
  }

  async #loadCounts() {
    try {
      const summary = await fetchTagSummary();
      this.tagCounts = summary.tags;
      this.totalCount = summary.total;
      this.untaggedCount = summary.untagged;
    } catch (error) {
      console.warn("Could not load tag counts", error);
    }
  }

  // ==========================================================================================
  // The filter
  // ==========================================================================================

  showAll() {
    this.#setFilter(false, []);
  }

  showUntagged() {
    this.#setFilter(true, []);
  }

  /** @param {string} tag */
  toggleTag(tag) {
    const tags = this.filterTags.includes(tag) ? this.filterTags.filter((value) => value !== tag) : [...this.filterTags, tag];
    this.#setFilter(false, tags);
  }

  /**
   * @param {boolean} untaggedOnly
   * @param {string[]} tags
   */
  #setFilter(untaggedOnly, tags) {
    this.untaggedOnly = untaggedOnly;
    this.filterTags = tags;
    void this.restart();
  }

  // ==========================================================================================
  // The viewer
  // ==========================================================================================

  /** @param {number} index */
  open(index) {
    this.openIndex = index;
  }

  close() {
    this.openIndex = null;
  }

  /**
   * Moves the viewer by `delta` items, loading the next page near the end.
   * @param {number} delta
   * @returns {Promise<number | null>} the new index, or null when it did not move
   */
  async step(delta) {
    if (this.openIndex == null) return null;
    const next = this.openIndex + delta;
    if (next < 0) return null;
    if (next >= this.items.length - LOAD_AHEAD && this.hasMore) await this.loadMore();
    if (next >= this.items.length) return null;
    this.openIndex = next;
    return next;
  }

  /**
   * Tags show at once; the save runs in the background (in order per item) and its result,
   * or the previous tags if it fails, replaces what is shown.
   * @param {WatchItem} item
   * @param {{ add?: string[], remove?: string[] }} change
   */
  async changeTags(item, change) {
    const before = this.items.find((entry) => entry.id === item.id)?.tags || [];
    const removed = new Set(change.remove || []);
    this.#setItemTags(item.id, [
      ...before.filter((tag) => !removed.has(tag)),
      ...(change.add || []).filter((tag) => !before.includes(tag))
    ]);
    if (change.add?.length) this.#onTagsSaved(change.add);

    this.pendingSaves += 1;
    this.#messages.error = '';
    try {
      this.#setItemTags(item.id, await updateItemTags(item.id, change));
    } catch (error) {
      this.#setItemTags(item.id, before);
      this.#messages.error = messageOf(error, "Saving tags failed");
    } finally {
      this.pendingSaves -= 1;
    }
  }

  /**
   * @param {string} id
   * @param {string[]} tags
   */
  #setItemTags(id, tags) {
    this.items = this.items.map((entry) => (entry.id === id ? { ...entry, tags } : entry));
  }

  // ==========================================================================================
  // Delete and Undo
  // ==========================================================================================

  /** Deletes the open item, moves the viewer to the next one, and offers Undo for a while. */
  async deleteOpenItem() {
    const index = this.openIndex;
    const item = index == null ? null : this.items[index];
    if (index == null || !item || this.deleting) return;

    this.deleting = true;
    this.#messages.error = '';
    try {
      await deleteFromVault(item.id);
    } catch (error) {
      this.#messages.error = messageOf(error, "Deleting failed");
      return;
    } finally {
      this.deleting = false;
    }

    this.#hidden.add(item.id);
    this.items = this.items.filter((entry) => entry.id !== item.id);
    this.totalCount = Math.max(0, this.totalCount - 1);
    if (this.items.length === 0) {
      this.openIndex = null;
    } else {
      this.openIndex = Math.min(index, this.items.length - 1);
      if (this.openIndex >= this.items.length - LOAD_AHEAD && this.hasMore) void this.loadMore();
    }

    this.dismissUndo();
    this.undo = { item, index };
    this.#undoTimer = setTimeout(() => this.dismissUndo(), UNDO_SECONDS * 1000);
  }

  /** Brings the last deleted item back, in its old place. */
  async undoDelete() {
    if (!this.undo) return;
    const { item, index } = this.undo;
    this.dismissUndo();
    try {
      await restoreToVault(item.id);
      this.itemRestored(item.id);
      const at = Math.min(index, this.items.length);
      this.items = [...this.items.slice(0, at), item, ...this.items.slice(at)];
    } catch (error) {
      this.#messages.error = messageOf(error, "Restoring failed");
    }
  }

  dismissUndo() {
    if (this.#undoTimer) clearTimeout(this.#undoTimer);
    this.#undoTimer = null;
    this.undo = null;
  }

  /**
   * An item came back (Undo, or Restore in the deleted list): it may show in the feed again.
   * @param {string} id
   */
  itemRestored(id) {
    this.#hidden.delete(id);
    this.totalCount += 1;
  }

  /** Stops timers and ignores pages still loading. Call when the tab closes. */
  destroy() {
    this.#generation += 1;
    this.dismissUndo();
  }
}
