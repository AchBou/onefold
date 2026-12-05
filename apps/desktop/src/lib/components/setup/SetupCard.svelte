<script lang="ts">
  // The card both first-launch screens use: the logo, a title, a short line, then the form
  // fields given as children. The fields' look (labels, inputs, the button, an error line)
  // is set here once, so the two screens match.
  import type { Snippet } from "svelte";
  import { asset } from "$app/paths";

  let {
    title,
    intro,
    onSubmit,
    children
  }: {
    title: string;
    intro: string;
    onSubmit: () => void;
    children: Snippet;
  } = $props();

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    onSubmit();
  }
</script>

<main class="setup">
  <form class="card" onsubmit={handleSubmit}>
    <img class="logo" src={asset("/brand/onefold.svg")} alt="" width="72" height="72" />
    <h1>{title}</h1>
    <p class="intro">{intro}</p>
    {@render children()}
  </form>
</main>

<style>
  .setup {
    height: 100vh;
    display: grid;
    place-items: center;
    padding: 1rem;
    box-sizing: border-box;
  }

  .card {
    width: min(420px, 100%);
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    padding: 1.75rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
  }

  .logo {
    align-self: center;
  }

  h1 {
    margin: 0;
    font-size: 1.25rem;
    text-align: center;
  }

  .intro {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
    line-height: 1.45;
  }

  .card :global(label) {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    font-weight: 600;
  }

  .card :global(.hint) {
    font-weight: 400;
    font-size: 0.82rem;
    color: var(--text-muted);
  }

  .card :global(input) {
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    background: var(--surface-muted);
    color: var(--text);
    font-size: 0.95rem;
  }

  .card :global(input:focus) {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }

  .card :global(.error) {
    margin: 0;
    padding: 0.5rem 0.7rem;
    border-radius: 8px;
    background: var(--danger-bg);
    color: var(--danger);
  }

  .card :global(button[type="submit"]) {
    padding: 0.6rem;
    border: none;
    border-radius: 8px;
    background: var(--primary);
    color: var(--on-primary);
    font-size: 0.95rem;
    font-weight: 600;
    cursor: pointer;
  }

  .card :global(button[type="submit"]:hover:not(:disabled)) {
    background: var(--primary-hover);
  }

  .card :global(button[type="submit"]:disabled) {
    opacity: 0.6;
    cursor: default;
  }

  /* A quiet text button, e.g. "Change" next to the vault address. */
  .card :global(.link-button) {
    padding: 0;
    border: none;
    background: none;
    color: var(--primary);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
