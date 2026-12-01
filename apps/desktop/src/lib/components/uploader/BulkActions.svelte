<script lang="ts">
  // The buttons under the list that act on many files at once. Each one only shows when
  // there is something for it to do.

  let {
    notMediaCount,
    removableCount,
    repairCount,
    uploadableCount,
    isBusy,
    isRemoving,
    onRecycleNotMedia,
    onRemoveUploaded,
    onRepairAll,
    onUploadAll
  }: {
    notMediaCount: number;
    removableCount: number;
    repairCount: number;
    uploadableCount: number;
    /** An upload or removal is running, so no new batch may start. */
    isBusy: boolean;
    isRemoving: boolean;
    onRecycleNotMedia: () => void;
    onRemoveUploaded: () => void;
    onRepairAll: () => void;
    onUploadAll: () => void;
  } = $props();
</script>

{#if notMediaCount > 0 || removableCount > 0 || repairCount > 0 || uploadableCount > 0}
  <div class="bottom-actions">
    <!-- A single non-media file has its own button on its row. -->
    {#if notMediaCount > 1}
      <button onclick={onRecycleNotMedia} class="secondary-button" disabled={isBusy} title="These files are not real media and were never uploaded">
        Move {notMediaCount} non-media files to Recycle Bin
      </button>
    {/if}

    {#if removableCount > 0}
      <button onclick={onRemoveUploaded} class="secondary-button" disabled={isBusy} title="Move every file that is already in the vault to the Recycle Bin">
        {isRemoving ? 'Removing…' : `Remove ${removableCount} from PC`}
      </button>
    {/if}

    {#if repairCount > 0}
      <button onclick={onRepairAll} class="secondary-button" disabled={isBusy} title="Upload the missing parts of every item that needs repair">
        Repair all ({repairCount})
      </button>
    {/if}

    {#if uploadableCount > 0}
      <button onclick={onUploadAll} class="primary-button" disabled={isBusy} title="Upload every new file in this folder">
        Upload all ({uploadableCount})
      </button>
    {/if}
  </div>
{/if}

<style>
  .bottom-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    flex: 0 0 auto;
  }
</style>
