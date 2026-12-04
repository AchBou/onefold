<script lang="ts">
  import { savePairing } from "$lib/vault/deviceSession.svelte.js";
  import { forgetVaultAddress, vaultHost } from "$lib/vault/vaultAddress.svelte.js";
  import { pairDevice, VaultApiError } from "$lib/vault/vaultApi.js";
  import SetupCard from "./SetupCard.svelte";

  // The second screen on a new PC: connect it to the vault chosen on the first one.
  //
  // The person types the vault passphrase once. The vault answers with a token for this PC
  // only, which the app keeps (deviceSession.svelte.js). The passphrase itself is not saved.

  let deviceName = $state("My PC");
  let passphrase = $state("");
  let isPairing = $state(false);
  let errorMessage = $state("");

  const canSubmit = $derived(deviceName.trim().length > 0 && passphrase.length > 0 && !isPairing);

  /** Turns a failed pairing into a sentence the person can act on. */
  function describeError(error: unknown): string {
    if (error instanceof VaultApiError) {
      if (error.status === 401) return "That passphrase is not right.";
      if (error.status === 429) return "Too many wrong tries. Wait an hour and try again.";
      if (error.status === 400) return error.message;
    }
    return "Could not reach the vault. Check the connection and try again.";
  }

  async function handleSubmit(): Promise<void> {
    if (!canSubmit) return;

    isPairing = true;
    errorMessage = "";
    try {
      const { token, device } = await pairDevice(passphrase, deviceName.trim());
      // Saving the pairing switches the app to the uploader (see routes/+page.svelte).
      savePairing(token, device);
    } catch (error) {
      console.error("Pairing failed", error);
      errorMessage = describeError(error);
    } finally {
      passphrase = "";
      isPairing = false;
    }
  }
</script>

<SetupCard
  title="Connect this PC to your vault"
  intro="Type your vault passphrase once. This PC gets its own access, which you can remove later from any paired PC."
  onSubmit={handleSubmit}
>
  <p class="vault">
    Vault: <strong>{vaultHost()}</strong>
    <button type="button" class="link-button" onclick={forgetVaultAddress}>Change</button>
  </p>

  <label>
    <span>Name for this PC</span>
    <input bind:value={deviceName} maxlength="60" autocomplete="off" required />
  </label>

  <label>
    <span>Vault passphrase</span>
    <!-- svelte-ignore a11y_autofocus -->
    <input type="password" bind:value={passphrase} autocomplete="current-password" autofocus required />
  </label>

  {#if errorMessage}
    <p class="error" role="alert">{errorMessage}</p>
  {/if}

  <button type="submit" disabled={!canSubmit}>
    {isPairing ? "Connecting…" : "Connect"}
  </button>
</SetupCard>

<style>
  .vault {
    margin: 0;
    text-align: center;
    font-size: 0.9rem;
  }
</style>
