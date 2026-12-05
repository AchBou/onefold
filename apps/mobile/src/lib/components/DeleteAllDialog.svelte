<script>
  /** @type {{ count: number, onCancel: () => void, onConfirm: () => void }} */
  let { count, onCancel, onConfirm } = $props();
</script>

<div class="dialog-backdrop" role="presentation" onclick={(event) => event.currentTarget === event.target && onCancel()}>
  <dialog open class="confirm-dialog" aria-labelledby="delete-all-title" aria-describedby="delete-all-copy">
    <div class="dialog-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M9.5 12.5l2 2 3.5-4" /></svg>
    </div>
    <p class="eyebrow">Free up space</p>
    <h2 id="delete-all-title">Delete {count} {count === 1 ? 'file' : 'files'} from this phone?</h2>
    <p id="delete-all-copy">They are safe in your vault, checked byte for byte. Only the copies on this phone are deleted.</p>
    <div class="dialog-actions">
      <button class="secondary-button" type="button" onclick={onCancel}>Cancel</button>
      <button class="danger-button" type="button" onclick={onConfirm}>Delete files</button>
    </div>
  </dialog>
</div>

<style>
  .dialog-backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    padding: 1.25rem;
    background: rgba(11, 12, 15, 0.55);
    backdrop-filter: blur(6px);
  }

  .confirm-dialog {
    width: min(100%, 23rem);
    padding: 1.25rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-float);
  }

  .dialog-icon {
    display: grid;
    width: 2.6rem;
    height: 2.6rem;
    place-items: center;
    margin-bottom: 0.9rem;
    border-radius: var(--radius-md);
    background: var(--success-bg);
    color: var(--success);
  }

  .dialog-icon svg {
    width: 1.15rem;
    height: 1.15rem;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.8;
  }

  .confirm-dialog h2 {
    margin: 0.2rem 0 0.5rem;
    font-size: 1.3rem;
    line-height: 1.2;
  }

  .confirm-dialog > p:not(.eyebrow) {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.88rem;
    line-height: 1.5;
  }

  .dialog-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.55rem;
    margin-top: 1.25rem;
  }

  .danger-button {
    min-height: 2.9rem;
    border: 0;
    border-radius: 999px;
    background: var(--danger);
    color: var(--surface);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
</style>
