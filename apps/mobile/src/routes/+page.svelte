<script>
  // The phone app's only page. It puts the pieces together:
  //
  //   vaultAddress  which vault this phone uses, asked on first launch         (lib/vault)
  //   VaultSession  unlock screen, and locking again after the app was away   (lib/stores)
  //   BrowseFeed    the shuffled grid on the Browse tab                        (lib/stores)
  //   UploadQueue   the upload list on the Add tab                             (lib/stores)
  //   MediaViewer   full-screen viewer over either tab
  //
  // State and its rules live in the stores; this file decides what is on screen and connects
  // buttons to store methods.
  import { onDestroy, onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import { pushState, replaceState } from '$app/navigation';
  import { asset } from '$app/paths';
  import BrowseView from '$lib/components/BrowseView.svelte';
  import DeleteAllDialog from '$lib/components/DeleteAllDialog.svelte';
  import MediaViewer from '$lib/components/MediaViewer.svelte';
  import ReadAccessGate from '$lib/components/ReadAccessGate.svelte';
  import UploadView from '$lib/components/UploadView.svelte';
  import VaultAddressGate from '$lib/components/VaultAddressGate.svelte';
  import { fetchItemById, isUnauthorizedError } from '$lib/mobile/api.js';
  import { allowNextBackground, onAppLock, startAppLock } from '$lib/mobile/appLock.js';
  import { setBrowseFilter, toggleBrowseTag } from '$lib/mobile/browseFilter.js';
  import { createMediaView } from '$lib/mobile/items.js';
  import { clearReadSession } from '$lib/mobile/readSession.js';
  import { pickNativeMedia } from '$lib/mobile/media.js';
  import { BrowseFeed } from '$lib/stores/browseFeed.svelte.js';
  import { UploadQueue } from '$lib/stores/uploadQueue.svelte.js';
  import { VaultSession } from '$lib/stores/vaultSession.svelte.js';
  import { forgetVaultAddress, vaultAddress, vaultHost } from '$lib/vault/vaultAddress.svelte.js';

  const ACCEPTED_TYPES = '.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.webm,.mp4,image/*,video/webm,video/mp4';
  const EXPIRED_MESSAGE = 'Your access session expired. Enter the code again.';

  // ---- 1. State ----

  // A session only means something together with its vault.
  if (!vaultAddress.origin) clearReadSession();

  const session = new VaultSession({
    onUnlock: () => {
      if (!browse.loaded) browse.loadFirstPage();
      uploads.process(); // uploads paused while the vault was locked
    },
    onLock: () => browse.clear()
  });
  const browse = new BrowseFeed({ onUnauthorized: () => session.lock(EXPIRED_MESSAGE) });
  const uploads = new UploadQueue({ canProcess: () => session.unlocked });

  /** Which tab is open: 'browse' (the app opens here) or 'upload' (Add). */
  let tab = $state('browse');
  let showDeleteAllDialog = $state(false);
  let fileInput;

  // ---- 2. The viewer ----
  //
  // The viewer opens through shallow routing (pushState), so the phone's Back button closes it
  // and the grid keeps its filter, order and scroll position. On Browse it moves through the
  // grid; on Add it shows the one uploaded item that was opened.

  /** The uploaded item opened from the Add tab, loaded from the server. */
  let openedUpload = $state(null);
  /** The last item shown, so closing the viewer can scroll the grid back to it. */
  let lastViewedId = null;

  const viewerId = $derived(page.state.viewerId ?? null);
  const gridIndex = $derived(viewerId && tab === 'browse' ? browse.items.findIndex((item) => item.id === viewerId) : -1);
  const viewerItem = $derived.by(() => {
    if (!viewerId || !session.unlocked) return null;
    if (tab === 'browse') return browse.items[gridIndex] ?? null;
    return openedUpload?.id === viewerId ? openedUpload : null;
  });

  function openFromGrid(index) {
    const item = browse.items[index];
    if (!item) return;
    lastViewedId = item.id;
    pushState('', { viewerId: item.id });
  }

  async function openFromUploads(id) {
    try {
      const item = createMediaView(await fetchItemById(id));
      if (!item) return;
      openedUpload = item;
      pushState('', { viewerId: id });
    } catch (error) {
      if (isUnauthorizedError(error)) {
        session.lock(EXPIRED_MESSAGE);
        return;
      }
      console.error('Could not open the uploaded item', error);
    }
  }

  /** Moves through the grid, loading the next page a few items before the end. */
  async function stepInGrid(delta) {
    const next = gridIndex + delta;
    if (next < 0) return;
    if (next >= browse.items.length - 4) {
      const loading = browse.loadNextPage();
      if (next >= browse.items.length) await loading;
    }
    const item = browse.items[next];
    if (!item) return;
    lastViewedId = item.id;
    replaceState('', { viewerId: item.id });
  }

  function closeViewer() {
    history.back();
  }

  /** A tag tapped in the viewer: close it and show Browse filtered by that tag. */
  function filterByTag(tag) {
    lastViewedId = null;
    replaceState('', {});
    tab = 'browse';
    window.scrollTo({ top: 0 });
    browse.setFilter(setBrowseFilter({ tags: [tag] }));
  }

  // After the viewer closes, bring the last item shown back into view in the grid.
  $effect(() => {
    if (viewerItem || !lastViewedId) return;
    const id = lastViewedId;
    lastViewedId = null;
    tick().then(() => document.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' }));
  });

  // ---- 3. Tabs and picking files ----

  function showBrowse() {
    tab = 'browse';
    if (session.unlocked && !browse.loaded && !browse.loading) {
      browse.loadFirstPage();
    }
  }

  function reshuffle() {
    tab = 'browse';
    browse.loadFirstPage();
  }

  /** Opens the phone's own picker, or the browser file input when there is none. */
  async function pickFiles() {
    try {
      const files = await pickNativeMedia(); // null when not running in the Android app
      if (files !== null) {
        if (files.length > 0) uploads.addFiles(files);
        return;
      }
    } catch (error) {
      console.error('The native media picker failed', error);
    }

    allowNextBackground(); // the file chooser sends the app to the background; do not lock
    fileInput?.click();
  }

  function onFileInputChange(event) {
    const files = event.currentTarget?.files;
    if (!files?.length) return;
    uploads.addFiles(files);
    event.currentTarget.value = '';
  }

  /**
   * "Change" on the unlock screen: forget this vault and go back to the first screen.
   * The upload list belongs to the old vault, so it is emptied; files stay on the phone.
   */
  function useAnotherVault() {
    const notSaved = uploads.activeCount + uploads.failedCount;
    if (notSaved > 0) {
      const question = notSaved === 1
        ? '1 file is not saved to this vault yet. Switching takes it off the upload list (it stays on your phone). Switch anyway?'
        : `${notSaved} files are not saved to this vault yet. Switching takes them off the upload list (they stay on your phone). Switch anyway?`;
      if (!confirm(question)) return;
    }
    uploads.clearAll();
    session.lock('');
    forgetVaultAddress();
  }

  async function confirmDeleteAll() {
    showDeleteAllDialog = false;
    await uploads.deleteAllFromPhone();
  }

  // ---- 4. Start and stop ----

  onMount(() => {
    startAppLock();
    const stopListeningForLock = onAppLock(() => {
      session.lock('Locked after you left the app. Enter the code to continue.');
    });

    if (session.unlocked) {
      browse.loadFirstPage();
    }

    uploads.restore().then((hadInterruptedUploads) => {
      if (hadInterruptedUploads) tab = 'upload'; // show the uploads picking up again
    });

    return stopListeningForLock;
  });

  onDestroy(() => {
    browse.clear();
    uploads.destroy();
  });
</script>

<svelte:head>
  <title>Onefold</title>
  <meta name="description" content="Private Onefold mobile gallery for browsing and uploading media." />
</svelte:head>

<div class="page">
  <!-- The setup and unlock screens show their own logo, so the bar waits until unlocked. -->
  {#if vaultAddress.origin && session.unlocked}
  <header class="app-bar">
    <div class="app-bar-brand">
      <img class="app-logo" src={asset('/brand/onefold.svg')} alt="" width="30" height="30" />
      <h1>onefold</h1>
    </div>

    <nav class="mode-tabs" aria-label="Choose a view">
      <button type="button" class:active={tab === 'browse'} aria-pressed={tab === 'browse'} onclick={showBrowse}>Browse</button>
      <button type="button" class:active={tab === 'upload'} aria-pressed={tab === 'upload'} onclick={() => (tab = 'upload')}>
        Add
        {#if uploads.activeCount > 0}
          <span class="tab-badge">{uploads.activeCount}</span>
        {:else if uploads.deletableItems.length > 0}
          <span class="tab-badge warm">{uploads.deletableItems.length}</span>
        {/if}
      </button>
    </nav>
  </header>
  {/if}

  <main class="shell">
    {#if !vaultAddress.origin}
      <VaultAddressGate />
    {:else if !session.unlocked}
      <ReadAccessGate
        bind:code={session.code}
        busy={session.submitting}
        error={session.error}
        vaultHost={vaultHost()}
        onSubmit={() => session.unlock()}
        onChangeVault={useAnotherVault}
      />
    {:else if tab === 'upload'}
      <div class="vault-view">
        <UploadView
          items={uploads.items}
          activeCount={uploads.activeCount}
          finishedCount={uploads.finishedCount}
          failedCount={uploads.failedCount}
          summary={uploads.summary}
          progress={uploads.progress}
          deletableCount={uploads.deletableItems.length}
          copiedLocalId={uploads.copiedLocalId}
          bind:showQueue={uploads.showList}
          onPick={pickFiles}
          onBack={showBrowse}
          onRequestDeleteAll={() => (showDeleteAllDialog = uploads.deletableItems.length > 0)}
          onCopyName={(item) => uploads.copyName(item)}
          onOpen={openFromUploads}
          onCancel={(localId) => uploads.cancel(localId)}
          onRetry={(localId) => uploads.retry(localId)}
          onDeleteFromPhone={(localId) => uploads.deleteFromPhone(localId)}
          onRemove={(localId) => uploads.remove(localId)}
        />
      </div>
    {:else}
      <div class="vault-view">
        <BrowseView
          loading={browse.loading}
          error={browse.error}
          items={browse.items}
          loadingMore={browse.loadingMore}
          hasMore={browse.hasMore}
          canLoadMore={browse.canLoadMore}
          tagSummary={browse.tagSummary}
          filter={browse.filter}
          onLoadMore={() => browse.loadNextPage()}
          onToggleTag={(tag) => browse.setFilter(toggleBrowseTag(tag))}
          onShowAll={() => browse.setFilter(setBrowseFilter({}))}
          onShowUntagged={() => browse.setFilter(setBrowseFilter({ untagged: true }))}
          onRefresh={reshuffle}
          onOpen={openFromGrid}
          onAdd={() => { tab = 'upload'; pickFiles(); }}
        />
      </div>
    {/if}
  </main>

  {#if viewerItem}
    <!-- From the Add tab there is one item, so no position and no ‹ ›. -->
    <MediaViewer
      item={viewerItem}
      position={tab === 'browse' ? `${gridIndex + 1} / ${browse.items.length}${browse.hasMore ? '+' : ''}` : ''}
      hasPrev={tab === 'browse' && gridIndex > 0}
      hasNext={tab === 'browse' && (gridIndex < browse.items.length - 1 || browse.hasMore)}
      onPrev={() => stepInGrid(-1)}
      onNext={() => stepInGrid(1)}
      onClose={closeViewer}
      onTag={filterByTag}
    />
  {/if}

  {#if showDeleteAllDialog}
    <div class="vault-view">
      <DeleteAllDialog
        count={uploads.deletableItems.length}
        onCancel={() => (showDeleteAllDialog = false)}
        onConfirm={confirmDeleteAll}
      />
    </div>
  {/if}

  <input
    bind:this={fileInput}
    class="hidden-input"
    type="file"
    accept={ACCEPTED_TYPES}
    multiple
    onchange={onFileInputChange}
  />
</div>

<style>
  .page {
    position: relative;
    isolation: isolate;
    min-height: 100dvh;
    padding-bottom: calc(1.5rem + env(safe-area-inset-bottom, 0px));
    background: var(--bg);
  }

  .app-bar,
  .shell {
    width: min(68rem, 100%);
    margin: 0 auto;
  }

  /* ---- Header: wordmark and the Browse / Add switch ---- */

  .app-bar {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: calc(0.5rem + env(safe-area-inset-top, 0px)) 1rem 0.5rem;
    background: color-mix(in srgb, var(--bg) 88%, transparent);
    backdrop-filter: blur(14px);
    border-bottom: 1px solid var(--border);
  }

  .app-bar-brand {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
  }

  .app-logo {
    width: 1.9rem;
    height: 1.9rem;
    flex: 0 0 auto;
  }

  .app-bar h1 {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 650;
    line-height: 1;
    letter-spacing: -0.02em;
    white-space: nowrap;
  }

  .mode-tabs {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 999px;
    background: var(--surface-muted);
  }

  .mode-tabs button {
    position: relative;
    min-height: 2.2rem;
    padding: 0 1rem;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .mode-tabs button.active {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 3px rgba(15, 17, 21, 0.12);
  }

  /* Indigo: uploads running. Green: saved files that can leave the phone. */
  .tab-badge {
    margin-left: 0.3rem;
    padding: 0.05rem 0.4rem;
    border-radius: 999px;
    background: var(--primary);
    color: var(--on-primary);
    font-size: 0.72rem;
  }

  .tab-badge.warm {
    background: var(--success);
    color: var(--surface);
  }

  .shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.85rem;
    padding: 0.85rem 1rem 1.75rem;
  }

  .hidden-input {
    display: none;
  }

  @media (min-width: 720px) {
    .app-bar {
      padding: calc(1rem + env(safe-area-inset-top, 0px)) 1.5rem 0.8rem;
    }

    .shell {
      padding: 1rem 1.5rem 2.6rem;
    }
  }
</style>
