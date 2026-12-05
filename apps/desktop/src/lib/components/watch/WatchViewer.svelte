<script lang="ts">
  // The full-size viewer over the Watch tab: the item, ‹ › to move, delete and close buttons,
  // and a tag box that saves right away. Keys: ←/→ move, Esc closes.
  import type { WatchItem } from "$lib/vault/items.js";
  import TagEditor from "../TagEditor.svelte";
  import Icon from "./Icon.svelte";

  let {
    item,
    hasPrev,
    hasNext,
    deleting,
    saving,
    tagSuggestions,
    onStep,
    onClose,
    onDelete,
    onChangeTags
  }: {
    item: WatchItem;
    hasPrev: boolean;
    hasNext: boolean;
    deleting: boolean;
    saving: boolean;
    tagSuggestions: string[];
    onStep: (delta: number) => void;
    onClose: () => void;
    onDelete: () => void;
    onChangeTags: (change: { add?: string[]; remove?: string[] }) => void;
  } = $props();

  const isVideo = $derived(item.ext === "mp4" || item.ext === "webm");

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      onClose();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      onStep(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      onStep(-1);
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="viewer" role="dialog" aria-modal="true" aria-label="Viewer">
  <div class="viewer-media">
    <button class="viewer-nav prev" onclick={() => onStep(-1)} disabled={!hasPrev} aria-label="Previous">‹</button>
    {#key item.id}
      {#if isVideo}
        <!-- svelte-ignore a11y_media_has_caption -->
        <video src={item.fileUrl} controls autoplay loop></video>
      {:else}
        <img src={item.fileUrl} alt="" />
      {/if}
    {/key}
    <button class="viewer-nav next" onclick={() => onStep(1)} disabled={!hasNext} aria-label="Next">›</button>
    <div class="viewer-toolbar">
      <button
        class="icon-button danger"
        onclick={onDelete}
        disabled={deleting}
        title="Delete from the vault (restorable for 30 days)"
        aria-label="Delete from the vault"
      ><Icon name="trash" /></button>
      <button class="icon-button" onclick={onClose} title="Close (Esc)" aria-label="Close viewer"><Icon name="close" /></button>
    </div>
  </div>
  <div class="viewer-tags">
    {#key item.id}
      <TagEditor
        tags={item.tags || []}
        suggestions={tagSuggestions}
        placeholder="Type a tag and press Enter — saved right away"
        onAdd={(tags) => onChangeTags({ add: tags })}
        onRemove={(tag) => onChangeTags({ remove: [tag] })}
        quickCount={16}
        autofocus
      />
    {/key}
    <span class="viewer-hint">
      {saving ? 'Saving…' : 'Saved'} · Enter add · Tab complete · ← → next · Esc close
    </span>
  </div>
</div>

<style>
  .viewer {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    background-color: var(--stage);
    color: #eee;
  }

  .viewer-media {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .viewer-media img,
  .viewer-media video {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  .viewer-nav {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 2.6rem;
    height: 4rem;
    padding: 0;
    font-size: 2rem;
    border: none;
    color: white;
    background-color: rgba(255, 255, 255, 0.12);
  }

  .viewer-nav:disabled {
    opacity: 0.25;
  }

  .prev {
    left: 0.6rem;
  }

  .next {
    right: 0.6rem;
  }

  .viewer-toolbar {
    position: absolute;
    top: 0.6rem;
    right: 0.6rem;
    display: flex;
    gap: 0.4rem;
  }

  .icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.4rem;
    height: 2.4rem;
    padding: 0;
    color: #e5e7eb;
    background-color: rgba(255, 255, 255, 0.1);
    border: none;
    border-radius: 9999px;
    box-shadow: none;
  }

  .icon-button:hover:not(:disabled) {
    color: #fff;
    background-color: rgba(255, 255, 255, 0.2);
  }

  .icon-button.danger:hover:not(:disabled) {
    color: #fff;
    background-color: #c9342b;
  }

  .icon-button:disabled {
    opacity: 0.4;
  }

  .viewer-tags {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.7rem 1rem 0.9rem;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
  }

  .viewer-tags :global(.tag-editor) {
    flex: 1;
  }

  .viewer-tags :global(input) {
    background-color: #1f2937;
    border-color: #4b5563;
    color: #f9fafb;
  }

  .viewer-tags :global(.bubble) {
    color: #e5e7eb;
    border-color: #6b7280;
  }

  .viewer-tags :global(.bubble:hover) {
    color: #fff;
    background-color: #2b3490;
    border-color: #5262e0;
  }

  .viewer-tags :global(.chip) {
    color: #d9ddfb;
    background-color: #2b3490;
    border-color: #5262e0;
  }

  .viewer-hint {
    font-size: 0.75rem;
    opacity: 0.6;
    white-space: nowrap;
  }
</style>
