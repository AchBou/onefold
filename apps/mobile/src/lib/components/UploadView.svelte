<script>
  import {
    canCancel,
    formatFileSize,
    isDeletableFromPhone,
    isVideoUpload,
    statusText,
    uploadProgress
  } from '$lib/mobile/uploadDisplay.js';

  /**
   * @type {{
   *   items: any[],
   *   activeCount: number,
   *   finishedCount: number,
   *   failedCount: number,
   *   summary: string,
   *   progress: number,
   *   deletableCount: number,
   *   copiedLocalId: string | null,
   *   showQueue: boolean,
   *   onPick: () => void,
   *   onBack: () => void,
   *   onRequestDeleteAll: () => void,
   *   onCopyName: (item: any) => void,
   *   onOpen: (id: string) => void,
   *   onCancel: (localId: string) => void,
   *   onRetry: (localId: string) => void,
   *   onDeleteFromPhone: (localId: string) => void,
   *   onRemove: (localId: string) => void
   * }}
   */
  let {
    items,
    activeCount,
    finishedCount,
    failedCount,
    summary,
    progress,
    deletableCount,
    copiedLocalId,
    showQueue = $bindable(),
    onPick,
    onBack,
    onRequestDeleteAll,
    onCopyName,
    onOpen,
    onCancel,
    onRetry,
    onDeleteFromPhone,
    onRemove
  } = $props();
</script>

<section class="upload-panel">
  <button class="primary-button" type="button" onclick={onPick}>
    Choose files
  </button>
  {#if items.length === 0}
    <p class="upload-copy">Pick photos and videos. Anything already in the vault is skipped, and once a file is saved you can delete it from the phone.</p>
  {/if}
</section>

{#if items.length > 0}
  <section class={`upload-dock ${showQueue ? 'expanded' : ''} ${activeCount > 0 ? 'active' : ''}`}>
    <button class="dock-summary" type="button" onclick={() => showQueue = !showQueue}>
      <span>
        <span class="dock-label">Uploads</span>
        <strong>{summary}</strong>
      </span>
      <span class="dock-progress">{progress}%</span>
    </button>
    <div class="queue-meter" aria-hidden="true">
      <span style={`width: ${progress}%`}></span>
    </div>
    {#if deletableCount > 0}
      <div class="queue-actions">
        <button class="bulk-delete-button" type="button" onclick={onRequestDeleteAll}>
          <span class="bulk-delete-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M9.5 12.5l2 2 3.5-4" /></svg>
          </span>
          <span class="bulk-delete-copy">
            <strong>Free up space</strong>
            <small>Delete the saved files from this phone</small>
          </span>
          <span class="bulk-delete-count">{deletableCount}</span>
        </button>
      </div>
    {/if}

    {#if showQueue}
      <div class="upload-list">
        {#each items as item (item.localId)}
          <article class="upload-card">
            <div class="upload-thumb">
              {#if item.thumbnailUrl}
                <img src={item.thumbnailUrl} alt={`${item.name} thumbnail`} />
              {:else if isVideoUpload(item)}
                <video src={item.previewUrl} muted playsinline preload="metadata"></video>
              {:else}
                <img src={item.previewUrl} alt={item.name} />
              {/if}
            </div>
            <div class="upload-body">
              <div class="upload-line">
                <div class="upload-heading">
                  <button
                    class="upload-name-button"
                    type="button"
                    title={`Copy ${item.name}`}
                    onclick={() => onCopyName(item)}
                  >
                    {item.name}
                  </button>
                  <div class="upload-meta">
                    <span class={`status-badge ${item.status}`}>{statusText(item)}</span>
                    <span>{formatFileSize(item.size)}</span>
                  </div>
                </div>
                {#if copiedLocalId === item.localId}
                  <span class="copy-pill">Copied</span>
                {/if}
              </div>
              <div class="item-meter" aria-label={`${statusText(item)} progress`}>
                <span style={`width: ${uploadProgress(item)}%`}></span>
              </div>

              {#if item.message && item.status !== 'complete' && item.status !== 'duplicate'}
                <p class={`message ${item.status === 'failed' ? 'error-text' : item.status === 'cancelled' ? 'warning' : 'success'}`}>{item.message}</p>
              {/if}

              {#if item.error}
                <p class="message error-text">{item.error}</p>
              {/if}

              <div class="upload-card-actions">
                {#if canCancel(item)}
                  <button class="text-button" type="button" onclick={() => onCancel(item.localId)}>Cancel</button>
                {/if}
                {#if item.status === 'failed' || item.status === 'cancelled'}
                  <button class="text-button strong" type="button" onclick={() => onRetry(item.localId)}>Retry</button>
                {/if}
                {#if item.id && (item.status === 'complete' || item.status === 'duplicate')}
                  <button class="upload-action" type="button" onclick={() => onOpen(item.id)} aria-label={`Open ${item.name}`} title="Open">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4 11 13M20 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4" /></svg>
                  </button>
                {/if}
                {#if isDeletableFromPhone(item)}
                  <button class="upload-action danger" type="button" onclick={() => onDeleteFromPhone(item.localId)} aria-label={`Delete ${item.name} from phone`} title="Delete from phone">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>
                  </button>
                {/if}
                <button class="upload-action" type="button" onclick={() => onRemove(item.localId)} aria-label={`Remove ${item.name} from queue`} title="Remove from queue">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
              </div>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  /* ---- Choose files ---- */

  .upload-panel {
    display: grid;
    gap: 0.85rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  .upload-copy {
    color: var(--text-muted);
    line-height: 1.45;
    font-size: 0.95rem;
  }

  /* ---- The upload list: a summary bar that opens into the rows ---- */

  .upload-dock {
    position: static;
    z-index: 4;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  .upload-dock.active {
    position: sticky;
    top: calc(4.1rem + env(safe-area-inset-top, 0px));
    box-shadow: var(--shadow-float);
  }

  .dock-summary {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    border: 0;
    padding: 0.85rem 0.95rem;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .dock-summary > span:first-child {
    display: grid;
    gap: 0.1rem;
    text-align: left;
  }

  .dock-label {
    color: var(--text-muted);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .dock-progress {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 3rem;
    min-height: 1.9rem;
    border-radius: 999px;
    background: var(--surface-muted);
    font-size: 0.78rem;
    font-weight: 700;
  }

  .queue-meter,
  .item-meter {
    overflow: hidden;
    border-radius: 999px;
    background: var(--surface-muted);
  }

  .queue-meter {
    height: 4px;
    margin: 0 0.95rem 0.8rem;
  }

  .item-meter {
    height: 3px;
    margin-top: 0.45rem;
  }

  .queue-meter span,
  .item-meter span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--primary);
    transition: width 180ms ease-out;
  }

  /* ---- Free up space: saved files can leave the phone ---- */

  .queue-actions {
    padding: 0 0.75rem 0.8rem;
  }

  .bulk-delete-button {
    display: flex;
    width: 100%;
    min-height: 3.2rem;
    align-items: center;
    gap: 0.7rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--success-bg);
    color: var(--success);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: border-color 150ms ease-out;
  }

  .bulk-delete-button:hover,
  .bulk-delete-button:focus-visible {
    border-color: var(--success);
  }

  .bulk-delete-icon {
    display: inline-flex;
    flex: 0 0 auto;
  }

  .bulk-delete-icon svg {
    width: 1.4rem;
    height: 1.4rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .bulk-delete-copy {
    display: grid;
    min-width: 0;
    gap: 0.1rem;
  }

  .bulk-delete-copy strong {
    font-size: 0.9rem;
    font-weight: 700;
  }

  .bulk-delete-copy small {
    overflow: hidden;
    color: var(--text-muted);
    font-size: 0.75rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bulk-delete-count {
    display: inline-flex;
    min-width: 1.8rem;
    min-height: 1.8rem;
    align-items: center;
    justify-content: center;
    margin-left: auto;
    padding: 0 0.45rem;
    border-radius: 999px;
    background: var(--success);
    color: var(--surface);
    font-size: 0.78rem;
    font-weight: 800;
  }

  /* ---- One row per file ---- */

  .upload-list {
    display: grid;
    gap: 0.5rem;
    padding: 0 0.7rem 0.8rem;
  }

  .upload-card {
    display: grid;
    grid-template-columns: 4rem minmax(0, 1fr);
    gap: 0.7rem;
    padding: 0.55rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg);
  }

  .upload-thumb {
    width: 4rem;
    height: 4rem;
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: var(--surface-muted);
  }

  .upload-thumb img,
  .upload-thumb video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .upload-body {
    min-width: 0;
  }

  .upload-line {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .upload-heading {
    display: grid;
    min-width: 0;
    gap: 0.25rem;
  }

  .upload-name-button {
    max-width: 12rem;
    overflow: hidden;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 0.95rem;
    font-weight: 600;
    line-height: 1.2;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .copy-pill {
    flex: 0 0 auto;
    padding: 0.15rem 0.45rem;
    border-radius: 999px;
    background: var(--success-bg);
    color: var(--success);
    font-size: 0.7rem;
    font-weight: 700;
  }

  .upload-meta {
    display: flex;
    align-items: center;
    gap: 0.42rem;
    color: var(--text-muted);
    font-size: 0.72rem;
  }

  /* Status: indigo while working, green once safe, amber or red when it needs you. */
  .status-badge {
    display: inline-flex;
    align-items: center;
    min-height: 1.25rem;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    background: var(--primary-soft);
    color: var(--primary);
    font-size: 0.68rem;
    font-weight: 700;
  }

  .status-badge.complete,
  .status-badge.duplicate {
    background: var(--success-bg);
    color: var(--success);
  }

  .status-badge.cancelled {
    background: var(--warning-bg);
    color: var(--warning);
  }

  .status-badge.failed {
    background: var(--danger-bg);
    color: var(--danger);
  }

  .message {
    margin-top: 0.35rem;
    color: var(--text-muted);
    font-size: 0.8rem;
    line-height: 1.3;
  }

  .success {
    color: var(--success);
  }

  .warning {
    color: var(--warning);
  }

  .error-text {
    color: var(--danger);
  }

  /* ---- Row buttons ---- */

  .upload-card-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.45rem;
  }

  .text-button {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }

  .text-button.strong {
    color: var(--primary);
    font-weight: 700;
  }

  .upload-action {
    display: inline-flex;
    width: 2.15rem;
    height: 2.15rem;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text-muted);
    cursor: pointer;
    transition: color 150ms ease-out, border-color 150ms ease-out;
  }

  .upload-action:hover,
  .upload-action:focus-visible {
    border-color: var(--border-strong);
    color: var(--text);
  }

  .upload-action.danger:hover,
  .upload-action.danger:focus-visible {
    border-color: var(--danger);
    color: var(--danger);
  }

  .upload-action svg {
    width: 1.05rem;
    height: 1.05rem;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.7;
  }

  @media (min-width: 720px) {
    .upload-panel {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: end;
      padding: 1.2rem;
    }

    .upload-copy {
      grid-column: 1 / -1;
    }
  }
</style>
