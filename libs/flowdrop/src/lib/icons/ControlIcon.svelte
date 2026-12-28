<!--
  The icon of the components in `@flowdrop/flowdrop/ui`: it brings the few icons those draw
  themselves (controlIcons.ts), so that a page with one `Select` does not load all of them.
  Everything else uses Icon.svelte, which is this one with every icon of the library.

  By default the library's own drawing of a name wins, so a host cannot turn a check mark
  of our controls into something else. `replaceable` is for names that come from the host's
  data (node types, categories, tags): there an icon the host registered wins.

  A name that cannot be resolved shows a quiet placeholder: a dashed tile with a dot.
-->
<script module lang="ts">
  import { controlIcons } from './controlIcons.js';
  import { addLibraryIcons } from './registry.svelte.js';

  addLibraryIcons(controlIcons);
</script>

<script lang="ts">
  import IconifyIcon, { loadIcons, type IconProps } from '@iconify/svelte';
  import type { SvelteHTMLElements } from 'svelte/elements';
  import { logger } from '../utils/logger.js';
  import { findIcon, iconFetching } from './registry.svelte.js';
  import { placeholderIcon, reportOnce } from './placeholder.js';

  let {
    icon,
    replaceable = false,
    class: className,
    ...rest
  }: SvelteHTMLElements['svg'] & IconProps & { replaceable?: boolean } = $props();

  const name = $derived(typeof icon === 'string' && icon !== '' ? icon : undefined);
  /** Counts answers of the Iconify API, whose store is not reactive. */
  let answers = $state(0);
  let unknown = $state<string>();

  const found = $derived.by(() => {
    void answers;
    return name === undefined ? undefined : findIcon(name, replaceable);
  });
  const missing = $derived(name !== undefined && !found && (!iconFetching() || unknown === name));

  $effect(() => {
    if (name === undefined || found || missing) return;
    const asked = name;
    return loadIcons([asked], (loaded, _missing, pending) => {
      if (loaded.length > 0) answers += 1;
      // Also for a name that is no icon name at all: Iconify drops it without a word.
      else if (pending.length === 0) unknown = asked;
    });
  });

  $effect(() => {
    if (missing && name && reportOnce(name)) {
      logger.warn(`Icon "${name}" is not available; a placeholder is shown.`);
    }
  });

  const classes = $derived(
    [
      'iconify',
      name?.includes(':') && `iconify--${name.split(':').at(-2)}`,
      missing && 'fd-icon-placeholder',
      className
    ]
      .filter(Boolean)
      .join(' ')
  );
</script>

{#if name === undefined}
  <IconifyIcon {icon} class={className} {...rest} />
{:else if found}
  <IconifyIcon icon={found} class={classes} {...rest} />
{:else if missing}
  <IconifyIcon icon={placeholderIcon} class={classes} data-icon-missing={name} {...rest} />
{/if}
