<!-- Provides to an instance the way App and WorkflowEditor do. -->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { defaultMessages, mergeMessages } from '$lib/messages/index.js';
  import type { FlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';

  const { fd, name }: { fd: FlowDropInstance; name: string } = $props();

  untrack(() => {
    const save = name;
    onDestroy(fd.provideMessages(() => mergeMessages(defaultMessages, { common: { save } })));
    onDestroy(fd.provideWorkflowInterface(() => false));
  });
</script>
