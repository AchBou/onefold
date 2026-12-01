<script lang="ts">
  // The uploader: watch a folder, check every photo and video against the vault, upload the
  // new ones, repair incomplete ones, and move files off this PC once the vault has them.
  //
  // This component owns the state and the work. The screen pieces live in ./uploader/ and
  // only display what they are given and report clicks back here.
  //
  // Sections below, in order:
  //   1. State          the folder, each file's vault status, uploads, settings, tags
  //   2. Derived lists  which tab a file is in, counts, what can be uploaded or removed
  //   3. File rows      the state and actions handed to each FileRow
  //   4. Folder         choosing, listing and watching the folder
  //   5. Vault check    hashing files and asking the vault what it holds
  //   6. Upload         upload, repair, new cover, delete from vault
  //   7. Batches        upload all, repair all
  //   8. Leaving the PC moving files to the Recycle Bin once the vault confirms them
  //   9. Small helpers  copy a name, open a file, clean up

  import { open } from "@tauri-apps/plugin-dialog";
  import { openPath } from "@tauri-apps/plugin-opener";
  import { onDestroy, tick } from "svelte";

  import { checkAssetIntegrityByHex } from "$lib/functions/checkAssetIntegrity.js";
  import { computeFileHash } from "$lib/functions/computeFileHash.js";
  import { inspectMediaHeader, moveNotMediaToRecycleBin } from "$lib/functions/mediaCheck.js";
  import { moveUploadedToRecycleBin } from "$lib/functions/recycleUploaded.js";
  import { fetchTagSummary, updateItemTags } from "$lib/functions/tags.js";
  import { registerUploadedFile, uploadFile } from "$lib/functions/uploadFile.js";
  import { classifyIntegrity, describeMediaProblem } from "$lib/functions/uploadSafety.js";
  import { uploadThumbnail } from "$lib/functions/uploadThumbnail.js";
  import { deleteFromVault } from "$lib/functions/vaultItems.js";
  import {
    formatUploadFailureMessage,
    getErrorDetail,
    getFileExt,
    isVideoFile,
    LIST_TABS,
    newestFirst,
    plural,
    toWindowsPath
  } from "$lib/uploader/fileInfo.js";
  import type { FileCategory, FileEntry, FileRowActions, FileRowState, ListTab } from "$lib/uploader/fileInfo.js";
  import { listMediaFiles, watchFolder } from "$lib/uploader/folderReader.js";
  import { retryVideoFrame } from "$lib/uploader/previews.svelte.js";
  import { poolSizeFor, runInPool } from "$lib/uploader/workerPool.js";

  import DevicesPanel from "$lib/components/DevicesPanel.svelte";
  import TagEditor from "$lib/components/TagEditor.svelte";
  import WatchView from "$lib/components/WatchView.svelte";
  import AppHeader from "./uploader/AppHeader.svelte";
  import BulkActions from "./uploader/BulkActions.svelte";
  import FileRow from "./uploader/FileRow.svelte";
  import FolderBar from "./uploader/FolderBar.svelte";
  import ListTabs from "./uploader/ListTabs.svelte";
  import MessageBanner from "./uploader/MessageBanner.svelte";
  import NowUploading from "./uploader/NowUploading.svelte";

  type FileCheckStatus = 'pending' | 'done' | 'failed';
  type AfterUpload = 'keep' | 'recycle';
  type AppView = 'upload' | 'watch';
  type PathMap<T> = { [path: string]: T };

  // ==========================================================================================
  // 1. State
  // ==========================================================================================

  // --- The screen -------------------------------------------------------------------------
  let appView = $state<AppView>('upload');
  let showDevices = $state(false);
  let activeTab = $state<ListTab>('new');
  let errorMessage = $state("");
  let noticeMessage = $state("");

  // --- The watched folder -----------------------------------------------------------------
  let selectedPath = $state("");
  let files = $state<FileEntry[]>([]);
  let isLoading = $state(false);
  let isWatching = $state(false);
  let stopWatchingFolder: (() => void) | null = null;
  // Date and size per path, so watcher refreshes only stat files that changed.
  const fileDetailsCache = new Map<string, { modifiedAt: number; size: number | null }>();

  // --- Each file's status in the vault, by path ---------------------------------------------
  let fileHashes = $state<PathMap<string>>({});
  let fileCheckStatus = $state<PathMap<FileCheckStatus>>({});
  let fileExists = $state<PathMap<boolean>>({});
  let fileRepairNeeded = $state<PathMap<boolean>>({});
  let fileMissingParts = $state<PathMap<string[]>>({});
  // Files whose bytes are not real media (e.g. a web page saved as .webm): the reason.
  let fileProblem = $state<PathMap<string>>({});

  // The folder check runs in the background. Each new check gets a new number, so answers
  // from an older check (the folder changed meanwhile) are ignored.
  let scanGeneration = 0;
  let isScanningMetadata = $state(false);
  let scannedMetadataCount = $state(0);
  let totalMetadataCount = $state(0);

  // --- Uploads ----------------------------------------------------------------------------
  // What is happening to each file right now: 'uploading', 'repairing', 'thumbnailing',
  // 'purging' (deleting from the vault), 'removing' (leaving the PC), 'completed', 'failed'.
  let uploadStatus = $state<PathMap<string>>({});
  let isUploading = $state(false);
  let isRemoving = $state(false);
  let currentUpload = $state<{ path: string; name: string; index: number; total: number } | null>(null);
  const VAULT_ACTION_STATUSES = ['uploading', 'repairing', 'thumbnailing', 'purging'];

  // --- Settings ---------------------------------------------------------------------------
  // What happens to a file once it is safely in the vault. Remembered between launches;
  // Recycle Bin by default, since the vault is meant to be the only copy.
  const AFTER_UPLOAD_KEY = 'onefold-after-upload';
  let afterUpload = $state<AfterUpload>(localStorage.getItem(AFTER_UPLOAD_KEY) === 'keep' ? 'keep' : 'recycle');
  $effect(() => {
    localStorage.setItem(AFTER_UPLOAD_KEY, afterUpload);
  });

  // --- Tags -------------------------------------------------------------------------------
  // New files carry the tags typed on their row plus the batch tags until they upload;
  // files already in the vault show and edit their saved tags directly.
  let batchTags = $state<string[]>([]);
  let pendingTags = $state<PathMap<string[]>>({});
  let savedTags = $state<PathMap<string[]>>({});
  let tagSuggestions = $state<string[]>([]);

  // --- Row details ------------------------------------------------------------------------
  // The row whose tag box has focus shows the quick tag bubbles; other rows stay compact.
  let focusedRow = $state<string | null>(null);
  let copiedFilePath = $state("");
  let copiedTimer: number | null = null;

  // ==========================================================================================
  // 2. Derived lists
  // ==========================================================================================

  /** Which list tab a file belongs to. A file stays in "New" while it uploads, then moves on. */
  function getFileCategory(file: FileEntry): FileCategory {
    if (uploadStatus[file.path] === 'failed' || fileCheckStatus[file.path] === 'failed' || fileProblem[file.path]) return 'failed';
    if (fileCheckStatus[file.path] !== 'done') return 'checking';
    if (fileExists[file.path]) return fileRepairNeeded[file.path] ? 'repair' : 'uploaded';
    return 'new';
  }

  const tabCounts = $derived.by(() => {
    const counts: Record<ListTab, number> = { new: 0, uploaded: 0, repair: 0, failed: 0, all: files.length };
    for (const file of files) {
      const category = getFileCategory(file);
      if (category !== 'checking') counts[category] += 1;
    }
    return counts;
  });

  /** The files shown under the current tab, newest first. */
  const visibleFiles = $derived(
    files
      .filter((file) => activeTab === 'all' || getFileCategory(file) === activeTab)
      .sort(newestFirst)
  );

  /** New files that are checked and may be uploaded. */
  const uploadableFiles = $derived(
    files.filter((file) =>
      fileCheckStatus[file.path] === 'done' &&
      !fileExists[file.path] &&
      !fileProblem[file.path] &&
      uploadStatus[file.path] !== 'completed'
    )
  );

  /** Files that are uploaded and complete in the vault, so they can leave this PC. */
  const removableFiles = $derived(files.filter((file) => getFileCategory(file) === 'uploaded' && fileHashes[file.path]));

  /** Files flagged as not real media; they were never uploaded. */
  const notMediaFiles = $derived(files.filter((file) => fileProblem[file.path] && fileHashes[file.path]));

  const emptyTabText = $derived(LIST_TABS.find((tab) => tab.id === activeTab)?.empty ?? '');

  // ==========================================================================================
  // 3. File rows
  // ==========================================================================================

  /** Everything one FileRow needs to show a file. */
  function rowStateFor(file: FileEntry): FileRowState {
    return {
      category: getFileCategory(file),
      uploadStatus: uploadStatus[file.path],
      isChecked: fileCheckStatus[file.path] === 'done',
      checkFailed: fileCheckStatus[file.path] === 'failed',
      inVault: Boolean(fileExists[file.path]),
      needsRepair: Boolean(fileRepairNeeded[file.path]),
      missingParts: fileMissingParts[file.path] || [],
      problem: fileProblem[file.path],
      savedTags: savedTags[file.path] || [],
      pendingTags: pendingTags[file.path] || [],
      isCurrent: currentUpload?.path === file.path,
      isFocused: focusedRow === file.path,
      isCopied: copiedFilePath === file.path
    };
  }

  /** What a FileRow may ask for. The functions are defined in the sections below. */
  const rowActions: FileRowActions = {
    open: openLocalFile,
    copyName: copyFileName,
    upload: handleSingleUpload,
    repair: handleSingleRepair,
    newCover: handleThumbnailRegeneration,
    deleteFromVault: handleDeleteFromVault,
    removeFromPc: (file) => removeFromPc([file]),
    recycleNotMedia: (file) => recycleNotMedia([file]),
    addPendingTags,
    removePendingTag,
    changeSavedTags,
    setFocused: (path) => focusedRow = path
  };

  // Keep the file being uploaded in view.
  $effect(() => {
    const path = currentUpload?.path;
    if (!path) return;
    tick().then(() => {
      document.querySelector(`[data-path="${CSS.escape(path)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });

  // --- Tags -------------------------------------------------------------------------------

  async function refreshTagSuggestions(): Promise<void> {
    try {
      tagSuggestions = (await fetchTagSummary()).tags.map((entry) => entry.tag);
    } catch (error) {
      console.warn("Could not load tag suggestions", error);
    }
  }
  void refreshTagSuggestions();

  /** Adds newly used tags to the suggestions without reloading them. */
  function rememberTags(tags: string[]): void {
    const missing = tags.filter((tag) => !tagSuggestions.includes(tag));
    if (missing.length) tagSuggestions = [...tagSuggestions, ...missing];
  }

  /** The tags a new file uploads with: the batch tags plus its own. */
  function tagsForUpload(file: FileEntry): string[] {
    return [...new Set([...batchTags, ...(pendingTags[file.path] || [])])];
  }

  function addPendingTags(file: FileEntry, tags: string[]): void {
    pendingTags[file.path] = [...new Set([...(pendingTags[file.path] || []), ...tags])];
  }

  function removePendingTag(file: FileEntry, tag: string): void {
    pendingTags[file.path] = (pendingTags[file.path] || []).filter((value) => value !== tag);
  }

  /** Changes the tags of a file already in the vault. Shows the change at once, undoes it on failure. */
  async function changeSavedTags(file: FileEntry, change: { add?: string[]; remove?: string[] }): Promise<void> {
    const hash = fileHashes[file.path];
    if (!hash) return;

    const before = savedTags[file.path] || [];
    const removed = new Set(change.remove || []);
    savedTags[file.path] = [
      ...before.filter((tag) => !removed.has(tag)),
      ...(change.add || []).filter((tag) => !before.includes(tag))
    ];
    rememberTags(change.add || []);

    try {
      savedTags[file.path] = await updateItemTags(hash, change);
    } catch (error) {
      savedTags[file.path] = before;
      errorMessage = `Could not save tags for ${file.name}: ${getErrorDetail(error)}`;
    }
  }

  // ==========================================================================================
  // 4. Folder: choosing, listing and watching
  // ==========================================================================================

  async function selectFolder(): Promise<void> {
    try {
      errorMessage = "";
      isLoading = true;
      stopWatching();

      const selected = await open({ directory: true, multiple: false, title: "Select a folder" });
      if (selected) {
        selectedPath = selected;
        await loadFiles(selected);
        await startWatching(selected);
      }
    } catch (error) {
      console.error("Error selecting folder:", error);
      errorMessage = `Error selecting folder: ${getErrorDetail(error)}`;
    } finally {
      isLoading = false;
    }
  }

  /**
   * Watches the folder. A changed file forgets its status at once; the list refreshes in
   * place once the changes settle, re-checking only the files that changed.
   */
  async function startWatching(path: string): Promise<void> {
    try {
      stopWatchingFolder = await watchFolder(path, {
        onPathsChanged: forgetFileStatus,
        onSettled: () => loadFiles(path, { quiet: true })
      });
      isWatching = true;
    } catch (error) {
      console.error("Error setting up file watcher:", error);
      errorMessage = `Error setting up file watcher: ${getErrorDetail(error)}`;
      isWatching = false;
    }
  }

  function stopWatching(): void {
    stopWatchingFolder?.();
    stopWatchingFolder = null;
    isWatching = false;
  }

  /**
   * Lists the folder's media files and starts checking the ones not checked yet.
   * `quiet` keeps the current list on screen (used for watcher refreshes).
   */
  async function loadFiles(path: string, { quiet = false }: { quiet?: boolean } = {}): Promise<void> {
    try {
      if (!quiet) {
        errorMessage = "";
        isLoading = true;
      }
      scanGeneration += 1;
      const generation = scanGeneration;
      isScanningMetadata = false;
      scannedMetadataCount = 0;
      totalMetadataCount = 0;

      files = await listMediaFiles(path, fileDetailsCache);

      // Files checked before keep their answer; the rest are checked now.
      const nextStatus: PathMap<FileCheckStatus> = {};
      const toCheck: FileEntry[] = [];
      for (const file of files) {
        const known = typeof fileHashes[file.path] === 'string' && typeof fileExists[file.path] === 'boolean';
        nextStatus[file.path] = known ? 'done' : 'pending';
        if (!known) toCheck.push(file);
      }
      fileCheckStatus = nextStatus;

      void checkFilesAgainstVault(toCheck, generation);
    } catch (error) {
      console.error("Error loading files:", error);
      errorMessage = `Error loading files: ${getErrorDetail(error)}`;
      if (!quiet) files = [];
    } finally {
      if (!quiet) isLoading = false;
    }
  }

  /** Forgets what is known about files that changed or left, so they are checked again. */
  function forgetFileStatus(paths: string[]): void {
    if (paths.length === 0) return;

    const maps = { fileHashes: { ...fileHashes }, fileExists: { ...fileExists }, fileCheckStatus: { ...fileCheckStatus },
      fileRepairNeeded: { ...fileRepairNeeded }, fileMissingParts: { ...fileMissingParts }, fileProblem: { ...fileProblem } };
    for (const path of paths.map(toWindowsPath)) {
      fileDetailsCache.delete(path);
      for (const map of Object.values(maps)) delete map[path];
    }

    fileHashes = maps.fileHashes;
    fileExists = maps.fileExists;
    fileCheckStatus = maps.fileCheckStatus;
    fileRepairNeeded = maps.fileRepairNeeded;
    fileMissingParts = maps.fileMissingParts;
    fileProblem = maps.fileProblem;
  }

  // ==========================================================================================
  // 5. Vault check: hash each file and ask the vault what it holds
  // ==========================================================================================

  /**
   * Checks files a few at a time (see workerPool.js): hash, look at the first bytes to
   * catch fake media, then ask the vault. When done, files already in the vault may leave
   * the PC (see section 8).
   */
  async function checkFilesAgainstVault(filesToCheck: FileEntry[], generation: number): Promise<void> {
    if (filesToCheck.length === 0) {
      if (generation === scanGeneration) {
        isScanningMetadata = false;
        scannedMetadataCount = 0;
        totalMetadataCount = 0;
      }
      return;
    }

    isScanningMetadata = true;
    scannedMetadataCount = 0;
    totalMetadataCount = filesToCheck.length;

    const isStale = () => generation !== scanGeneration;
    const checkAndCount = async (file: FileEntry) => {
      await checkOneFile(file, isStale);
      if (!isStale()) scannedMetadataCount += 1;
    };

    try {
      await runInPool(filesToCheck, poolSizeFor(navigator.hardwareConcurrency), checkAndCount, isStale);
    } finally {
      if (!isStale()) {
        isScanningMetadata = false;
        void recycleFilesAlreadyInVault();
      }
    }
  }

  /** Checks one file and stores the answer, unless the check became stale meanwhile. */
  async function checkOneFile(file: FileEntry, isStale: () => boolean): Promise<void> {
    try {
      const hash = await computeFileHash(file.path);
      const problem = describeMediaProblem(file.name, await inspectMediaHeader(file.path));
      if (isStale()) return;
      if (problem) fileProblem[file.path] = problem;
      else delete fileProblem[file.path];

      const integrity = await checkAssetIntegrityByHex(hash);
      if (!integrity) throw new Error("Integrity check failed");
      const state = classifyIntegrity(integrity);
      if (isStale()) return;

      fileHashes[file.path] = hash;
      fileExists[file.path] = state.exists;
      fileCheckStatus[file.path] = 'done';
      fileRepairNeeded[file.path] = state.repairNeeded;
      fileMissingParts[file.path] = state.missing;
      savedTags[file.path] = state.tags;
    } catch (error) {
      console.error('Existence check failed for', file.path, error);
      if (isStale()) return;
      fileExists[file.path] = false;
      fileCheckStatus[file.path] = 'failed';
      fileRepairNeeded[file.path] = false;
      fileMissingParts[file.path] = [];
      errorMessage ||= "Some files could not be checked. Recheck before uploading them.";
    }
  }

  /** The ↻ button: forget every answer and check the whole folder again. */
  async function recheckExistingFiles(): Promise<void> {
    if (!selectedPath || files.length === 0) return;

    errorMessage = "";
    scanGeneration += 1;
    const generation = scanGeneration;
    const nextStatus = { ...fileCheckStatus };
    for (const file of files) {
      delete fileHashes[file.path];
      delete fileExists[file.path];
      delete fileRepairNeeded[file.path];
      delete fileMissingParts[file.path];
      nextStatus[file.path] = 'pending';
    }
    fileCheckStatus = nextStatus;
    await checkFilesAgainstVault(files, generation);
  }

  /** Records that a file is now complete in the vault. */
  function markStoredInVault(file: FileEntry, hash: string): void {
    fileHashes[file.path] = hash;
    fileExists[file.path] = true;
    fileCheckStatus[file.path] = 'done';
    fileRepairNeeded[file.path] = false;
    fileMissingParts[file.path] = [];
  }

  /** Asks the vault again after a change, to show exactly what it holds. */
  async function refreshFileIntegrity(file: FileEntry, hash: string): Promise<void> {
    try {
      const integrity = await checkAssetIntegrityByHex(hash);
      fileRepairNeeded[file.path] = Boolean(integrity?.repairRequired);
      fileMissingParts[file.path] = Array.isArray(integrity?.missing) ? integrity.missing : [];
    } catch (error) {
      console.error("Error refreshing file integrity:", error);
    }
  }

  // ==========================================================================================
  // 6. Upload, repair, new cover, delete from vault
  // ==========================================================================================

  /** Marks a file busy with a vault action. Pair with endVaultAction() in a finally block. */
  function beginVaultAction(file: FileEntry, status: string): void {
    uploadStatus[file.path] = status;
    isUploading = true;
  }

  /** Clears the busy flag once no file is busy with a vault action any more. */
  function endVaultAction(): void {
    isUploading = Object.values(uploadStatus).some((status) => VAULT_ACTION_STATUSES.includes(status));
  }

  /**
   * Uploads one new file: the original, then its thumbnail, then registers it with its tags.
   * The vault only lists the item once both files are there.
   */
  async function handleFileUpload(file: FileEntry): Promise<void> {
    if (fileProblem[file.path]) {
      uploadStatus[file.path] = "failed";
      errorMessage = `${file.name}: ${fileProblem[file.path]}`;
      return;
    }

    try {
      beginVaultAction(file, "uploading");
      const hash = fileHashes[file.path] || await computeFileHash(file.path);

      await uploadFile(file.path, hash, { registerMetadata: false });
      fileHashes[file.path] = hash;
      fileCheckStatus[file.path] = "done";

      try {
        await uploadThumbnail(file.path, hash);
      } catch (thumbnailError) {
        console.error("Error uploading thumbnail:", thumbnailError);
        fileRepairNeeded[file.path] = true;
        fileMissingParts[file.path] = ["thumbnail"];
        throw new Error(`the thumbnail could not be made or uploaded: ${getErrorDetail(thumbnailError)}`);
      }

      const tags = tagsForUpload(file);
      await registerUploadedFile(hash, getFileExt(file.name), tags);
      savedTags[file.path] = tags;
      delete pendingTags[file.path];
      rememberTags(tags);

      markStoredInVault(file, hash);
      uploadStatus[file.path] = "completed";
    } catch (error) {
      console.error("Error uploading file:", error);
      uploadStatus[file.path] = "failed";
      errorMessage = `Failed to upload ${file.name}: ${getErrorDetail(error)}`;
    } finally {
      endVaultAction();
    }
  }

  /** Uploads only the parts the vault is missing. A file with no vault entry is uploaded fully. */
  async function handleFileRepair(file: FileEntry): Promise<void> {
    try {
      beginVaultAction(file, "repairing");
      const hash = fileHashes[file.path] || await computeFileHash(file.path);
      const integrity = await checkAssetIntegrityByHex(hash);

      if (!integrity?.metadataExists) {
        await handleFileUpload(file);
        return;
      }
      if (!integrity.originalExists) {
        await uploadFile(file.path, hash);
      }
      if (!integrity.thumbnailExists) {
        await uploadThumbnail(file.path, hash);
      }

      markStoredInVault(file, hash);
      uploadStatus[file.path] = "completed";
    } catch (error) {
      console.error("Error repairing file:", error);
      uploadStatus[file.path] = "failed";
      errorMessage = formatUploadFailureMessage(file, "Failed to repair", error);
    } finally {
      endVaultAction();
    }
  }

  /** "New cover": makes and uploads a fresh thumbnail. */
  async function handleThumbnailRegeneration(file: FileEntry): Promise<void> {
    try {
      beginVaultAction(file, "thumbnailing");
      const hash = fileHashes[file.path] || await computeFileHash(file.path);
      await uploadThumbnail(file.path, hash);

      markStoredInVault(file, hash);
      uploadStatus[file.path] = "completed";
      noticeMessage = `New cover uploaded for ${file.name}.`;
      // Try the local preview again too, in case it failed earlier.
      if (isVideoFile(file.name)) retryVideoFrame(file.path);
      void refreshFileIntegrity(file, hash);
    } catch (error) {
      console.error("Error regenerating thumbnail:", error);
      uploadStatus[file.path] = "failed";
      errorMessage = formatUploadFailureMessage(file, "Failed to regenerate thumbnail for", error);
    } finally {
      endVaultAction();
    }
  }

  /** Deletes the item from the vault (restorable for 30 days). The local file is not touched. */
  async function handleDeleteFromVault(file: FileEntry): Promise<void> {
    const confirmed = window.confirm(
      `Delete ${file.name} from the vault?\n\nIt disappears from every app now. You can restore it for 30 days from Watch → Deleted, or by uploading this file again. The file on this PC is not touched.`
    );
    if (!confirmed) return;

    try {
      beginVaultAction(file, "purging");
      const hash = fileHashes[file.path] || await computeFileHash(file.path);
      await deleteFromVault(hash);

      fileHashes[file.path] = hash;
      fileExists[file.path] = false;
      fileCheckStatus[file.path] = "done";
      fileRepairNeeded[file.path] = false;
      fileMissingParts[file.path] = [];
      savedTags[file.path] = [];
      // Back to "New": uploading it again restores it in the vault.
      delete uploadStatus[file.path];
      errorMessage = "";
      noticeMessage = `Deleted ${file.name} from the vault. Restore it from Watch → Deleted within 30 days.`;
    } catch (error) {
      console.error("Error deleting from the vault:", error);
      uploadStatus[file.path] = "failed";
      errorMessage = `Failed to delete ${file.name} from the vault: ${getErrorDetail(error)}`;
    } finally {
      endVaultAction();
    }
  }

  // ==========================================================================================
  // 7. Batches
  // ==========================================================================================

  async function handleSingleUpload(file: FileEntry): Promise<void> {
    currentUpload = { path: file.path, name: file.name, index: 1, total: 1 };
    try {
      await handleFileUpload(file);
      await recycleAfterUpload(file);
    } finally {
      if (currentUpload?.path === file.path) currentUpload = null;
    }
  }

  /** Uploads every new file, newest first, one at a time. */
  async function handleUploadAll(): Promise<void> {
    errorMessage = "";
    noticeMessage = "";
    if (activeTab !== 'all') activeTab = 'new';

    const queue = [...uploadableFiles].sort(newestFirst);
    let uploaded = 0;
    let recycled = 0;
    try {
      for (const [index, file] of queue.entries()) {
        currentUpload = { path: file.path, name: file.name, index: index + 1, total: queue.length };
        await handleFileUpload(file);
        if (uploadStatus[file.path] === 'completed') uploaded += 1;
        recycled += await recycleAfterUpload(file);
      }
      if (uploaded > 0) {
        noticeMessage = `Uploaded ${plural(uploaded)}` + (recycled > 0 ? `, moved ${recycled} to the Recycle Bin.` : '.');
      }
    } catch (error) {
      console.error("Error in Upload All:", error);
      errorMessage = `Upload All failed: ${getErrorDetail(error)}`;
    } finally {
      currentUpload = null;
    }
  }

  async function handleSingleRepair(file: FileEntry): Promise<void> {
    await handleFileRepair(file);
    await recycleAfterUpload(file);
  }

  async function handleRepairAll(): Promise<void> {
    const queue = files.filter((file) => getFileCategory(file) === 'repair');
    for (const [index, file] of queue.entries()) {
      currentUpload = { path: file.path, name: file.name, index: index + 1, total: queue.length };
      await handleFileRepair(file);
    }
    currentUpload = null;
    // Repaired items are complete in the vault, so they leave the PC like uploads do.
    await recycleFilesAlreadyInVault();
  }

  // ==========================================================================================
  // 8. Leaving the PC
  // ==========================================================================================

  function setAfterUpload(value: AfterUpload): void {
    afterUpload = value;
    if (value === 'recycle') void recycleFilesAlreadyInVault();
  }

  /** With "Move to Recycle Bin" on, a file leaves the PC as soon as its upload completes. */
  async function recycleAfterUpload(file: FileEntry): Promise<number> {
    if (afterUpload === 'recycle' && uploadStatus[file.path] === 'completed') {
      return removeFromPc([file], { quiet: true });
    }
    return 0;
  }

  /**
   * With "Move to Recycle Bin" on, files the check found already in the vault leave the PC
   * too, not only the ones uploaded now.
   */
  async function recycleFilesAlreadyInVault(): Promise<void> {
    if (afterUpload !== 'recycle' || isUploading || isRemoving || currentUpload) return;
    const targets = [...removableFiles];
    if (targets.length === 0) return;

    const moved = await removeFromPc(targets, { quiet: true });
    if (moved > 0) {
      noticeMessage = `Moved ${plural(moved)} already in the vault to the Recycle Bin.`;
    }
  }

  /** "Remove N from PC" under the list, after asking. */
  async function handleRemoveAllUploaded(): Promise<void> {
    const targets = [...removableFiles];
    const confirmed = window.confirm(
      `Move ${plural(targets.length, 'uploaded file')} to the Recycle Bin?\n\n` +
      `They are saved in the vault. Each file is checked with the vault again before it is moved, ` +
      `and you can restore them from the Recycle Bin.`
    );
    if (confirmed) {
      noticeMessage = "";
      await removeFromPc(targets);
    }
  }

  /**
   * Moves files to the Recycle Bin once the vault confirms it holds them. The Rust side
   * checks each file with the vault and hashes it again first; anything not confirmed stays.
   * Returns how many files were moved.
   */
  async function removeFromPc(targets: FileEntry[], { quiet = false } = {}): Promise<number> {
    const removable = targets.filter((file) => fileHashes[file.path]);
    if (!selectedPath || removable.length === 0) return 0;

    for (const file of removable) uploadStatus[file.path] = 'removing';
    isRemoving = true;
    try {
      const { moved, errors } = await moveUploadedToRecycleBin(
        selectedPath,
        removable.map((file) => ({ path: file.path, name: file.name, hash: fileHashes[file.path] }))
      );

      const movedPaths = dropMovedFiles(moved);
      for (const file of removable) {
        if (movedPaths.has(file.path)) delete uploadStatus[file.path];
        else uploadStatus[file.path] = 'completed';
      }

      if (errors.length > 0) {
        errorMessage = `Kept ${plural(errors.length)} on this PC: ${errors.join('; ')}`;
      }
      if (moved.length > 0 && !quiet) {
        noticeMessage = `Moved ${plural(moved.length)} to the Recycle Bin.`;
      }
      return moved.length;
    } catch (error) {
      console.error("Error removing files from PC:", error);
      for (const file of removable) uploadStatus[file.path] = 'completed';
      errorMessage = `Could not remove files from this PC: ${getErrorDetail(error)}`;
      return 0;
    } finally {
      isRemoving = false;
    }
  }

  /** Moves files that are not real media to the Recycle Bin, after asking. */
  async function recycleNotMedia(targets: FileEntry[]): Promise<void> {
    if (!selectedPath || targets.length === 0) return;

    const one = targets.length === 1;
    const confirmed = window.confirm(
      `Move ${one ? targets[0].name : `${targets.length} files`} to the Recycle Bin?\n\n` +
      `${one ? 'It is' : 'They are'} not real media and ${one ? 'was' : 'were'} never uploaded. ` +
      `You can restore ${one ? 'it' : 'them'} from the Recycle Bin.`
    );
    if (!confirmed) return;

    isRemoving = true;
    try {
      const { moved, errors } = await moveNotMediaToRecycleBin(
        selectedPath,
        targets.map((file) => ({ path: file.path, hash: fileHashes[file.path] }))
      );
      for (const path of dropMovedFiles(moved)) delete uploadStatus[path];

      errorMessage = errors.length > 0 ? `Kept ${plural(errors.length)}: ${errors.join('; ')}` : "";
      if (moved.length > 0) noticeMessage = `Moved ${plural(moved.length)} to the Recycle Bin.`;
    } catch (error) {
      errorMessage = `Could not move the files: ${getErrorDetail(error)}`;
    } finally {
      isRemoving = false;
    }
  }

  /** Takes moved files out of the list and forgets their status. Returns their paths. */
  function dropMovedFiles(movedPaths: string[]): Set<string> {
    const moved = new Set(movedPaths.map(toWindowsPath));
    files = files.filter((file) => !moved.has(file.path));
    forgetFileStatus([...moved]);
    return moved;
  }

  // ==========================================================================================
  // 9. Small helpers
  // ==========================================================================================

  async function openLocalFile(file: FileEntry): Promise<void> {
    try {
      await openPath(file.path);
    } catch (error) {
      errorMessage = `Could not open ${file.name}: ${getErrorDetail(error)}`;
    }
  }

  /** Copies a file name and shows "Copied" on its row for a moment. */
  async function copyFileName(file: FileEntry): Promise<void> {
    try {
      await navigator.clipboard.writeText(file.name);
      copiedFilePath = file.path;
      if (copiedTimer) clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => {
        copiedFilePath = "";
        copiedTimer = null;
      }, 1400);
    } catch (error) {
      console.error("Failed to copy filename:", error);
      errorMessage = `Failed to copy ${file.name}: ${error instanceof Error ? error.message : "Clipboard unavailable"}`;
    }
  }

  onDestroy(() => {
    stopWatching();
    if (copiedTimer) clearTimeout(copiedTimer);
  });
</script>

<main class="container">
  <AppHeader bind:view={appView} onOpenDevices={() => showDevices = true} />

  {#if showDevices}
    <DevicesPanel onClose={() => showDevices = false} />
  {/if}

  {#if appView === 'watch'}
    <WatchView {tagSuggestions} onTagsSaved={rememberTags} />
  {/if}

  <!-- Hidden rather than removed while on Watch, so the list and its checks keep running. -->
  <div class="file-explorer" class:hidden-view={appView !== 'upload'}>
    <FolderBar
      folderPath={selectedPath}
      {isWatching}
      canRecheck={!isScanningMetadata && !isLoading}
      {afterUpload}
      onChooseFolder={selectFolder}
      onRecheck={recheckExistingFiles}
      onAfterUploadChange={setAfterUpload}
    />

    <MessageBanner kind="error" message={errorMessage} onDismiss={() => errorMessage = ""} />
    <MessageBanner kind="notice" message={noticeMessage} onDismiss={() => noticeMessage = ""} />

    {#if isScanningMetadata}
      <p class="scan-status">Checking files against the vault… {scannedMetadataCount}/{totalMetadataCount}</p>
    {/if}

    {#if files.length > 0}
      <ListTabs bind:active={activeTab} counts={tabCounts} />
    {/if}

    {#if selectedPath && (activeTab === 'new' || activeTab === 'all') && tabCounts.new > 0}
      <div class="batch-tags">
        <span class="batch-tags-label" title="Every file you upload from this folder gets these tags, plus the tags on its own row">Tags for all new files</span>
        <TagEditor
          tags={batchTags}
          suggestions={tagSuggestions}
          placeholder="Tags for every file in this upload…"
          onAdd={(tags) => batchTags = [...new Set([...batchTags, ...tags])]}
          onRemove={(tag) => batchTags = batchTags.filter((value) => value !== tag)}
          quickCount={10}
          disabled={isUploading}
        />
      </div>
    {/if}

    {#if currentUpload}
      <NowUploading upload={currentUpload} isRepair={uploadStatus[currentUpload.path] === 'repairing'} />
    {/if}

    <div class="file-list">
      {#if isLoading}
        <p class="empty-tab">Loading files…</p>
      {:else if files.length === 0}
        <p class="empty-tab">{selectedPath ? 'No media files in this folder.' : 'Choose a folder to see its files.'}</p>
      {:else if visibleFiles.length === 0}
        <p class="empty-tab">
          {emptyTabText}
          {#if activeTab === 'new' && isScanningMetadata}Still checking the rest of the folder…{/if}
        </p>
      {:else}
        <ul>
          {#each visibleFiles as file (file.path)}
            <FileRow
              {file}
              row={rowStateFor(file)}
              actions={rowActions}
              {batchTags}
              {tagSuggestions}
              {isUploading}
              {isRemoving}
            />
          {/each}
        </ul>
      {/if}
    </div>

    {#if selectedPath}
      <BulkActions
        notMediaCount={notMediaFiles.length}
        removableCount={removableFiles.length}
        repairCount={tabCounts.repair}
        uploadableCount={uploadableFiles.length}
        isBusy={isUploading || isRemoving}
        {isRemoving}
        onRecycleNotMedia={() => recycleNotMedia(notMediaFiles)}
        onRemoveUploaded={handleRemoveAllUploaded}
        onRepairAll={handleRepairAll}
        onUploadAll={handleUploadAll}
      />
    {/if}
  </div>
</main>

<style>
  .container {
    margin: 0 auto;
    padding: 0.75rem 1.25rem 1rem;
    max-width: 1280px;
    height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
  }

  .file-explorer {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    flex: 1 1 auto;
    min-height: 0;
    padding: 0.9rem;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
  }

  .hidden-view {
    display: none !important;
  }

  .scan-status {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.85rem;
  }

  .batch-tags {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border-radius: 8px;
    background: var(--surface-muted);
    border: 1px solid var(--border);
  }

  .batch-tags :global(.tag-editor) {
    flex: 1;
  }

  .batch-tags-label {
    flex: 0 0 auto;
    padding-top: 0.3rem;
    font-size: 0.85rem;
    font-weight: 600;
  }

  .file-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  .file-list ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .empty-tab {
    margin: 1rem;
    color: var(--text-muted);
  }
</style>
