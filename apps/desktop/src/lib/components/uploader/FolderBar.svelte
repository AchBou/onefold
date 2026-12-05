<script lang="ts">
  // The bar above the file list: which folder is watched, a recheck button, and what happens
  // to a file on this PC once it is safely in the vault.

  type AfterUpload = 'keep' | 'recycle';

  let {
    folderPath,
    isWatching,
    canRecheck,
    afterUpload,
    onChooseFolder,
    onRecheck,
    onAfterUploadChange
  }: {
    folderPath: string;
    isWatching: boolean;
    canRecheck: boolean;
    afterUpload: AfterUpload;
    onChooseFolder: () => void;
    onRecheck: () => void;
    onAfterUploadChange: (value: AfterUpload) => void;
  } = $props();
</script>

<div class="controls">
  <button onclick={onChooseFolder} class="secondary-button" title="Choose a folder to watch and upload">
    {folderPath ? 'Change folder' : 'Choose folder'}
  </button>

  {#if folderPath}
    <span class="selected-path" title={folderPath}>{folderPath}</span>
    <span
      class="watch-status"
      class:watching={isWatching}
      title={isWatching ? 'New files in this folder show up on their own' : 'Not watching this folder'}
    >
      <span class="watch-indicator"></span>{isWatching ? 'Watching' : 'Not watching'}
    </span>
    <button
      onclick={onRecheck}
      class="icon-button"
      disabled={!canRecheck}
      title="Check every file in this folder against the vault again"
      aria-label="Recheck files"
    >↻</button>
  {/if}

  <div class="after-upload" role="radiogroup" aria-label="After upload" title="What happens to a file on this PC once it is safely in the vault">
    <span>After upload</span>
    <button role="radio" aria-checked={afterUpload === 'recycle'} class:selected={afterUpload === 'recycle'} onclick={() => onAfterUploadChange('recycle')}>Move to Recycle Bin</button>
    <button role="radio" aria-checked={afterUpload === 'keep'} class:selected={afterUpload === 'keep'} onclick={() => onAfterUploadChange('keep')}>Keep on PC</button>
  </div>
</div>

<style>
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
  }

  .selected-path {
    flex: 1 1 12rem;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-size: 0.85rem;
  }

  .watch-status {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--text-muted);
    font-size: 0.8rem;
    white-space: nowrap;
  }

  .watch-indicator {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--border-strong);
  }

  .watch-status.watching .watch-indicator {
    background: var(--success);
  }

  .after-upload {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
    padding: 3px;
    border-radius: 8px;
    background: var(--border);
    font-size: 0.82rem;
  }

  .after-upload > span {
    padding: 0 0.5rem;
    color: var(--text-muted);
  }

  .after-upload button {
    padding: 0.25rem 0.7rem;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text-muted);
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }

  .after-upload button.selected {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }
</style>
