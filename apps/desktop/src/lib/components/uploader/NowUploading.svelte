<script lang="ts">
  import FilePreview from "./FilePreview.svelte";

  // The card above the list while files upload: a preview of the current file, its name,
  // "3 of 12", and a progress bar for batches.

  let {
    upload,
    isRepair = false
  }: {
    upload: { path: string; name: string; index: number; total: number };
    isRepair?: boolean;
  } = $props();

  const isBatch = $derived(upload.total > 1);
  const progressPercent = $derived(((upload.index - 1) / upload.total) * 100);
</script>

<div class="now-uploading" aria-live="polite">
  <FilePreview file={upload} size={44} />
  <div class="text">
    <span class="label">
      {isRepair ? 'Repairing' : 'Uploading'} {isBatch ? `${upload.index} of ${upload.total}` : ''}
    </span>
    <span class="name" title={upload.name}>{upload.name}</span>
    {#if isBatch}
      <div class="progress">
        <div style:width="{progressPercent}%"></div>
      </div>
    {/if}
  </div>
</div>

<style>
  .now-uploading {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border-radius: 8px;
    background: var(--primary-soft);
  }

  .text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .label {
    color: var(--primary);
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .progress {
    height: 4px;
    border-radius: 999px;
    background: var(--surface);
    overflow: hidden;
  }

  .progress > div {
    height: 100%;
    background: var(--primary);
    transition: width 0.3s;
  }
</style>
