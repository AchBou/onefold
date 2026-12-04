<script>
  // The very first screen: which vault should this phone use?
  //
  // The person types the address `npm run deploy` printed (or their own domain). The app asks
  // that address whether it is a Onefold vault before saving it; then the unlock screen asks
  // for the passphrase.
  import { checkVault, saveVaultAddress } from '$lib/vault/vaultAddress.svelte.js';
  import { parseVaultAddress } from '$lib/vault/vaultUrl.js';
  import GateCard from './GateCard.svelte';

  let address = $state('');
  let checking = $state(false);
  let error = $state('');

  const canSubmit = $derived(address.trim().length > 0 && !checking);

  async function submit() {
    if (!canSubmit) return;
    error = '';

    const parsed = parseVaultAddress(address);
    if (!parsed.ok) {
      error = parsed.reason;
      return;
    }

    checking = true;
    try {
      const problem = await checkVault(parsed.origin);
      if (problem) {
        error = problem;
        return;
      }
      // Saving the address switches the page to the unlock screen (see routes/+page.svelte).
      saveVaultAddress(parsed.origin);
    } finally {
      checking = false;
    }
  }
</script>

<GateCard
  eyebrow="First Launch"
  title="Which vault?"
  copy="Onefold keeps your photos in a vault you deployed to your own cloud account. Type its address to connect this phone."
  onSubmit={submit}
>
  <label class="field">
    <span>Vault address</span>
    <input
      bind:value={address}
      inputmode="url"
      autocomplete="url"
      autocapitalize="none"
      spellcheck="false"
      placeholder="vault.example.com"
      disabled={checking}
    />
    <span class="hint">The "Your vault" address that <code>npm run deploy</code> printed, e.g. d1234abcd.cloudfront.net</span>
  </label>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <button class="submit" type="submit" disabled={!canSubmit}>
    {checking ? 'Checking...' : 'Continue'}
  </button>
</GateCard>
