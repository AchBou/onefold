import { computeFileHash } from "$lib/media/fileHash.js";
import { uploadThumbnail } from "$lib/media/thumbnails.js";
import { checkAssetIntegrityByHex } from "$lib/vault/integrity.js";
import { deleteFromVault } from "$lib/vault/items.js";
import { registerUploadedFile, uploadFile } from "$lib/vault/uploads.js";
import { formatUploadFailureMessage, getErrorDetail, getFileExt, isVideoFile, newestFirst, plural } from "./fileInfo.js";
import { retryVideoFrame } from "./previews.svelte.js";
import { moveNotMediaToRecycleBin, moveUploadedToRecycleBin } from "./recycleBin.js";

/**
 * @typedef {import('./fileInfo.js').FileEntry} FileEntry
 * @typedef {import('./fileStatus.svelte.js').FileStatusBook} FileStatusBook
 * @typedef {import('./watchedFolder.svelte.js').WatchedFolder} WatchedFolder
 * @typedef {import('./uploadTags.svelte.js').UploadTags} UploadTags
 * @typedef {import('../messages.svelte.js').Messages} Messages
 * @typedef {'keep' | 'recycle'} AfterUpload
 * @typedef {{ path: string, name: string, index: number, total: number }} CurrentUpload
 */

// What happens to a file once it is safely in the vault. Remembered between launches;
// Recycle Bin by default, since the vault is meant to be the only copy.
const AFTER_UPLOAD_KEY = 'onefold-after-upload';

/** @returns {AfterUpload} */
function loadAfterUpload() {
  return localStorage.getItem(AFTER_UPLOAD_KEY) === 'keep' ? 'keep' : 'recycle';
}

/**
 * The uploader's work on files: upload, repair, new cover, delete from the vault, the
 * "all" batches, and moving files off this PC once the vault confirms it holds them.
 *
 * Questions to the person ("Delete this from the vault?") are asked by the screen before it
 * calls these methods; this class only does the work and reports through Messages.
 */
export class UploadActions {
  /** @type {CurrentUpload | null} the file being uploaded right now, for the "now uploading" card */
  current = $state(null);
  isRemoving = $state(false);
  /** @type {AfterUpload} */
  afterUpload = $state(loadAfterUpload());

  /** True while any file is busy with the vault. */
  get isUploading() {
    return this.#status.busyWithVault;
  }

  #status;
  #folder;
  #tags;
  #messages;

  /**
   * @param {{ status: FileStatusBook, folder: WatchedFolder, tags: UploadTags, messages: Messages }} options
   */
  constructor({ status, folder, tags, messages }) {
    this.#status = status;
    this.#folder = folder;
    this.#tags = tags;
    this.#messages = messages;
  }

  /** @param {AfterUpload} value */
  setAfterUpload(value) {
    this.afterUpload = value;
    localStorage.setItem(AFTER_UPLOAD_KEY, value);
    if (value === 'recycle') void this.recycleAlreadyInVault();
  }

  // ==========================================================================================
  // One file
  // ==========================================================================================

  /** @param {FileEntry} file */
  async uploadOne(file) {
    this.current = { path: file.path, name: file.name, index: 1, total: 1 };
    try {
      await this.#upload(file);
      await this.#recycleAfterUpload(file);
    } finally {
      if (this.current?.path === file.path) this.current = null;
    }
  }

  /** @param {FileEntry} file */
  async repairOne(file) {
    await this.#repair(file);
    await this.#recycleAfterUpload(file);
  }

  /**
   * "New cover": makes and uploads a fresh thumbnail.
   * @param {FileEntry} file
   */
  async newCover(file) {
    const work = this.#status.work;
    try {
      work[file.path] = 'thumbnailing';
      const hash = await this.#hashOf(file);
      await uploadThumbnail(file.path, hash);

      this.#status.markStored(file.path, hash);
      work[file.path] = 'completed';
      this.#messages.notice = `New cover uploaded for ${file.name}.`;
      // Try the local preview again too, in case it failed earlier.
      if (isVideoFile(file.name)) retryVideoFrame(file.path);
      void this.#refreshParts(file, hash);
    } catch (error) {
      console.error("Error regenerating thumbnail:", error);
      work[file.path] = 'failed';
      this.#messages.error = formatUploadFailureMessage(file, "Failed to regenerate thumbnail for", error);
    }
  }

  /**
   * Deletes the item from the vault (restorable for 30 days). The local file is not touched.
   * @param {FileEntry} file
   */
  async deleteFromVault(file) {
    const work = this.#status.work;
    try {
      work[file.path] = 'purging';
      const hash = await this.#hashOf(file);
      await deleteFromVault(hash);

      this.#status.markDeleted(file.path, hash);
      this.#messages.error = '';
      this.#messages.notice = `Deleted ${file.name} from the vault. Restore it from Watch → Deleted within 30 days.`;
    } catch (error) {
      console.error("Error deleting from the vault:", error);
      work[file.path] = 'failed';
      this.#messages.error = `Failed to delete ${file.name} from the vault: ${getErrorDetail(error)}`;
    }
  }

  // ==========================================================================================
  // Batches
  // ==========================================================================================

  /** Uploads every new file, newest first, one at a time. */
  async uploadAll() {
    this.#messages.clear();
    const queue = [...this.#folder.uploadable].sort(newestFirst);
    let uploaded = 0;
    let recycled = 0;
    try {
      for (const [index, file] of queue.entries()) {
        this.current = { path: file.path, name: file.name, index: index + 1, total: queue.length };
        await this.#upload(file);
        if (this.#status.work[file.path] === 'completed') uploaded += 1;
        recycled += await this.#recycleAfterUpload(file);
      }
      if (uploaded > 0) {
        this.#messages.notice = `Uploaded ${plural(uploaded)}` + (recycled > 0 ? `, moved ${recycled} to the Recycle Bin.` : '.');
      }
    } catch (error) {
      console.error("Error in Upload All:", error);
      this.#messages.error = `Upload All failed: ${getErrorDetail(error)}`;
    } finally {
      this.current = null;
    }
  }

  async repairAll() {
    const queue = this.#folder.filesWith('repair');
    for (const [index, file] of queue.entries()) {
      this.current = { path: file.path, name: file.name, index: index + 1, total: queue.length };
      await this.#repair(file);
    }
    this.current = null;
    // Repaired items are complete in the vault, so they leave the PC like uploads do.
    await this.recycleAlreadyInVault();
  }

  // ==========================================================================================
  // Leaving the PC
  // ==========================================================================================

  /**
   * With "Move to Recycle Bin" on, files the check found already in the vault leave the PC
   * too, not only the ones uploaded now. Runs after each folder check.
   */
  async recycleAlreadyInVault() {
    if (this.afterUpload !== 'recycle' || this.isUploading || this.isRemoving || this.current) return;
    const targets = [...this.#folder.removable];
    if (targets.length === 0) return;

    const moved = await this.removeFromPc(targets, { quiet: true });
    if (moved > 0) {
      this.#messages.notice = `Moved ${plural(moved)} already in the vault to the Recycle Bin.`;
    }
  }

  /**
   * Moves files to the Recycle Bin once the vault confirms it holds them. Each file is checked
   * with the vault and hashed again first (recycleBin.js); anything not confirmed stays.
   * Returns how many files were moved.
   * @param {FileEntry[]} targets
   * @param {{ quiet?: boolean }} [options]  quiet: no "Moved N" notice (the caller writes its own)
   * @returns {Promise<number>}
   */
  async removeFromPc(targets, { quiet = false } = {}) {
    const hashes = this.#status.hashes;
    const work = this.#status.work;
    const removable = targets.filter((file) => hashes[file.path]);
    if (!this.#folder.path || removable.length === 0) return 0;

    for (const file of removable) work[file.path] = 'removing';
    this.isRemoving = true;
    try {
      const { moved, errors } = await moveUploadedToRecycleBin(
        this.#folder.path,
        removable.map((file) => ({ path: file.path, name: file.name, hash: hashes[file.path] }))
      );

      const movedPaths = this.#folder.dropMoved(moved);
      for (const file of removable) {
        if (movedPaths.has(file.path)) delete work[file.path];
        else work[file.path] = 'completed';
      }

      if (errors.length > 0) {
        this.#messages.error = `Kept ${plural(errors.length)} on this PC: ${errors.join('; ')}`;
      }
      if (moved.length > 0 && !quiet) {
        this.#messages.notice = `Moved ${plural(moved.length)} to the Recycle Bin.`;
      }
      return moved.length;
    } catch (error) {
      console.error("Error removing files from PC:", error);
      for (const file of removable) work[file.path] = 'completed';
      this.#messages.error = `Could not remove files from this PC: ${getErrorDetail(error)}`;
      return 0;
    } finally {
      this.isRemoving = false;
    }
  }

  /**
   * Moves files that are not real media to the Recycle Bin.
   * @param {FileEntry[]} targets
   */
  async recycleNotMedia(targets) {
    if (!this.#folder.path || targets.length === 0) return;

    this.isRemoving = true;
    try {
      const { moved, errors } = await moveNotMediaToRecycleBin(
        this.#folder.path,
        targets.map((file) => ({ path: file.path, hash: this.#status.hashes[file.path] }))
      );
      for (const path of this.#folder.dropMoved(moved)) delete this.#status.work[path];

      this.#messages.error = errors.length > 0 ? `Kept ${plural(errors.length)}: ${errors.join('; ')}` : '';
      if (moved.length > 0) this.#messages.notice = `Moved ${plural(moved.length)} to the Recycle Bin.`;
    } catch (error) {
      this.#messages.error = `Could not move the files: ${getErrorDetail(error)}`;
    } finally {
      this.isRemoving = false;
    }
  }

  // ==========================================================================================
  // The steps
  // ==========================================================================================

  /**
   * Uploads one new file: the original, then its thumbnail, then registers it with its tags.
   * The vault only lists the item once both files are there.
   * @param {FileEntry} file
   */
  async #upload(file) {
    const status = this.#status;
    if (status.problems[file.path]) {
      status.work[file.path] = 'failed';
      this.#messages.error = `${file.name}: ${status.problems[file.path]}`;
      return;
    }

    try {
      status.work[file.path] = 'uploading';
      const hash = await this.#hashOf(file);

      await uploadFile(file.path, hash, { registerMetadata: false });
      status.hashes[file.path] = hash;
      status.checks[file.path] = 'done';

      try {
        await uploadThumbnail(file.path, hash);
      } catch (thumbnailError) {
        console.error("Error uploading thumbnail:", thumbnailError);
        status.markThumbnailMissing(file.path);
        throw new Error(`the thumbnail could not be made or uploaded: ${getErrorDetail(thumbnailError)}`);
      }

      const tags = this.#tags.forUpload(file.path);
      await registerUploadedFile(hash, getFileExt(file.name), tags);
      this.#tags.markUploaded(file.path, tags);

      status.markStored(file.path, hash);
      status.work[file.path] = 'completed';
    } catch (error) {
      console.error("Error uploading file:", error);
      status.work[file.path] = 'failed';
      this.#messages.error = `Failed to upload ${file.name}: ${getErrorDetail(error)}`;
    }
  }

  /**
   * Uploads only the parts the vault is missing. A file with no vault entry is uploaded fully.
   * @param {FileEntry} file
   */
  async #repair(file) {
    const work = this.#status.work;
    try {
      work[file.path] = 'repairing';
      const hash = await this.#hashOf(file);
      const integrity = await checkAssetIntegrityByHex(hash);

      if (!integrity?.metadataExists) {
        await this.#upload(file);
        return;
      }
      if (!integrity.originalExists) await uploadFile(file.path, hash);
      if (!integrity.thumbnailExists) await uploadThumbnail(file.path, hash);

      this.#status.markStored(file.path, hash);
      work[file.path] = 'completed';
    } catch (error) {
      console.error("Error repairing file:", error);
      work[file.path] = 'failed';
      this.#messages.error = formatUploadFailureMessage(file, "Failed to repair", error);
    }
  }

  /**
   * With "Move to Recycle Bin" on, a file leaves the PC as soon as its upload completes.
   * @param {FileEntry} file
   * @returns {Promise<number>} 1 when the file was moved
   */
  async #recycleAfterUpload(file) {
    if (this.afterUpload === 'recycle' && this.#status.work[file.path] === 'completed') {
      return this.removeFromPc([file], { quiet: true });
    }
    return 0;
  }

  /**
   * Asks the vault again after a change, to show exactly which parts it holds.
   * @param {FileEntry} file
   * @param {string} hash
   */
  async #refreshParts(file, hash) {
    const integrity = await checkAssetIntegrityByHex(hash);
    this.#status.repairNeeded[file.path] = Boolean(integrity?.repairRequired);
    this.#status.missingParts[file.path] = Array.isArray(integrity?.missing) ? integrity.missing : [];
  }

  /**
   * The file's hash, from the check if it ran, or computed now.
   * @param {FileEntry} file
   */
  async #hashOf(file) {
    return this.#status.hashes[file.path] || await computeFileHash(file.path);
  }
}
