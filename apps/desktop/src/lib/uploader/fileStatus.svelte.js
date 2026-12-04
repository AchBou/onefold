// What the uploader knows about each file in the watched folder, keyed by path.
//
// Every answer about a file lands here: its hash, whether the vault holds it, which parts
// are missing, whether it is real media, its saved tags, and what is being done to it right
// now. The other uploader stores only read and write through this class, so the rules for
// "which list tab is this file in?" sit in one place (categoryOf).

/**
 * @typedef {import('./fileInfo.js').FileCategory} FileCategory
 * @typedef {'pending' | 'done' | 'failed'} CheckStatus
 * @typedef {{ exists: boolean, repairNeeded: boolean, missing: string[], tags: string[] }} VaultAnswer
 */

/**
 * What is being done to a file right now: 'uploading', 'repairing', 'thumbnailing',
 * 'purging' (deleting from the vault), 'removing' (leaving the PC), 'completed', 'failed'.
 * The first four talk to the vault, so the uploader counts as busy while any file has one.
 */
export const VAULT_ACTIONS = ['uploading', 'repairing', 'thumbnailing', 'purging'];

export class FileStatusBook {
  /** @type {Record<string, string>} the file's SHA-256, which is its id in the vault */
  hashes = $state({});
  /** @type {Record<string, CheckStatus>} whether the file was looked up in the vault yet */
  checks = $state({});
  /** @type {Record<string, boolean>} */
  inVault = $state({});
  /** @type {Record<string, boolean>} in the vault, but the original or thumbnail is missing */
  repairNeeded = $state({});
  /** @type {Record<string, string[]>} 'original', 'thumbnail' */
  missingParts = $state({});
  /** @type {Record<string, string>} why the file is not real media (e.g. a web page saved as .webm) */
  problems = $state({});
  /** @type {Record<string, string[]>} the file's tags in the vault */
  savedTags = $state({});
  /** @type {Record<string, string>} see VAULT_ACTIONS above */
  work = $state({});

  /** True while any file is busy with a vault action. */
  busyWithVault = $derived(Object.values(this.work).some((status) => VAULT_ACTIONS.includes(status)));

  /**
   * Which list tab a file belongs to. A file stays in "New" while it uploads, then moves on.
   * @param {string} path
   * @returns {FileCategory}
   */
  categoryOf(path) {
    if (this.work[path] === 'failed' || this.checks[path] === 'failed' || this.problems[path]) return 'failed';
    if (this.checks[path] !== 'done') return 'checking';
    if (this.inVault[path]) return this.repairNeeded[path] ? 'repair' : 'uploaded';
    return 'new';
  }

  /**
   * True when the file was hashed and the vault's answer is known, so it need not be checked again.
   * @param {string} path
   */
  isKnown(path) {
    return typeof this.hashes[path] === 'string' && typeof this.inVault[path] === 'boolean';
  }

  // --- Answers from the folder check ---------------------------------------------------------

  /**
   * @param {string} path
   * @param {string | null} problem  null when the file is real media
   */
  recordProblem(path, problem) {
    if (problem) this.problems[path] = problem;
    else delete this.problems[path];
  }

  /**
   * Stores what the vault said about a file (see classifyIntegrity in uploadSafety.js).
   * @param {string} path
   * @param {string} hash
   * @param {VaultAnswer} answer
   */
  recordVaultAnswer(path, hash, answer) {
    this.hashes[path] = hash;
    this.inVault[path] = answer.exists;
    this.checks[path] = 'done';
    this.repairNeeded[path] = answer.repairNeeded;
    this.missingParts[path] = answer.missing;
    this.savedTags[path] = answer.tags;
  }

  /** @param {string} path */
  recordCheckFailed(path) {
    this.inVault[path] = false;
    this.checks[path] = 'failed';
    this.repairNeeded[path] = false;
    this.missingParts[path] = [];
  }

  // --- Changes made by the uploader ------------------------------------------------------------

  /**
   * The file is now complete in the vault.
   * @param {string} path
   * @param {string} hash
   */
  markStored(path, hash) {
    this.hashes[path] = hash;
    this.inVault[path] = true;
    this.checks[path] = 'done';
    this.repairNeeded[path] = false;
    this.missingParts[path] = [];
  }

  /**
   * The file was deleted from the vault, so it is "New" again; uploading it restores it.
   * @param {string} path
   * @param {string} hash
   */
  markDeleted(path, hash) {
    this.markStored(path, hash);
    this.inVault[path] = false;
    this.savedTags[path] = [];
    delete this.work[path];
  }

  /**
   * The original is in the vault but its thumbnail is not.
   * @param {string} path
   */
  markThumbnailMissing(path) {
    this.repairNeeded[path] = true;
    this.missingParts[path] = ['thumbnail'];
  }

  // --- Forgetting ------------------------------------------------------------------------------

  /**
   * Forgets what is known about files that changed or left the folder, so they are checked again.
   * @param {string[]} paths  Windows paths
   */
  forget(paths) {
    for (const path of paths) {
      delete this.hashes[path];
      delete this.inVault[path];
      delete this.checks[path];
      delete this.repairNeeded[path];
      delete this.missingParts[path];
      delete this.problems[path];
    }
  }

  /**
   * Marks files to be checked again from scratch (the ↻ button).
   * @param {string[]} paths
   */
  resetForRecheck(paths) {
    for (const path of paths) {
      delete this.hashes[path];
      delete this.inVault[path];
      delete this.repairNeeded[path];
      delete this.missingParts[path];
      this.checks[path] = 'pending';
    }
  }

  /**
   * Starts a new listing: files known before are 'done', the rest 'pending'.
   * Returns the paths that still need a check.
   * @param {string[]} paths  every file now in the folder
   * @returns {string[]}
   */
  startListing(paths) {
    /** @type {Record<string, CheckStatus>} */
    const next = {};
    const toCheck = [];
    for (const path of paths) {
      const known = this.isKnown(path);
      next[path] = known ? 'done' : 'pending';
      if (!known) toCheck.push(path);
    }
    this.checks = next;
    return toCheck;
  }
}
