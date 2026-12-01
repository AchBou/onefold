<script lang="ts">
  import TagEditor from "$lib/components/TagEditor.svelte";
  import { formatFileDetails, isVideoFile } from "$lib/uploader/fileInfo.js";
  import type { FileEntry, FileRowActions, FileRowState } from "$lib/uploader/fileInfo.js";
  import FilePreview from "./FilePreview.svelte";

  // One file in the list. Three columns:
  //
  //   [preview]  name, date and size     [status and buttons]
  //              tags (or the problem)
  //
  // The row only shows things and reports clicks: all the work happens in UploaderApp,
  // through `actions`.

  let {
    file,
    row,
    actions,
    batchTags,
    tagSuggestions,
    isUploading,
    isRemoving
  }: {
    file: FileEntry;
    row: FileRowState;
    actions: FileRowActions;
    batchTags: string[];
    tagSuggestions: string[];
    isUploading: boolean;
    isRemoving: boolean;
  } = $props();

  // Busy with a vault action of its own (removing from the PC is handled separately).
  const BUSY_STATUSES = ['uploading', 'repairing', 'thumbnailing', 'purging'];
  const isBusy = $derived(BUSY_STATUSES.includes(row.uploadStatus ?? ''));
  const actionLocked = $derived(isUploading && isBusy);
  const quickTagCount = $derived(row.isFocused ? 8 : 0);
  const missingList = $derived(row.missingParts.join(', '));

  function uploadLabel(status: string | undefined): string {
    if (status === 'uploading') return 'Uploading…';
    if (status === 'completed') return 'Uploaded';
    if (status === 'failed') return 'Retry';
    return 'Upload';
  }

  /** Clears the focused row only when focus leaves the row entirely, not moves inside it. */
  function handleFocusOut(event: FocusEvent & { currentTarget: HTMLElement }): void {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      actions.setFocused(null);
    }
  }
</script>

{#snippet vaultButtons()}
  <button onclick={() => actions.newCover(file)} class="secondary-button small" title="Make and upload a new cover image" disabled={actionLocked}>
    {row.uploadStatus === 'thumbnailing' ? 'Working…' : 'New cover'}
  </button>
  <button onclick={() => actions.deleteFromVault(file)} class="danger-link" title="Delete from the vault (restorable for 30 days)" disabled={actionLocked}>
    {row.uploadStatus === 'purging' ? 'Deleting…' : 'Delete from vault'}
  </button>
{/snippet}

<li
  class="file-item"
  class:active={row.isCurrent}
  class:failed={row.category === 'failed'}
  data-path={file.path}
  onfocusin={() => actions.setFocused(file.path)}
  onfocusout={handleFocusOut}
>
  <!-- Preview: opens the file in the usual viewer -->
  <button class="preview-button" type="button" onclick={() => actions.open(file)} title="Open in your usual viewer or player" aria-label={`Open ${file.name}`}>
    <FilePreview {file} />
    {#if isVideoFile(file.name)}<span class="video-badge">▶</span>{/if}
  </button>

  <!-- Name, details and tags -->
  <div class="file-main">
    <div class="file-head">
      <button class="file-name" type="button" onclick={() => actions.copyName(file)} title={`Copy ${file.name}`}>{file.name}</button>
      <span class="file-details">{formatFileDetails(file)}</span>
      {#if row.isCopied}
        <span class="copied-badge">Copied</span>
      {/if}
    </div>

    {#if row.problem}
      <span class="problem-text">{row.problem}</span>
    {:else if row.isChecked && row.category !== 'repair'}
      {#if row.inVault}
        <TagEditor
          compact
          tags={row.savedTags}
          suggestions={tagSuggestions}
          placeholder="Add tags (saved right away)…"
          onAdd={(tags) => actions.changeSavedTags(file, { add: tags })}
          onRemove={(tag) => actions.changeSavedTags(file, { remove: [tag] })}
          quickCount={quickTagCount}
          disabled={row.uploadStatus === 'removing'}
        />
      {:else}
        <TagEditor
          compact
          tags={row.pendingTags}
          suggestions={tagSuggestions}
          placeholder={batchTags.length ? `More tags (plus: ${batchTags.join(', ')})…` : "Tags for this file…"}
          onAdd={(tags) => actions.addPendingTags(file, tags)}
          onRemove={(tag) => actions.removePendingTag(file, tag)}
          quickCount={quickTagCount}
          disabled={row.uploadStatus === 'uploading'}
        />
      {/if}
    {/if}
  </div>

  <!-- Status and actions, depending on where the file stands -->
  <div class="file-actions">
    {#if row.problem}
      <span class="badge danger">Not media</span>
      <button onclick={() => actions.recycleNotMedia(file)} class="secondary-button small" disabled={isRemoving || isUploading}>Move to Recycle Bin</button>

    {:else if row.checkFailed}
      <span class="badge danger" title="This file could not be checked against the vault">Check failed</span>

    {:else if !row.isChecked}
      <span class="badge info" title="Computing the hash and checking whether this file is already in the vault">Checking…</span>

    {:else if row.inVault && row.needsRepair}
      <span class="badge warning" title={`The vault has this item but is missing: ${missingList}`}>
        Missing {row.missingParts.join(' + ')}
      </span>
      <button onclick={() => actions.repair(file)} class="primary-button small" disabled={actionLocked}>
        {row.uploadStatus === 'repairing' ? 'Repairing…' : 'Repair'}
      </button>
      {@render vaultButtons()}

    {:else if row.inVault}
      <span class="badge success" title="This file is already in the vault, complete">In the vault</span>
      <button onclick={() => actions.removeFromPc(file)} class="secondary-button small" title="Move this file to the Recycle Bin. It stays saved in the vault." disabled={isRemoving || isUploading}>
        {row.uploadStatus === 'removing' ? 'Removing…' : 'Remove from PC'}
      </button>
      {@render vaultButtons()}

    {:else}
      <button
        onclick={() => actions.upload(file)}
        class="primary-button small"
        class:failed={row.uploadStatus === 'failed'}
        disabled={isUploading && row.uploadStatus === 'uploading'}
      >
        {uploadLabel(row.uploadStatus)}
      </button>
    {/if}
  </div>
</li>

<style>
  .file-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.45rem 0.75rem;
    border-bottom: 1px solid var(--border);
  }

  .file-item:last-child {
    border-bottom: none;
  }

  .file-item:focus-within {
    background: var(--surface-muted);
  }

  .file-item.active {
    background: var(--primary-soft);
    box-shadow: inset 3px 0 0 var(--primary);
  }

  .file-item.failed {
    background: var(--danger-bg);
    box-shadow: inset 3px 0 0 var(--danger);
  }

  .preview-button {
    position: relative;
    flex: 0 0 auto;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: none;
    cursor: zoom-in;
  }

  .video-badge {
    position: absolute;
    left: 4px;
    bottom: 4px;
    padding: 0 0.3rem;
    border-radius: 3px;
    background: rgba(0, 0, 0, 0.65);
    color: white;
    font-size: 0.6rem;
    line-height: 1.4;
  }

  .file-main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .file-head {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    min-width: 0;
  }

  .file-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0;
    border: none;
    background: none;
    color: var(--text);
    font-size: 0.92rem;
    font-weight: 600;
    text-align: left;
    cursor: copy;
  }

  .file-details {
    flex: 0 0 auto;
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .copied-badge {
    flex: 0 0 auto;
    padding: 0 0.45rem;
    border-radius: 999px;
    background: var(--success-bg);
    color: var(--success-text);
    font-size: 0.72rem;
  }

  .problem-text {
    color: var(--danger);
    font-size: 0.82rem;
  }

  .file-actions {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
</style>
