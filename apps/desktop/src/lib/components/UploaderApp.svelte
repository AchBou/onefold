<script lang="ts">
  // The uploader: watch a folder, check every photo and video against the vault, upload the
  // new ones, repair incomplete ones, and move files off this PC once the vault has them.
  //
  // The state and the work live in small store classes in $lib/uploader/:
  //   FileStatusBook  what is known about each file, by path (which tab it is in)
  //   WatchedFolder   choosing, listing and watching the folder, checking files with the vault
  //   UploadTags      batch tags, a new file's own tags, saved tags, suggestions
  //   UploadActions   upload, repair, new cover, delete, the batches, leaving the PC
  // This component creates them, asks the person before anything that deletes or moves
  // files, and hands each screen piece (./uploader/) the props it shows.
  //
  // Sections below: 1. Stores  2. The screen  3. File rows  4. Questions before acting

  import { openPath } from "@tauri-apps/plugin-opener";
  import { onDestroy, tick } from "svelte";

  import { Messages } from "$lib/messages.svelte.js";
  import { FileStatusBook } from "$lib/uploader/fileStatus.svelte.js";
  import { getErrorDetail, LIST_TABS, plural } from "$lib/uploader/fileInfo.js";
  import type { FileEntry, FileRowActions, FileRowState, ListTab } from "$lib/uploader/fileInfo.js";
  import { UploadActions } from "$lib/uploader/uploadActions.svelte.js";
  import { UploadTags } from "$lib/uploader/uploadTags.svelte.js";
  import { WatchedFolder } from "$lib/uploader/watchedFolder.svelte.js";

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

  // ==========================================================================================
  // 1. Stores
  // ==========================================================================================

  const messages = new Messages();
  const status = new FileStatusBook();
  const tags = new UploadTags({ status, messages });
  // After each folder check, files already in the vault may leave the PC (if that is on).
  const folder = new WatchedFolder({ status, messages, onChecked: () => actions.recycleAlreadyInVault() });
  const actions = new UploadActions({ status, folder, tags, messages });

  void tags.loadSuggestions();

  // ==========================================================================================
  // 2. The screen
  // ==========================================================================================

  let appView = $state<'upload' | 'watch'>('upload');
  let showDevices = $state(false);
  let activeTab = $state<ListTab>('new');

  const visibleFiles = $derived(folder.filesIn(activeTab));
  const emptyTabText = $derived(LIST_TABS.find((tab) => tab.id === activeTab)?.empty ?? '');
  const showBatchTags = $derived(Boolean(folder.path) && (activeTab === 'new' || activeTab === 'all') && folder.tabCounts.new > 0);

  // Keep the file being uploaded in view.
  $effect(() => {
    const path = actions.current?.path;
    if (!path) return;
    tick().then(() => {
      document.querySelector(`[data-path="${CSS.escape(path)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });

  function uploadAll(): void {
    // Show the files as they upload: they stay under "New" until done.
    if (activeTab !== 'all') activeTab = 'new';
    void actions.uploadAll();
  }

  // ==========================================================================================
  // 3. File rows
  // ==========================================================================================

  // The row whose tag box has focus shows the quick tag bubbles; other rows stay compact.
  let focusedRow = $state<string | null>(null);
  // A copied name shows "Copied" on its row for a moment.
  let copiedPath = $state('');
  let copiedTimer: number | null = null;

  /** Everything one FileRow needs to show a file. */
  function rowStateFor(file: FileEntry): FileRowState {
    const path = file.path;
    return {
      category: status.categoryOf(path),
      uploadStatus: status.work[path],
      isChecked: status.checks[path] === 'done',
      checkFailed: status.checks[path] === 'failed',
      inVault: Boolean(status.inVault[path]),
      needsRepair: Boolean(status.repairNeeded[path]),
      missingParts: status.missingParts[path] || [],
      problem: status.problems[path],
      savedTags: status.savedTags[path] || [],
      pendingTags: tags.pending[path] || [],
      isCurrent: actions.current?.path === path,
      isFocused: focusedRow === path,
      isCopied: copiedPath === path
    };
  }

  /** What a FileRow may ask for. */
  const rowActions: FileRowActions = {
    open: openLocalFile,
    copyName: copyFileName,
    upload: (file) => actions.uploadOne(file),
    repair: (file) => actions.repairOne(file),
    newCover: (file) => actions.newCover(file),
    deleteFromVault: askDeleteFromVault,
    removeFromPc: (file) => actions.removeFromPc([file]),
    recycleNotMedia: (file) => askRecycleNotMedia([file]),
    addPendingTags: (file, added) => tags.addPending(file.path, added),
    removePendingTag: (file, tag) => tags.removePending(file.path, tag),
    changeSavedTags: (file, change) => tags.changeSaved(file, change),
    setFocused: (path) => focusedRow = path
  };

  async function openLocalFile(file: FileEntry): Promise<void> {
    try {
      await openPath(file.path);
    } catch (error) {
      messages.error = `Could not open ${file.name}: ${getErrorDetail(error)}`;
    }
  }

  async function copyFileName(file: FileEntry): Promise<void> {
    try {
      await navigator.clipboard.writeText(file.name);
      copiedPath = file.path;
      if (copiedTimer) clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => {
        copiedPath = '';
        copiedTimer = null;
      }, 1400);
    } catch (error) {
      console.error("Failed to copy filename:", error);
      messages.error = `Failed to copy ${file.name}: ${error instanceof Error ? error.message : "Clipboard unavailable"}`;
    }
  }

  // ==========================================================================================
  // 4. Questions before acting
  // ==========================================================================================

  function askDeleteFromVault(file: FileEntry): void {
    const confirmed = window.confirm(
      `Delete ${file.name} from the vault?\n\nIt disappears from every app now. You can restore it for 30 days from Watch → Deleted, or by uploading this file again. The file on this PC is not touched.`
    );
    if (confirmed) void actions.deleteFromVault(file);
  }

  /** "Remove N from PC" under the list. */
  function askRemoveAllUploaded(): void {
    const targets = [...folder.removable];
    const confirmed = window.confirm(
      `Move ${plural(targets.length, 'uploaded file')} to the Recycle Bin?\n\n` +
      `They are saved in the vault. Each file is checked with the vault again before it is moved, ` +
      `and you can restore them from the Recycle Bin.`
    );
    if (confirmed) {
      messages.notice = '';
      void actions.removeFromPc(targets);
    }
  }

  function askRecycleNotMedia(targets: FileEntry[]): void {
    if (targets.length === 0) return;
    const one = targets.length === 1;
    const confirmed = window.confirm(
      `Move ${one ? targets[0].name : `${targets.length} files`} to the Recycle Bin?\n\n` +
      `${one ? 'It is' : 'They are'} not real media and ${one ? 'was' : 'were'} never uploaded. ` +
      `You can restore ${one ? 'it' : 'them'} from the Recycle Bin.`
    );
    if (confirmed) void actions.recycleNotMedia(targets);
  }

  onDestroy(() => {
    folder.stopWatching();
    if (copiedTimer) clearTimeout(copiedTimer);
  });
</script>

<main class="container">
  <AppHeader bind:view={appView} onOpenDevices={() => showDevices = true} />

  {#if showDevices}
    <DevicesPanel onClose={() => showDevices = false} />
  {/if}

  {#if appView === 'watch'}
    <WatchView tagSuggestions={tags.suggestions} onTagsSaved={(added) => tags.remember(added)} />
  {/if}

  <!-- Hidden rather than removed while on Watch, so the list and its checks keep running. -->
  <div class="file-explorer" class:hidden-view={appView !== 'upload'}>
    <FolderBar
      folderPath={folder.path}
      isWatching={folder.isWatching}
      canRecheck={!folder.isChecking && !folder.isLoading}
      afterUpload={actions.afterUpload}
      onChooseFolder={() => folder.choose()}
      onRecheck={() => folder.recheckAll()}
      onAfterUploadChange={(value) => actions.setAfterUpload(value)}
    />

    <MessageBanner kind="error" message={messages.error} onDismiss={() => messages.error = ''} />
    <MessageBanner kind="notice" message={messages.notice} onDismiss={() => messages.notice = ''} />

    {#if folder.isChecking}
      <p class="scan-status">Checking files against the vault… {folder.checkedCount}/{folder.checkTotal}</p>
    {/if}

    {#if folder.files.length > 0}
      <ListTabs bind:active={activeTab} counts={folder.tabCounts} />
    {/if}

    {#if showBatchTags}
      <div class="batch-tags">
        <span class="batch-tags-label" title="Every file you upload from this folder gets these tags, plus the tags on its own row">Tags for all new files</span>
        <TagEditor
          tags={tags.batch}
          suggestions={tags.suggestions}
          placeholder="Tags for every file in this upload…"
          onAdd={(added) => tags.addToBatch(added)}
          onRemove={(tag) => tags.removeFromBatch(tag)}
          quickCount={10}
          disabled={actions.isUploading}
        />
      </div>
    {/if}

    {#if actions.current}
      <NowUploading upload={actions.current} isRepair={status.work[actions.current.path] === 'repairing'} />
    {/if}

    <div class="file-list">
      {#if folder.isLoading}
        <p class="empty-tab">Loading files…</p>
      {:else if folder.files.length === 0}
        <p class="empty-tab">{folder.path ? 'No media files in this folder.' : 'Choose a folder to see its files.'}</p>
      {:else if visibleFiles.length === 0}
        <p class="empty-tab">
          {emptyTabText}
          {#if activeTab === 'new' && folder.isChecking}Still checking the rest of the folder…{/if}
        </p>
      {:else}
        <ul>
          {#each visibleFiles as file (file.path)}
            <FileRow
              {file}
              row={rowStateFor(file)}
              actions={rowActions}
              batchTags={tags.batch}
              tagSuggestions={tags.suggestions}
              isUploading={actions.isUploading}
              isRemoving={actions.isRemoving}
            />
          {/each}
        </ul>
      {/if}
    </div>

    {#if folder.path}
      <BulkActions
        notMediaCount={folder.notMedia.length}
        removableCount={folder.removable.length}
        repairCount={folder.tabCounts.repair}
        uploadableCount={folder.uploadable.length}
        isBusy={actions.isUploading || actions.isRemoving}
        isRemoving={actions.isRemoving}
        onRecycleNotMedia={() => askRecycleNotMedia(folder.notMedia)}
        onRemoveUploaded={askRemoveAllUploaded}
        onRepairAll={() => actions.repairAll()}
        onUploadAll={uploadAll}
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
