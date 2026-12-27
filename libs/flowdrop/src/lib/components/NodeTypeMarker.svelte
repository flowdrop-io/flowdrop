<!--
  @component
  The host's word on a node type ("Deprecated", "Beta") as a small chip.

  Draws nothing for a type without a marker. `detailed` adds the marker's message as text;
  without it the row that holds the chip puts the message in its tooltip (see `typeTooltip`).

  **Use it for** a node type in a list, and in the node's panel.
  **Not for** the state of a run; use `StatusPill`.
-->

<script lang="ts">
  import type { NodeMetadata } from '../types/index.js';
  import { markerOf } from '../utils/nodeOffer.js';
  import Chip from './primitives/Chip.svelte';

  interface Props {
    /** The node type, or anything that carries its marker. */
    type: Pick<NodeMetadata, 'marker'> | undefined;
    /** Show the message beside the chip. */
    detailed?: boolean;
  }

  const { type, detailed = false }: Props = $props();
  const marker = $derived(markerOf(type));
</script>

{#if marker}
  {#if detailed}
    <p class="node-type-marker" data-testid="node-type-marker">
      <Chip size="sm" tone={marker.tone}>{marker.label}</Chip>
      {#if marker.message}<span>{marker.message}</span>{/if}
    </p>
  {:else}
    <Chip size="sm" tone={marker.tone} class="node-type-marker__chip">{marker.label}</Chip>
  {/if}
{/if}

<style>
  .node-type-marker {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--fd-space-2xs) var(--fd-space-xs);
    margin: 0;
    font-size: var(--fd-text-sm);
    color: var(--fd-foreground);
  }

  /* In a row the name gives way, not the marker. */
  :global(.node-type-marker__chip) {
    flex: none;
    max-width: 50%;
    margin-left: auto;
  }
</style>
