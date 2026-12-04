<script lang="ts">
  // "Recently deleted": a card per item with the days left and a Restore button.
  import type { DeletedItem } from "$lib/vault/items.js";

  let {
    items,
    loading,
    restoring,
    onRestore
  }: {
    items: DeletedItem[];
    loading: boolean;
    restoring: Record<string, boolean>;
    onRestore: (item: DeletedItem) => void;
  } = $props();

  function formatDate(value: string | null): string {
    return value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "unknown";
  }

  function daysLeft(value: string | null): string {
    if (!value) return "";
    const days = Math.ceil((new Date(value).getTime() - Date.now()) / 86400000);
    return days <= 1 ? "Last day" : `${days} days left`;
  }
</script>

<div class="deleted-wrap">
  {#if loading}
    <p class="watch-empty">Loading…</p>
  {:else if items.length === 0}
    <p class="watch-empty">Nothing deleted in the last 30 days.</p>
  {:else}
    <ul class="deleted-grid">
      {#each items as item (item.id)}
        <li class="deleted-card">
          <div class="tile" title={item.tags.length ? item.tags.join(', ') : 'No tags'}>
            {#if item.thumbnailUrl}<img src={item.thumbnailUrl} alt="" loading="lazy" decoding="async" />{/if}
            {#if item.ext === 'mp4' || item.ext === 'webm'}<span class="tile-video">▶</span>{/if}
          </div>
          <div class="deleted-meta">
            <span class="days-left" title="Deleted {formatDate(item.deletedAt)}, gone for good on {formatDate(item.restorableUntil)}">
              {daysLeft(item.restorableUntil)}
            </span>
            <button class="restore-button" onclick={() => onRestore(item)} disabled={restoring[item.id]}>
              {restoring[item.id] ? 'Restoring…' : 'Restore'}
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .deleted-wrap {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .deleted-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 0.8rem;
  }

  .deleted-card {
    border: 1px solid rgba(127, 127, 127, 0.25);
    border-radius: 8px;
    overflow: hidden;
  }

  .tile {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    background-color: #e5e7eb;
  }

  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .tile-video {
    position: absolute;
    top: 0.3rem;
    left: 0.3rem;
    padding: 0.05rem 0.35rem;
    font-size: 0.72rem;
    color: white;
    background-color: rgba(0, 0, 0, 0.6);
    border-radius: 4px;
  }

  .deleted-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding: 0.45rem 0.55rem;
  }

  .days-left {
    font-size: 0.8rem;
    color: #6b7280;
  }

  .restore-button {
    padding: 0.25rem 0.75rem;
    font-size: 0.8rem;
    font-weight: 600;
    color: #2563eb;
    background: none;
    border: 1px solid currentColor;
    border-radius: 9999px;
    box-shadow: none;
  }

  .restore-button:hover:not(:disabled) {
    color: white;
    background-color: #2563eb;
    border-color: #2563eb;
  }

  .watch-empty {
    text-align: center;
    color: #666;
    font-size: 0.9rem;
  }

  @media (prefers-color-scheme: dark) {
    .tile {
      background-color: #3f3f46;
    }

    .days-left,
    .watch-empty {
      color: #9ca3af;
    }

    .restore-button {
      color: #60a5fa;
    }

    .restore-button:hover:not(:disabled) {
      color: white;
    }
  }
</style>
