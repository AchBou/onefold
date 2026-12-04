<script lang="ts">
  // The chip bar above the feed: All, Untagged, one chip per tag, then Recently deleted
  // and Reshuffle. Only shows the filter it is given and reports clicks.
  import type { TagCount } from "$lib/vault/tags.js";
  import Icon from "./Icon.svelte";

  let {
    untaggedOnly,
    filterTags,
    tagCounts,
    totalCount,
    untaggedCount,
    onShowAll,
    onShowUntagged,
    onToggleTag,
    onShowDeleted,
    onReshuffle
  }: {
    untaggedOnly: boolean;
    filterTags: string[];
    tagCounts: TagCount[];
    totalCount: number;
    untaggedCount: number;
    onShowAll: () => void;
    onShowUntagged: () => void;
    onToggleTag: (tag: string) => void;
    onShowDeleted: () => void;
    onReshuffle: () => void;
  } = $props();
</script>

<div class="watch-filters" aria-label="Filter the feed">
  <button class="filter-chip" class:selected={!untaggedOnly && filterTags.length === 0} onclick={onShowAll}>
    All <span class="count">{totalCount || ''}</span>
  </button>
  <button class="filter-chip untagged" class:selected={untaggedOnly} onclick={onShowUntagged} title="Items with no tags yet">
    Untagged <span class="count">{untaggedCount}</span>
  </button>
  {#each tagCounts as entry (entry.tag)}
    <button class="filter-chip" class:selected={filterTags.includes(entry.tag)} onclick={() => onToggleTag(entry.tag)}>
      {entry.tag} <span class="count">{entry.count}</span>
    </button>
  {/each}
  <div class="watch-actions">
    <button class="quiet-button" onclick={onShowDeleted} title="Items deleted in the last 30 days">
      <Icon name="trash" /> Recently deleted
    </button>
    <button class="reshuffle" onclick={onReshuffle} title="New shuffle (also refreshes expired links)">🔀 Reshuffle</button>
  </div>
</div>

<style>
  .watch-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
    max-height: 6.5rem;
    overflow-y: auto;
  }

  .filter-chip {
    padding: 0.2rem 0.7rem;
    font-size: 0.82rem;
    border-radius: 9999px;
    background-color: transparent;
    color: inherit;
    border: 1px solid #cbd5e1;
  }

  .filter-chip.selected {
    background-color: #3b82f6;
    border-color: #3b82f6;
    color: white;
  }

  .filter-chip.untagged:not(.selected) {
    border-style: dashed;
  }

  .count {
    opacity: 0.7;
    font-size: 0.75rem;
  }

  .watch-actions {
    margin-left: auto;
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }

  .reshuffle {
    padding: 0.25rem 0.8rem;
    font-size: 0.82rem;
  }

  .quiet-button {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.7rem;
    font-size: 0.82rem;
    color: #6b7280;
    background: none;
    border: none;
    box-shadow: none;
  }

  .quiet-button:hover {
    color: inherit;
    background-color: rgba(127, 127, 127, 0.12);
  }

  .quiet-button :global(svg) {
    width: 16px;
    height: 16px;
  }

  @media (prefers-color-scheme: dark) {
    .quiet-button {
      color: #9ca3af;
    }
  }
</style>
