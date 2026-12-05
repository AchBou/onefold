<script lang="ts">
  import { LIST_TABS } from "$lib/uploader/fileInfo.js";
  import type { ListTab } from "$lib/uploader/fileInfo.js";

  // The filter pills above the file list (New, Uploaded, Needs repair, Failed, All), each
  // with its count. Needs repair and Failed turn red when they have files.

  let {
    active = $bindable(),
    counts
  }: {
    active: ListTab;
    counts: Record<ListTab, number>;
  } = $props();

  function needsAttention(tab: ListTab): boolean {
    return (tab === 'failed' || tab === 'repair') && counts[tab] > 0;
  }
</script>

<div class="list-tabs" role="tablist" aria-label="Filter files">
  {#each LIST_TABS as tab (tab.id)}
    <button
      role="tab"
      aria-selected={active === tab.id}
      class="list-tab"
      class:selected={active === tab.id}
      class:alert={needsAttention(tab.id)}
      onclick={() => active = tab.id}
    >
      {tab.label} <span class="tab-count">{counts[tab.id]}</span>
    </button>
  {/each}
</div>

<style>
  .list-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .list-tab {
    padding: 0.25rem 0.75rem;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    background: transparent;
    color: var(--text);
    font-size: 0.85rem;
    cursor: pointer;
  }

  .list-tab.selected {
    border-color: var(--primary);
    background: var(--primary);
    color: var(--on-primary);
  }

  .list-tab.alert:not(.selected) {
    border-color: var(--danger);
    color: var(--danger);
  }

  .tab-count {
    margin-left: 0.2rem;
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }
</style>
