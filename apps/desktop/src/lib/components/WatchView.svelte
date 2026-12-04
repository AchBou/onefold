<script lang="ts">
  // The Watch tab: a shuffled feed of everything in the vault. Open an item to view it full
  // size and tag it on the spot; ←/→ move through the feed, Esc closes the viewer.
  //
  // The state and the work live in $lib/watch/ (WatchFeed for the feed, filter, viewer and
  // delete with Undo; DeletedItems for "Recently deleted"). The pieces in ./watch/ only show
  // what they are given and report clicks. This component wires the two together.
  import { onDestroy, tick } from "svelte";

  import { Messages } from "$lib/messages.svelte.js";
  import { DeletedItems } from "$lib/watch/deletedItems.svelte.js";
  import { WatchFeed } from "$lib/watch/watchFeed.svelte.js";
  import DeletedGrid from "./watch/DeletedGrid.svelte";
  import UndoToast from "./watch/UndoToast.svelte";
  import WatchFilters from "./watch/WatchFilters.svelte";
  import WatchGrid from "./watch/WatchGrid.svelte";
  import WatchViewer from "./watch/WatchViewer.svelte";

  let {
    tagSuggestions = [],
    onTagsSaved
  }: {
    tagSuggestions?: string[];
    onTagsSaved: (tags: string[]) => void;
  } = $props();

  const messages = new Messages();
  // onTagsSaved is read when tags are saved, so a new prop value is always used.
  const feed = new WatchFeed({ messages, onTagsSaved: (tags) => onTagsSaved(tags) });
  const deleted = new DeletedItems({ messages, onRestored: (id) => feed.itemRestored(id) });

  const emptyText = $derived(
    feed.untaggedOnly ? 'Everything is tagged. 🎉'
      : feed.filterTags.length ? 'No items have all of these tags.'
      : 'Nothing in the vault yet.'
  );

  /** Any filter change leaves "Recently deleted" and starts a new shuffle. */
  function filterBy(change: () => void): void {
    deleted.hide();
    change();
  }

  function showDeleted(): void {
    feed.close();
    void deleted.show();
  }

  /** Moves the viewer and keeps the grid scrolled to the open item. */
  async function step(delta: number): Promise<void> {
    const index = await feed.step(delta);
    if (index == null) return;
    await tick();
    document.querySelector(`[data-watch-id="${feed.items[index].id}"]`)?.scrollIntoView({ block: "nearest" });
  }

  void feed.restart();
  onDestroy(() => feed.destroy());
</script>

<section class="watch">
  {#if deleted.visible}
    <div class="deleted-header">
      <button class="back-button" onclick={() => deleted.hide()}>‹ Back to the feed</button>
      <h2>Recently deleted</h2>
      <span class="deleted-sub">Restore brings an item back with its tags. After 30 days it is gone for good.</span>
    </div>
  {:else}
    <WatchFilters
      untaggedOnly={feed.untaggedOnly}
      filterTags={feed.filterTags}
      tagCounts={feed.tagCounts}
      totalCount={feed.totalCount}
      untaggedCount={feed.untaggedCount}
      onShowAll={() => filterBy(() => feed.showAll())}
      onShowUntagged={() => filterBy(() => feed.showUntagged())}
      onToggleTag={(tag) => filterBy(() => feed.toggleTag(tag))}
      onShowDeleted={showDeleted}
      onReshuffle={() => feed.restart()}
    />
  {/if}

  {#if messages.error}
    <p class="watch-error" role="alert">⚠️ {messages.error}</p>
  {/if}
  {#if messages.notice}
    <p class="watch-notice" role="status">{messages.notice} <button class="link-button" onclick={() => messages.notice = ''}>OK</button></p>
  {/if}

  {#if deleted.visible}
    <DeletedGrid
      items={deleted.items}
      loading={deleted.loading}
      restoring={deleted.restoring}
      onRestore={(item) => deleted.restore(item)}
    />
  {/if}

  {#if feed.undo}
    <UndoToast onUndo={() => feed.undoDelete()} onDismiss={() => feed.dismissUndo()} />
  {/if}

  <WatchGrid
    items={feed.items}
    openIndex={feed.openIndex}
    loading={feed.loading}
    {emptyText}
    canLoadMore={feed.canLoadMore}
    hidden={deleted.visible}
    onOpen={(index) => feed.open(index)}
    onLoadMore={() => feed.loadMore()}
  />

  {#if feed.openItem}
    {@const item = feed.openItem}
    <WatchViewer
      {item}
      hasPrev={feed.openIndex !== 0}
      hasNext={feed.openIndex !== feed.items.length - 1 || feed.hasMore}
      deleting={feed.deleting}
      saving={feed.pendingSaves > 0}
      {tagSuggestions}
      onStep={step}
      onClose={() => feed.close()}
      onDelete={() => feed.deleteOpenItem()}
      onChangeTags={(change) => feed.changeTags(item, change)}
    />
  {/if}
</section>

<style>
  .watch {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .deleted-header {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.4rem 0.9rem;
  }

  .deleted-header h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  .deleted-sub {
    font-size: 0.82rem;
    color: #6b7280;
  }

  .back-button {
    padding: 0.25rem 0.7rem;
    font-size: 0.82rem;
  }

  .watch-error {
    margin: 0;
    color: #b91c1c;
    font-size: 0.85rem;
  }

  .watch-notice {
    margin: 0;
    font-size: 0.85rem;
    color: #047857;
  }

  .link-button {
    padding: 0 0.3rem;
    font-size: 0.82rem;
    color: inherit;
    background: none;
    border: none;
    text-decoration: underline;
  }

  .link-button:hover {
    background: none;
  }

  @media (prefers-color-scheme: dark) {
    .watch-error {
      color: #fca5a5;
    }

    .deleted-sub {
      color: #9ca3af;
    }
  }
</style>
