<script lang="ts">
  import "$lib/styles/theme.css";
  import "$lib/styles/controls.css";
  import PairingView from "$lib/components/setup/PairingView.svelte";
  import VaultAddressView from "$lib/components/setup/VaultAddressView.svelte";
  import UploaderApp from "$lib/components/UploaderApp.svelte";
  import { deviceSession } from "$lib/vault/deviceSession.svelte.js";
  import { vaultAddress } from "$lib/vault/vaultAddress.svelte.js";

  // The app's front door. On a new PC it takes two steps before the uploader:
  //
  //   no vault address  ->  VaultAddressView  (which vault? checked before it is saved)
  //   not paired        ->  PairingView       (type the passphrase once)
  //   paired            ->  UploaderApp       (folder watching, uploads, Watch tab)
  //
  // Both steps are remembered on this PC. If the vault later stops accepting this PC's token
  // (it was removed from another PC), vaultApi.js forgets the pairing and the pairing screen
  // shows again; "Use another vault" in the Devices panel goes back to the first step.
</script>

{#if !vaultAddress.origin}
  <VaultAddressView />
{:else if !deviceSession.token}
  <PairingView />
{:else}
  <UploaderApp />
{/if}
