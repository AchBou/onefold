<script lang="ts">
  // One dismissible line of feedback: red for errors, green for things that went well.

  let {
    message,
    kind,
    onDismiss
  }: {
    message: string;
    kind: 'error' | 'notice';
    onDismiss: () => void;
  } = $props();
</script>

{#if message}
  <div class="banner {kind}" role={kind === 'error' ? 'alert' : 'status'}>
    <p>{message}</p>
    <button onclick={onDismiss} aria-label="Dismiss">×</button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.5rem 0.85rem;
    border-radius: 8px;
    font-size: 0.88rem;
  }

  .error {
    background: var(--danger-bg);
    color: var(--danger);
  }

  .notice {
    background: var(--success-bg);
    color: var(--success-text);
  }

  p {
    margin: 0;
    flex: 1;
  }

  button {
    padding: 0 0.25rem;
    border: none;
    background: none;
    color: inherit;
    font-size: 1.3rem;
    line-height: 1;
    cursor: pointer;
  }
</style>
