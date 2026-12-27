<!--
  The icon of every library component, in place of the one of '@iconify/svelte':
  it brings the bundled icons with it and obeys setIconFetching().
-->
<script lang="ts">
  import IconifyIcon, { type IconProps } from '@iconify/svelte';
  import type { SvelteHTMLElements } from 'svelte/elements';
  import { canShowIcon, iconRevision } from './registry.svelte.js';

  let props: SvelteHTMLElements['svg'] & IconProps = $props();
</script>

<!-- Iconify does not look again for a name it asked for, so registering draws it anew. -->
{#key iconRevision()}
  {#if typeof props.icon !== 'string' || canShowIcon(props.icon)}
    <IconifyIcon {...props} />
  {/if}
{/key}
