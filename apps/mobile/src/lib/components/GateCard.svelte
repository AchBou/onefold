<script>
  import { asset } from '$app/paths';

  // The card both setup screens use (VaultAddressGate, then ReadAccessGate): a small label, a
  // title, a short line, then the form fields given as children. The fields' look (labels,
  // inputs, the button, an error line, a hint) is set here once, so the two screens match.

  /**
   * @type {{
   *   eyebrow: string,
   *   title: string,
   *   copy: string,
   *   onSubmit: () => void,
   *   children: import('svelte').Snippet,
   *   footer?: import('svelte').Snippet
   * }}
   */
  let { eyebrow, title, copy, onSubmit, children, footer } = $props();

  function submit(event) {
    event.preventDefault();
    onSubmit();
  }
</script>

<section class="gate-shell">
  <div class="gate-card">
    <img class="logo" src={asset('/brand/onefold.svg')} alt="" width="52" height="52" />
    <p class="eyebrow">{eyebrow}</p>
    <h1>{title}</h1>
    <p class="copy">{copy}</p>

    <form class="gate-form" onsubmit={submit}>
      {@render children()}
    </form>

    {#if footer}
      <div class="gate-footer">{@render footer()}</div>
    {/if}
  </div>
</section>

<style>
  .gate-shell {
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: 1.25rem;
    background: var(--bg);
  }

  .gate-card {
    width: min(26rem, 100%);
    display: grid;
    gap: 0.85rem;
    padding: 1.4rem 1.25rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
  }

  .logo {
    width: 3.25rem;
    height: 3.25rem;
  }

  .eyebrow {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.78rem;
    font-weight: 600;
  }

  h1 {
    margin: 0;
    font-size: 1.6rem;
    font-weight: 650;
    line-height: 1.15;
    letter-spacing: -0.02em;
  }

  .copy {
    margin: 0;
    color: var(--text-muted);
    line-height: 1.45;
  }

  .gate-form {
    display: grid;
    gap: 0.8rem;
  }

  /* ---- The fields, given as children ---- */

  .gate-form :global(.field) {
    display: grid;
    gap: 0.4rem;
    font-size: 0.88rem;
    font-weight: 600;
  }

  .gate-form :global(.field input) {
    width: 100%;
    min-height: 3rem;
    padding: 0.75rem 0.9rem;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    background: var(--surface-muted);
    color: var(--text);
    font: inherit;
    font-weight: 400;
  }

  .gate-form :global(.field input:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }

  .gate-form :global(.hint) {
    color: var(--text-muted);
    font-size: 0.8rem;
    font-weight: 400;
    line-height: 1.4;
  }

  .gate-form :global(.error) {
    margin: 0;
    padding: 0.55rem 0.7rem;
    border-radius: var(--radius-sm);
    background: var(--danger-bg);
    color: var(--danger);
    font-size: 0.86rem;
    line-height: 1.35;
  }

  .gate-form :global(.submit) {
    min-height: 3rem;
    padding: 0.75rem 1rem;
    border: 0;
    border-radius: 999px;
    background: var(--primary);
    color: var(--on-primary);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .gate-form :global(.submit:disabled) {
    cursor: default;
    opacity: 0.55;
  }

  /* ---- The line under the form ---- */

  .gate-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding-top: 0.8rem;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 0.84rem;
  }

  .gate-footer :global(strong) {
    color: var(--text);
  }

  .gate-footer :global(.link-button) {
    min-height: 2.2rem;
    padding: 0 0.85rem;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
</style>
