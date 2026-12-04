import { fetchTagSummary, updateItemTags } from "$lib/vault/tags.js";
import { getErrorDetail } from "./fileInfo.js";

/**
 * @typedef {import('./fileInfo.js').FileEntry} FileEntry
 * @typedef {import('./fileStatus.svelte.js').FileStatusBook} FileStatusBook
 * @typedef {import('../messages.svelte.js').Messages} Messages
 */

/**
 * Tags in the uploader.
 *
 * - New files carry tags until they upload: the batch tags (for every file) plus the tags
 *   typed on their own row (`pending`).
 * - Files already in the vault show their saved tags (in the FileStatusBook) and change them
 *   at once through `changeSaved`.
 * - `suggestions` are the tags already used in the vault, for the quick tag bubbles.
 */
export class UploadTags {
  /** @type {string[]} tags for every file uploaded from this folder */
  batch = $state([]);
  /** @type {Record<string, string[]>} tags typed on a new file's row, by path */
  pending = $state({});
  /** @type {string[]} */
  suggestions = $state([]);

  #status;
  #messages;

  /**
   * @param {{ status: FileStatusBook, messages: Messages }} options
   */
  constructor({ status, messages }) {
    this.#status = status;
    this.#messages = messages;
  }

  async loadSuggestions() {
    try {
      this.suggestions = (await fetchTagSummary()).tags.map((entry) => entry.tag);
    } catch (error) {
      console.warn("Could not load tag suggestions", error);
    }
  }

  /**
   * Adds newly used tags to the suggestions without reloading them.
   * @param {string[]} tags
   */
  remember(tags) {
    const missing = tags.filter((tag) => !this.suggestions.includes(tag));
    if (missing.length) this.suggestions = [...this.suggestions, ...missing];
  }

  // --- Batch tags ------------------------------------------------------------------------------

  /** @param {string[]} tags */
  addToBatch(tags) {
    this.batch = [...new Set([...this.batch, ...tags])];
  }

  /** @param {string} tag */
  removeFromBatch(tag) {
    this.batch = this.batch.filter((value) => value !== tag);
  }

  // --- A new file's own tags -------------------------------------------------------------------

  /**
   * The tags a new file uploads with: the batch tags plus its own.
   * @param {string} path
   */
  forUpload(path) {
    return [...new Set([...this.batch, ...(this.pending[path] || [])])];
  }

  /**
   * @param {string} path
   * @param {string[]} tags
   */
  addPending(path, tags) {
    this.pending[path] = [...new Set([...(this.pending[path] || []), ...tags])];
  }

  /**
   * @param {string} path
   * @param {string} tag
   */
  removePending(path, tag) {
    this.pending[path] = (this.pending[path] || []).filter((value) => value !== tag);
  }

  /**
   * After an upload: the tags now live in the vault, so the row stops holding them.
   * @param {string} path
   * @param {string[]} tags
   */
  markUploaded(path, tags) {
    this.#status.savedTags[path] = tags;
    delete this.pending[path];
    this.remember(tags);
  }

  // --- Tags of a file already in the vault -----------------------------------------------------

  /**
   * Shows the change at once, saves it, and puts the old tags back if saving fails.
   * @param {FileEntry} file
   * @param {{ add?: string[], remove?: string[] }} change
   */
  async changeSaved(file, change) {
    const hash = this.#status.hashes[file.path];
    if (!hash) return;

    const saved = this.#status.savedTags;
    const before = saved[file.path] || [];
    const removed = new Set(change.remove || []);
    saved[file.path] = [
      ...before.filter((tag) => !removed.has(tag)),
      ...(change.add || []).filter((tag) => !before.includes(tag))
    ];
    this.remember(change.add || []);

    try {
      saved[file.path] = await updateItemTags(hash, change);
    } catch (error) {
      saved[file.path] = before;
      this.#messages.error = `Could not save tags for ${file.name}: ${getErrorDetail(error)}`;
    }
  }
}
