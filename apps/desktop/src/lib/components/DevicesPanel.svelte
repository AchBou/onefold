<script lang="ts">
  import { onMount } from "svelte";
  import { listDevices, revokeDevice } from "$lib/vault/vaultApi.js";
  import type { DeviceListEntry } from "$lib/vault/vaultApi.js";
  import { deviceSession, forgetPairing } from "$lib/vault/deviceSession.svelte.js";
  import { forgetVaultAddress, vaultHost } from "$lib/vault/vaultAddress.svelte.js";

  // A small dialog listing every PC paired with the vault.
  //
  // "Remove" signs that PC out at once. Removing this PC ("Unpair") also forgets the token
  // here, which brings back the pairing screen. "Use another vault" unpairs this PC and goes
  // back to the first screen, where a different vault address can be typed.

  let { onClose }: { onClose: () => void } = $props();

  let devices = $state<DeviceListEntry[]>([]);
  let isLoading = $state(true);
  let errorMessage = $state("");
  let removingId = $state<string | null>(null);

  async function loadDevices(): Promise<void> {
    isLoading = true;
    errorMessage = "";
    try {
      devices = await listDevices();
    } catch (error) {
      console.error("Loading devices failed", error);
      errorMessage = "Could not load the device list.";
    } finally {
      isLoading = false;
    }
  }

  async function removeDevice(device: DeviceListEntry): Promise<void> {
    const question = device.current
      ? "Unpair this PC? You will need the vault passphrase to connect it again."
      : `Remove "${device.name}"? It loses access to the vault at once.`;
    if (!confirm(question)) return;

    removingId = device.deviceId;
    try {
      await revokeDevice(device.deviceId);
      if (device.current) {
        forgetPairing();
        return;
      }
      devices = devices.filter((entry) => entry.deviceId !== device.deviceId);
    } catch (error) {
      console.error("Removing a device failed", error);
      errorMessage = `Could not remove "${device.name}".`;
    } finally {
      removingId = null;
    }
  }

  /**
   * Leaves this vault: signs this PC out of it (if the vault can be reached), then forgets
   * the pairing and the address. Files already uploaded stay in the vault.
   */
  async function useAnotherVault(): Promise<void> {
    const question = `Disconnect this PC from ${vaultHost()}?

` +
      "Everything already uploaded stays in that vault. You can then type another vault's address, " +
      "or this one again with its passphrase.";
    if (!confirm(question)) return;

    const ownId = deviceSession.device?.deviceId;
    if (ownId) {
      try {
        await revokeDevice(ownId);
      } catch (error) {
        // Leave anyway; the old vault's device list can remove this PC later.
        console.warn("Could not sign this PC out of the old vault", error);
      }
    }
    forgetPairing();
    forgetVaultAddress();
  }

  /** "3 Dec 2026" style dates; the time of day does not matter here. */
  function formatDate(value?: string): string {
    if (!value) return "never";
    return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") onClose();
  }

  onMount(loadDevices);
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="backdrop" role="presentation" onclick={onClose}></div>
<div class="panel" role="dialog" aria-modal="true" aria-labelledby="devices-title">
  <header>
    <h2 id="devices-title">Paired devices</h2>
    <button class="close" onclick={onClose} aria-label="Close">×</button>
  </header>

  {#if isLoading}
    <p class="muted">Loading…</p>
  {:else}
    {#if errorMessage}
      <p class="error" role="alert">{errorMessage}</p>
    {/if}

    <ul>
      {#each devices as device (device.deviceId)}
        <li>
          <div class="details">
            <strong>{device.name}{device.current ? " (this PC)" : ""}</strong>
            <span class="muted">Paired {formatDate(device.pairedAt)} · last used {formatDate(device.lastUsedAt)}</span>
          </div>
          <button
            class="remove"
            onclick={() => removeDevice(device)}
            disabled={removingId !== null}
          >
            {removingId === device.deviceId ? "Removing…" : device.current ? "Unpair" : "Remove"}
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  <footer>
    <span class="muted">Vault: {vaultHost()}</span>
    <button class="switch" onclick={useAnotherVault} disabled={removingId !== null}>Use another vault</button>
  </footer>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgb(0 0 0 / 35%);
    z-index: 40;
  }

  .panel {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: min(480px, calc(100vw - 2rem));
    max-height: 70vh;
    overflow: auto;
    padding: 1rem 1.25rem 1.25rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    z-index: 41;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  .close {
    border: none;
    background: none;
    color: var(--text-muted);
    font-size: 1.4rem;
    cursor: pointer;
  }

  ul {
    list-style: none;
    margin: 0.75rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface-muted);
  }

  .details {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .muted {
    color: var(--text-muted);
    font-size: 0.85rem;
  }

  .error {
    margin: 0.5rem 0 0;
    color: var(--danger);
  }

  .remove {
    padding: 0.35rem 0.7rem;
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    background: var(--surface);
    color: var(--danger);
    cursor: pointer;
  }

  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 1rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
  }

  .switch {
    padding: 0.35rem 0.7rem;
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }

  .switch:disabled,
  .remove:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
