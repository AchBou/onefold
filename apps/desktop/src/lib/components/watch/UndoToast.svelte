<script lang="ts">
  // "Deleted from the vault  Undo  ×", above the feed and the viewer.
  import Icon from "./Icon.svelte";

  let { onUndo, onDismiss }: { onUndo: () => void; onDismiss: () => void } = $props();
</script>

<div class="toast" role="status">
  <span>Deleted from the vault</span>
  <button class="toast-undo" onclick={onUndo}>Undo</button>
  <button class="toast-close" onclick={onDismiss} aria-label="Dismiss"><Icon name="close" /></button>
</div>

<style>
  .toast {
    position: fixed;
    top: 1rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 60;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0.4rem 0.35rem 1rem;
    font-size: 0.88rem;
    color: #f9fafb;
    background-color: #171a20;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    animation: toast-in 0.15s ease-out;
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translate(-50%, -6px);
    }
  }

  .toast-undo {
    padding: 0.25rem 0.7rem;
    font-size: 0.85rem;
    font-weight: 600;
    color: #a3adf8;
    background: none;
    border: none;
    box-shadow: none;
  }

  .toast-undo:hover {
    color: #c5cbfa;
    background-color: rgba(255, 255, 255, 0.08);
  }

  .toast-close {
    display: inline-flex;
    padding: 0.25rem;
    color: #9ca3af;
    background: none;
    border: none;
    box-shadow: none;
  }

  .toast-close:hover {
    color: #fff;
    background-color: rgba(255, 255, 255, 0.08);
  }
</style>
