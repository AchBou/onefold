<script lang="ts">
  import "$lib/styles/theme.css";
  import "$lib/styles/controls.css";
  import PairingView from "$lib/components/PairingView.svelte";
  import UploaderApp from "$lib/components/UploaderApp.svelte";
  import { deviceSession } from "$lib/vault/deviceSession.svelte.js";

  // The app's front door. A PC must be paired with the vault before it can upload:
  //
  //   not paired  ->  PairingView  (type the passphrase once)
  //   paired      ->  UploaderApp  (folder watching, uploads, Watch tab)
  //
  // If the vault later stops accepting this PC's token (it was removed from another PC),
  // vaultApi.js forgets the pairing and this page shows the pairing screen again.
</script>

{#if deviceSession.token}
  <UploaderApp />
{:else}
  <PairingView />
{/if}
