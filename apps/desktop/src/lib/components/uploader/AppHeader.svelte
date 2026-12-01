<script lang="ts">
  import { deviceSession } from "$lib/vault/deviceSession.svelte.js";

  // The top bar: logo, the Upload / Watch switch, and this PC's name, which opens the list
  // of paired devices.

  type AppView = 'upload' | 'watch';

  let {
    view = $bindable(),
    onOpenDevices
  }: {
    view: AppView;
    onOpenDevices: () => void;
  } = $props();
</script>

<div class="brand-header">
  <img class="brand-logo" src="/brand/onefold.svg" alt="" width="76" height="76" />
  <h1 class="app-title">Onefold</h1>

  <div class="view-switch" role="tablist" aria-label="Choose a view">
    <button role="tab" aria-selected={view === 'upload'} class:selected={view === 'upload'} onclick={() => view = 'upload'}>Upload</button>
    <button role="tab" aria-selected={view === 'watch'} class:selected={view === 'watch'} onclick={() => view = 'watch'}>Watch</button>
  </div>

  <button class="devices-button" onclick={onOpenDevices} title="PCs paired with your vault">
    {deviceSession.device?.name ?? 'This PC'} · Devices
  </button>
</div>

<style>
  .brand-header {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-bottom: 0.75rem;
    flex: 0 0 auto;
  }

  .brand-logo {
    width: 2rem;
    height: 2rem;
    flex: 0 0 auto;
  }

  .app-title {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 600;
    color: var(--text);
  }

  .view-switch {
    display: flex;
    gap: 2px;
    margin-left: auto;
    padding: 3px;
    border-radius: 8px;
    background: var(--border);
  }

  .view-switch button {
    padding: 0.3rem 1rem;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text-muted);
    font-size: 0.9rem;
    font-weight: 600;
    cursor: pointer;
  }

  .view-switch button.selected {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }

  .devices-button {
    padding: 0.35rem 0.75rem;
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    background: var(--surface);
    color: var(--text-muted);
    font-size: 0.85rem;
    cursor: pointer;
  }

  .devices-button:hover {
    color: var(--text);
  }
</style>
