<script lang="ts">
  import { checkVault, saveVaultAddress } from "$lib/vault/vaultAddress.svelte.js";
  import { parseVaultAddress } from "$lib/vault/vaultUrl.js";
  import SetupCard from "./SetupCard.svelte";

  // The very first screen: which vault should this PC use?
  //
  // The person pastes the address `npm run deploy` printed (or their own domain). The app
  // asks that address whether it is a Onefold vault before saving it; then the pairing
  // screen asks for the passphrase.

  let address = $state("");
  let isChecking = $state(false);
  let errorMessage = $state("");

  const canSubmit = $derived(address.trim().length > 0 && !isChecking);

  async function handleSubmit(): Promise<void> {
    if (!canSubmit) return;
    errorMessage = "";

    const parsed = parseVaultAddress(address);
    if (!parsed.ok) {
      errorMessage = parsed.reason;
      return;
    }

    isChecking = true;
    try {
      const problem = await checkVault(parsed.origin);
      if (problem) {
        errorMessage = problem;
        return;
      }
      // Saving the address switches the app to the pairing screen (see routes/+page.svelte).
      saveVaultAddress(parsed.origin);
    } finally {
      isChecking = false;
    }
  }
</script>

<SetupCard
  title="Which vault?"
  intro="Onefold keeps your photos in a vault you deployed to your own cloud account. Type its address to connect this PC."
  onSubmit={handleSubmit}
>
  <label>
    <span>Vault address</span>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      bind:value={address}
      placeholder="vault.example.com"
      autocomplete="url"
      spellcheck="false"
      autofocus
      required
    />
    <span class="hint">The "Your vault" address that <code>npm run deploy</code> printed, e.g. d1234abcd.cloudfront.net</span>
  </label>

  {#if errorMessage}
    <p class="error" role="alert">{errorMessage}</p>
  {/if}

  <button type="submit" disabled={!canSubmit}>
    {isChecking ? "Checking…" : "Continue"}
  </button>
</SetupCard>
