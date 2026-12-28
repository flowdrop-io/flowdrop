<!-- One provider replaces another in the same update, and the texts in use are on screen. -->
<script lang="ts">
  import type { FlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
  import ProviderChild from './ProviderChild.svelte';

  const { fd }: { fd: FlowDropInstance } = $props();
  let name = $state('first');
  export const swap = () => (name = 'second');
</script>

{#key name}<ProviderChild {fd} {name} />{/key}
<p>{fd.messages().common.save} {fd.workflowInterface}</p>
