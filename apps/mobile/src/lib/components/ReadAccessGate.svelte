<script>
  // The unlock screen: one passphrase field and a button, and under it which vault this phone
  // uses, with a Change button that goes back to the vault address screen.
  import GateCard from './GateCard.svelte';

  /**
   * @type {{
   *   code: string,
   *   busy?: boolean,
   *   error?: string,
   *   vaultHost: string,
   *   onSubmit: () => void,
   *   onChangeVault: () => void
   * }}
   */
  let {
    code = $bindable(''),
    busy = false,
    error = '',
    vaultHost,
    onSubmit,
    onChangeVault
  } = $props();
</script>

<GateCard
  eyebrow="Private Access"
  title="Unlock Onefold"
  copy="Enter the shared access code before browsing or opening saved media on this device."
  {onSubmit}
>
  <label class="field">
    <span>Access code</span>
    <input
      bind:value={code}
      autocomplete="one-time-code"
      inputmode="text"
      autocapitalize="none"
      spellcheck="false"
      placeholder="Enter code"
      disabled={busy}
    />
  </label>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <button class="submit" type="submit" disabled={busy || code.trim().length === 0}>
    {busy ? 'Checking...' : 'Unlock'}
  </button>

  {#snippet footer()}
    <span>Vault: <strong>{vaultHost}</strong></span>
    <button class="link-button" type="button" disabled={busy} onclick={onChangeVault}>Change</button>
  {/snippet}
</GateCard>
