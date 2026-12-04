<script lang="ts">
  import { pairDevice, VaultApiError } from "$lib/vault/vaultApi.js";
  import { savePairing } from "$lib/vault/deviceSession.svelte.js";

  // The first screen on a new PC: connect it to the vault.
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

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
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

<main class="pairing">
  <form class="card" onsubmit={handleSubmit}>
    <img class="logo" src="/brand/onefold.svg" alt="" width="72" height="72" />
    <h1>Connect this PC to your vault</h1>
    <p class="intro">Type your vault passphrase once. This PC gets its own access, which you can remove later from any paired PC.</p>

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
  </form>
</main>

<style>
  .pairing {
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

  label {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    font-weight: 600;
  }

  input {
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    background: var(--surface-muted);
    color: var(--text);
    font-size: 0.95rem;
  }

  input:focus {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }

  .error {
    margin: 0;
    padding: 0.5rem 0.7rem;
    border-radius: 8px;
    background: var(--danger-bg);
    color: var(--danger);
  }

  button {
    padding: 0.6rem;
    border: none;
    border-radius: 8px;
    background: var(--primary);
    color: white;
    font-size: 0.95rem;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--primary-hover);
  }

  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
