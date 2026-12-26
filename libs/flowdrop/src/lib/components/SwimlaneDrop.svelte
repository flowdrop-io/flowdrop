<!--
  @component
  What a card drag shows about the lanes: the lane that would take the cards lit,
  a dashed outline where the lead card came from, and the words at the pointer.
  Render it inside `<SvelteFlow>`.
-->

<script lang="ts">
  import { ViewportPortal } from '@xyflow/svelte';
  import type { Box } from '../layout/arrange.js';
  import type { DropHint } from '../utils/swimlanes/hint.js';
  import NodeTip from './nodes/NodeTip.svelte';

  interface Props {
    /** Where the lead card was. */
    from: Box;
    hint: DropHint | null;
    /** The pointer, on screen. */
    pointer: { x: number; y: number };
  }

  const { from, hint, pointer }: Props = $props();
</script>

<ViewportPortal target="back" style="z-index: -1">
  {#if hint?.lane}
    <div
      class="fd-swimlane-lit"
      style:left="{hint.lane.left}px"
      style:top="{hint.lane.top}px"
      style:width="{hint.lane.right - hint.lane.left}px"
      style:height="{hint.lane.bottom - hint.lane.top}px"
      data-testid="swimlane-lit"
    ></div>
  {/if}
  <div
    class="fd-swimlane-from"
    style:left="{from.left}px"
    style:top="{from.top}px"
    style:width="{from.right - from.left}px"
    style:height="{from.bottom - from.top}px"
    data-testid="swimlane-from"
  ></div>
</ViewportPortal>

{#if hint}
  <NodeTip
    anchor={new DOMRect(pointer.x + 14, pointer.y + 6, 0, 0)}
    variant="hint"
    title={hint.text}
  />
{/if}

<style>
  .fd-swimlane-lit,
  .fd-swimlane-from {
    position: absolute;
    box-sizing: border-box;
    pointer-events: none;
  }

  .fd-swimlane-lit {
    /* Quieter than the cards: about as strong as the title bar. */
    background-color: var(--fd-swimlane-lit-bg);
    border: 1px solid var(--fd-swimlane-lit-border);
    border-radius: var(--fd-radius-sm);
  }

  .fd-swimlane-from {
    border: var(--fd-swimlane-from-width) dashed var(--fd-swimlane-from-color);
    border-radius: var(--fd-swimlane-from-radius);
  }

  @media (forced-colors: active) {
    .fd-swimlane-lit {
      border-color: Highlight;
    }
  }
</style>
