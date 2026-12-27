<!--
  @component
  The toolbox on the left edge of the canvas, under Edit | Test: Move view,
  Select area, Bus and Lanes. One tool is pressed; the arrow keys move between them.
  On a canvas too low for all of them the rest go under "More".

  **Use it for** choosing what a drag on the canvas does.
  **Not for** actions that run once, such as Tidy up (`CanvasZoomControls`).
-->

<script lang="ts" module>
  /** What a plain drag on the canvas does. `move` is the default. */
  export type CanvasTool = 'move' | 'select' | 'bus' | 'lanes';

  const TOOLS: ReadonlyArray<{ id: CanvasTool; icon: string }> = [
    { id: 'move', icon: 'mdi:hand-back-right-outline' },
    { id: 'select', icon: 'mdi:selection-drag' },
    { id: 'bus', icon: 'mdi:vector-polyline' },
    { id: 'lanes', icon: 'mdi:view-sequential-outline' }
  ];

  /** Height of one tool and of what the surface adds around the tools, in px. */
  const TOOL_SIZE = 34;
  const SURFACE = 8;
</script>

<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import { getMessages } from '../messages/context.js';
  import type { ContextMenuEntry } from '../editor/contextMenu.js';
  import CanvasContextMenu from './CanvasContextMenu.svelte';
  import IconButton from './primitives/IconButton.svelte';
  import Toolbar from './primitives/Toolbar.svelte';

  interface Props {
    tool: CanvasTool;
    onselect: (tool: CanvasTool) => void;
  }

  const { tool, onselect }: Props = $props();

  const getMsgs = getMessages();
  const msg = $derived(getMsgs().toolbox);

  let root: HTMLDivElement | undefined = $state();
  /** Room between the toolbar above and the zoom controls below; 0 until measured. */
  let room = $state(0);

  const shown = $derived.by(() => {
    const fit = Math.floor((room - SURFACE) / TOOL_SIZE);
    // "More" takes a place itself; the first tool always shows.
    return room === 0 || fit >= TOOLS.length ? TOOLS.length : Math.max(1, fit - 1);
  });
  const visible = $derived(TOOLS.slice(0, shown));
  const rest = $derived(TOOLS.slice(shown));
  const inRest = $derived(rest.some((entry) => entry.id === tool));

  /** Roving focus: Tab reaches one button, the last one that had focus. */
  let focused = $state<CanvasTool | 'more' | null>(null);
  const stop = $derived.by(() => {
    const ids: Array<CanvasTool | 'more'> = visible.map((entry) => entry.id);
    if (rest.length > 0) ids.push('more');
    const wanted = focused ?? (inRest ? 'more' : tool);
    return ids.includes(wanted) ? wanted : ids[0];
  });

  let more = $state.raw<{ x: number; y: number; anchor: Element } | null>(null);
  const entries = $derived<ContextMenuEntry[]>(
    rest.map((entry) => ({
      id: entry.id,
      label: msg[entry.id],
      icon: entry.id === tool ? 'mdi:check' : entry.icon,
      run: () => onselect(entry.id)
    }))
  );

  function toggleMore(event: MouseEvent): void {
    const anchor = event.currentTarget as HTMLElement;
    const rect = anchor.getBoundingClientRect();
    more = more ? null : { x: rect.right + 8, y: rect.top, anchor };
  }

  /** How far the toolbox reaches in from the canvas's left edge, in px. */
  export function clearance(): number {
    return root ? root.offsetLeft + root.offsetWidth : 0;
  }
</script>

<div class="fd-toolbox" bind:this={root} bind:clientHeight={room} data-testid="canvas-toolbox">
  <Toolbar orientation="vertical" ariaLabel={msg.label} class="fd-toolbox__tools">
    {#each visible as entry (entry.id)}
      <IconButton
        class="fd-toolbox__tool"
        ariaLabel={msg[entry.id]}
        title={msg[entry.id]}
        active={tool === entry.id}
        tabindex={stop === entry.id ? 0 : -1}
        data-canvas-tool={entry.id}
        onfocus={() => (focused = entry.id)}
        onclick={() => onselect(entry.id)}
      >
        <Icon icon={entry.icon} aria-hidden="true" />
      </IconButton>
    {/each}
    {#if rest.length > 0}
      <IconButton
        class="fd-toolbox__tool {inRest ? 'fd-toolbox__tool--holds' : ''}"
        ariaLabel={msg.more}
        title={msg.more}
        aria-haspopup="menu"
        aria-expanded={more !== null}
        tabindex={stop === 'more' ? 0 : -1}
        data-canvas-tool="more"
        onfocus={() => (focused = 'more')}
        onclick={toggleMore}
      >
        <Icon icon="mdi:dots-horizontal" aria-hidden="true" />
      </IconButton>
    {/if}
  </Toolbar>
</div>

{#if more && rest.length > 0}
  <CanvasContextMenu
    {entries}
    x={more.x}
    y={more.y}
    anchor={more.anchor}
    onselect={(entry) => {
      more = null;
      const picked = rest.find((candidate) => candidate.id === entry.id);
      if (picked) onselect(picked.id);
    }}
    onclose={() => (more = null)}
  />
{/if}

<style>
  /* The whole strip the toolbox may use, so that its height says what fits. */
  .fd-toolbox {
    position: absolute;
    top: var(--fd-canvas-inset);
    /* Above the zoom controls in the bottom-left corner. */
    bottom: calc(2 * var(--fd-canvas-inset) + var(--fd-zoom-button-size));
    /* As CanvasToolbar: clear of an overlaying drawer (inset, set by App). */
    left: calc(var(--fd-canvas-inset) + var(--fd-canvas-toolbar-inset, 0px));
    z-index: 5;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    pointer-events: none;
  }

  /* Under the Edit | Test row, when there is one. */
  :global(.flowdrop-canvas-toolbar) ~ .fd-toolbox {
    top: calc(2 * var(--fd-canvas-inset) + var(--fd-canvas-control));
  }

  .fd-toolbox :global(.fd-toolbox__tools) {
    gap: 2px;
    padding: 3px;
    background-color: var(--fd-card);
    border: 1px solid var(--fd-float-border);
    border-radius: var(--fd-radius-surface);
    box-shadow: var(--fd-elevation-float);
    pointer-events: auto;
  }

  .fd-toolbox :global(.fd-toolbox__tool) {
    width: var(--fd-canvas-control);
    height: var(--fd-canvas-control);
    font-size: var(--fd-text-lg);
  }

  .fd-toolbox :global(.fd-toolbox__tool[aria-pressed='true']),
  .fd-toolbox :global(.fd-toolbox__tool--holds) {
    background-color: var(--fd-toolbox-active-bg);
    color: var(--fd-toolbox-active-fg);
  }

  /* The pressed tool is told by its background alone, which is dropped here. */
  @media (forced-colors: active) {
    .fd-toolbox :global(.fd-toolbox__tool[aria-pressed='true']),
    .fd-toolbox :global(.fd-toolbox__tool--holds) {
      border: 2px solid Highlight;
    }
  }

  /* Narrow: the sidebar overlays the canvas, so start to the right of it. */
  @media (max-width: 768px) {
    .fd-toolbox {
      left: calc(
        var(--fd-canvas-inset) +
          max(var(--fd-canvas-left-offset, 0px), var(--fd-canvas-toolbar-inset, 0px))
      );
    }
  }
</style>
