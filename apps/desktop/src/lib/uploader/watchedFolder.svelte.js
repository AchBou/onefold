import { open } from "@tauri-apps/plugin-dialog";

import { inspectMediaHeader } from "$lib/media/mediaHeader.js";
import { computeFileHash } from "$lib/media/fileHash.js";
import { checkAssetIntegrityByHex } from "$lib/vault/integrity.js";
import { getErrorDetail, newestFirst, toWindowsPath } from "./fileInfo.js";
import { listMediaFiles, watchFolder } from "./folderReader.js";
import { classifyIntegrity, describeMediaProblem } from "./uploadSafety.js";
import { poolSizeFor, runInPool } from "./workerPool.js";

/**
 * @typedef {import('./fileInfo.js').FileEntry} FileEntry
 * @typedef {import('./fileInfo.js').ListTab} ListTab
 * @typedef {import('./fileInfo.js').FileCategory} FileCategory
 * @typedef {import('./fileStatus.svelte.js').FileStatusBook} FileStatusBook
 * @typedef {import('../messages.svelte.js').Messages} Messages
 */

/**
 * The folder the uploader watches: choosing it, listing its photos and videos, following
 * changes, and checking each file against the vault in the background.
 *
 * A check hashes the file, looks at its first bytes to catch fake media, then asks the vault
 * what it holds. Answers go into the FileStatusBook. When a check finishes, `onChecked` runs
 * (the uploader then moves files already in the vault off the PC, if that setting is on).
 */
export class WatchedFolder {
  /** The chosen folder, '' until one is chosen. */
  path = $state('');
  /** @type {FileEntry[]} the folder's media files */
  files = $state.raw([]);
  isLoading = $state(false);
  isWatching = $state(false);

  /** Progress of the background check, for "Checking files against the vault… 3/40". */
  isChecking = $state(false);
  checkedCount = $state(0);
  checkTotal = $state(0);

  /** How many files are in each list tab ("checking" files are in none but All). */
  tabCounts = $derived.by(() => {
    /** @type {Record<ListTab, number>} */
    const counts = { new: 0, uploaded: 0, repair: 0, failed: 0, all: this.files.length };
    for (const file of this.files) {
      const category = this.#status.categoryOf(file.path);
      if (category !== 'checking') counts[category] += 1;
    }
    return counts;
  });

  /** New files that are checked and may be uploaded. */
  uploadable = $derived(this.files.filter((file) =>
    this.#status.checks[file.path] === 'done' &&
    !this.#status.inVault[file.path] &&
    !this.#status.problems[file.path] &&
    this.#status.work[file.path] !== 'completed'
  ));

  /** Files uploaded and complete in the vault, so they may leave this PC. */
  removable = $derived(this.files.filter((file) =>
    this.#status.categoryOf(file.path) === 'uploaded' && this.#status.hashes[file.path]
  ));

  /** Files flagged as not real media; they were never uploaded. */
  notMedia = $derived(this.files.filter((file) => this.#status.problems[file.path] && this.#status.hashes[file.path]));

  #status;
  #messages;
  #onChecked;
  /** @type {(() => void) | null} */
  #stopWatcher = null;
  /** Date and size per path, so watcher refreshes only read details of files that changed. */
  #details = new Map();
  // Each listing gets a new number. Answers from an older check (the folder changed
  // meanwhile) see a different number and are thrown away.
  #generation = 0;

  /**
   * @param {{ status: FileStatusBook, messages: Messages, onChecked: () => void }} options
   */
  constructor({ status, messages, onChecked }) {
    this.#status = status;
    this.#messages = messages;
    this.#onChecked = onChecked;
  }

  /**
   * The files under a list tab, newest first.
   * @param {ListTab} tab
   */
  filesIn(tab) {
    return this.files
      .filter((file) => tab === 'all' || this.#status.categoryOf(file.path) === tab)
      .sort(newestFirst);
  }

  /** @param {FileCategory} category */
  filesWith(category) {
    return this.files.filter((file) => this.#status.categoryOf(file.path) === category);
  }

  // ==========================================================================================
  // Choosing and watching
  // ==========================================================================================

  /** Asks for a folder, lists it, and starts watching it. */
  async choose() {
    try {
      this.#messages.error = '';
      this.isLoading = true;
      this.stopWatching();

      const selected = await open({ directory: true, multiple: false, title: "Select a folder" });
      if (selected) {
        this.path = selected;
        await this.#list(selected);
        await this.#startWatching(selected);
      }
    } catch (error) {
      console.error("Error selecting folder:", error);
      this.#messages.error = `Error selecting folder: ${getErrorDetail(error)}`;
    } finally {
      this.isLoading = false;
    }
  }

  stopWatching() {
    this.#stopWatcher?.();
    this.#stopWatcher = null;
    this.isWatching = false;
  }

  /**
   * A changed file forgets its status at once; the list refreshes in place once the changes
   * settle, checking only the files that changed.
   * @param {string} path
   */
  async #startWatching(path) {
    try {
      this.#stopWatcher = await watchFolder(path, {
        onPathsChanged: (paths) => this.#forget(paths),
        onSettled: () => this.#list(path, { quiet: true })
      });
      this.isWatching = true;
    } catch (error) {
      console.error("Error setting up file watcher:", error);
      this.#messages.error = `Error setting up file watcher: ${getErrorDetail(error)}`;
      this.isWatching = false;
    }
  }

  /**
   * Lists the folder's media files and starts checking the ones not checked yet.
   * `quiet` keeps the current list on screen (used for watcher refreshes).
   * @param {string} path
   * @param {{ quiet?: boolean }} [options]
   */
  async #list(path, { quiet = false } = {}) {
    try {
      if (!quiet) {
        this.#messages.error = '';
        this.isLoading = true;
      }
      const generation = this.#nextGeneration();

      this.files = await listMediaFiles(path, this.#details);
      const toCheck = new Set(this.#status.startListing(this.files.map((file) => file.path)));

      void this.#checkAgainstVault(this.files.filter((file) => toCheck.has(file.path)), generation);
    } catch (error) {
      console.error("Error loading files:", error);
      this.#messages.error = `Error loading files: ${getErrorDetail(error)}`;
      if (!quiet) this.files = [];
    } finally {
      if (!quiet) this.isLoading = false;
    }
  }

  /**
   * Forgets files that changed or left, so they are read and checked again.
   * @param {string[]} paths
   */
  #forget(paths) {
    const windowsPaths = paths.map(toWindowsPath);
    for (const path of windowsPaths) this.#details.delete(path);
    this.#status.forget(windowsPaths);
  }

  /**
   * Takes files that were moved off the PC out of the list. Returns their paths.
   * @param {string[]} movedPaths
   * @returns {Set<string>}
   */
  dropMoved(movedPaths) {
    const moved = new Set(movedPaths.map(toWindowsPath));
    this.files = this.files.filter((file) => !moved.has(file.path));
    this.#forget([...moved]);
    return moved;
  }

  // ==========================================================================================
  // Checking against the vault
  // ==========================================================================================

  /** The ↻ button: forget every answer and check the whole folder again. */
  async recheckAll() {
    if (!this.path || this.files.length === 0) return;

    this.#messages.error = '';
    const generation = this.#nextGeneration();
    this.#status.resetForRecheck(this.files.map((file) => file.path));
    await this.#checkAgainstVault(this.files, generation);
  }

  /** Starts a new generation, so answers from the previous check are ignored. */
  #nextGeneration() {
    this.#generation += 1;
    this.isChecking = false;
    this.checkedCount = 0;
    this.checkTotal = 0;
    return this.#generation;
  }

  /**
   * Checks files a few at a time (see workerPool.js).
   * @param {FileEntry[]} files
   * @param {number} generation
   */
  async #checkAgainstVault(files, generation) {
    if (files.length === 0) return;

    const isStale = () => generation !== this.#generation;
    this.isChecking = true;
    this.checkedCount = 0;
    this.checkTotal = files.length;

    /** @param {FileEntry} file */
    const checkAndCount = async (file) => {
      await this.#checkOne(file, isStale);
      if (!isStale()) this.checkedCount += 1;
    };

    try {
      await runInPool(files, poolSizeFor(navigator.hardwareConcurrency), checkAndCount, isStale);
    } finally {
      if (!isStale()) {
        this.isChecking = false;
        this.#onChecked();
      }
    }
  }

  /**
   * Checks one file and stores the answer, unless the check became stale meanwhile.
   * @param {FileEntry} file
   * @param {() => boolean} isStale
   */
  async #checkOne(file, isStale) {
    try {
      const hash = await computeFileHash(file.path);
      const problem = describeMediaProblem(file.name, await inspectMediaHeader(file.path));
      if (isStale()) return;
      this.#status.recordProblem(file.path, problem);

      const integrity = await checkAssetIntegrityByHex(hash);
      if (!integrity) throw new Error("Integrity check failed");
      if (isStale()) return;
      this.#status.recordVaultAnswer(file.path, hash, classifyIntegrity(integrity));
    } catch (error) {
      console.error('Existence check failed for', file.path, error);
      if (isStale()) return;
      this.#status.recordCheckFailed(file.path);
      this.#messages.error ||= "Some files could not be checked. Recheck before uploading them.";
    }
  }
}
