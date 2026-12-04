<script lang="ts">
  // The feed's grid of thumbnails. A tile click opens the viewer; the next page loads when
  // the end of the grid comes near (see actions/nearViewport.js).
  import { nearViewport } from "$lib/actions/nearViewport.js";
  import type { WatchItem } from "$lib/vault/items.js";

  let {
    items,
    openIndex,
    loading,
    emptyText,
    canLoadMore,
    hidden = false,
    onOpen,
    onLoadMore
  }: {
    items: WatchItem[];
    openIndex: number | null;
    loading: boolean;
    emptyText: string;
    canLoadMore: boolean;
    hidden?: boolean;
    onOpen: (index: number) => void;
    onLoadMore: () => void;
  } = $props();

  function isVideo(item: WatchItem): boolean {
    return item.ext === "mp4" || item.ext === "webm";
  }
</script>

<!-- Hidden rather than removed under "Recently deleted", so the feed keeps its place. -->
<div class="watch-grid-wrap" class:hidden>
  {#if items.length === 0 && !loading}
    <p class="watch-empty">{emptyText}</p>
  {/if}
  <ul class="watch-grid">
    {#each items as item, index (item.id)}
      <li data-watch-id={item.id} class:current={openIndex === index}>
        <button class="tile" onclick={() => onOpen(index)} title={(item.tags || []).join(', ') || 'No tags yet'}>
          <img src={item.thumbnailUrl} alt="" loading="lazy" decoding="async" />
          {#if isVideo(item)}<span class="tile-video">▶</span>{/if}
          {#if item.tags?.length}<span class="tile-tags">{item.tags.length} 🏷</span>{/if}
        </button>
      </li>
    {/each}
  </ul>
  <div class="sentinel" use:nearViewport={{ enabled: canLoadMore && !hidden, onNear: onLoadMore, margin: 600 }}></div>
  {#if loading}<p class="watch-empty">Loading…</p>{/if}
</div>

<style>
  .watch-grid-wrap {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .hidden {
    display: none;
  }

  .watch-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0.4rem;
  }

  .watch-grid li.current .tile {
    outline: 3px solid #3b82f6;
  }

  .tile {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 1;
    padding: 0;
    border: none;
    border-radius: 6px;
    overflow: hidden;
    background-color: #e5e7eb;
  }

  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .tile-video,
  .tile-tags {
    position: absolute;
    padding: 0.05rem 0.35rem;
    font-size: 0.72rem;
    color: white;
    background-color: rgba(0, 0, 0, 0.6);
    border-radius: 4px;
  }

  .tile-video {
    top: 0.3rem;
    left: 0.3rem;
  }

  .tile-tags {
    bottom: 0.3rem;
    right: 0.3rem;
  }

  .watch-empty {
    text-align: center;
    color: #666;
    font-size: 0.9rem;
  }

  .sentinel {
    height: 1px;
  }

  @media (prefers-color-scheme: dark) {
    .tile {
      background-color: #3f3f46;
    }

    .watch-empty {
      color: #9ca3af;
    }
  }
</style>
