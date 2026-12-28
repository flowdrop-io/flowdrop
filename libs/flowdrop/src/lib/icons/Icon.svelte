<!--
  The icon of every library component, in place of the one of '@iconify/svelte'. It brings
  all icons the library names, also for the components of `/ui` on the same page. Those use
  ControlIcon.svelte, where the options are explained.
-->
<script module lang="ts">
  import { bundledIcons } from './bundledIcons.js';
  import { addLibraryIcons } from './registry.svelte.js';

  // Here and not in a file of its own: bundlers drop an import that is only a side effect.
  addLibraryIcons(bundledIcons);
</script>

<script lang="ts">
  import type { IconProps } from '@iconify/svelte';
  import type { SvelteHTMLElements } from 'svelte/elements';
  import ControlIcon from './ControlIcon.svelte';

  const props: SvelteHTMLElements['svg'] & IconProps & { replaceable?: boolean } = $props();
</script>

<ControlIcon {...props} />
