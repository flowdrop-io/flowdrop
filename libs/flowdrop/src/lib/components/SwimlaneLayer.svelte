<!--
  @component
  The drawn lanes of a workflow (`metadata.swimlanes`), behind everything else on
  the canvas. When a set's names are out of view while part of it is not, they
  show as small tags at the edge of the view, in front.

  Also settles, once per load, which lane each card is on, as soon as the cards
  are measured.

  Render it inside `<SvelteFlow>`.

  **Use it for** showing who or what a part of a workflow belongs to.
  **Not for** editing lanes, or for anything a run reads.
-->

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { useNodesInitialized, useStore, ViewportPortal } from '@xyflow/svelte';
  import SwimlaneDrawing from './SwimlaneDrawing.svelte';
  import type { Workflow } from '../types/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { ownNodes, readSwimlanes } from '../utils/swimlanes/read.js';
  import { canvasCardSizes } from '../helpers/laneSizes.js';
  import { swimlaneTags, TAG_HEIGHT } from '../utils/swimlanes/tags.js';
  import { m } from '../messages/index.js';

  interface Props {
    workflow: Workflow;
    /** How far the toolbox reaches in from the canvas's left edge (px). */
    leftInset?: () => number;
    /** How far the controls at the top of the canvas reach down (px). */
    topInset?: number;
  }

  const { workflow, leftInset, topInset = 0 }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const initialized = useNodesInitialized();
  const msg = $derived(m().swimlanes);

  /** Each listed node once, and only nodes there are, so the counts are true. */
  const sets = $derived.by(() => {
    const ids = new Set(workflow.nodes.map((node) => node.id));
    return [...ownNodes(readSwimlanes(workflow), (id) => ids.has(id))];
  });

  let said = $state('');

  /** Say something that happened to a screen reader. */
  export function say(text: string): void {
    // Emptied first, so the same words are said again.
    said = '';
    void tick().then(() => (said = text));
  }

  /** The load whose cards were already put on their lanes. */
  let adopted: number | undefined;

  $effect(() => {
    // Read first: a new load of the same workflow shows as a new object only.
    const { nodes } = workflow;
    const load = fd.workflow.loadGeneration;
    const measure = fd.measureNode;
    // A locked store refuses; it is tried again when the lock goes.
    if (load === adopted || !initialized.current || !measure || fd.workflow.locked) return;
    // Cards of the workflow that was here before may still count as measured.
    if (!nodes.every((node) => flow.nodeLookup.get(node.id)?.measured.width)) return;
    adopted = load;
    untrack(() => fd.workflow.adoptSwimlanes({ sizeOf: canvasCardSizes(fd, nodes) }));
  });

  /** The bottom edge is left to the zoom controls. */
  const BOTTOM_INSET = 56;
  const GAP = 8;

  /** Which names of each set are out of view, and where their tags go. */
  const spots = $derived.by(() => {
    const { x, y, zoom } = flow.viewport;
    const view = { x, y, zoom, width: flow.width, height: flow.height };
    const inset = {
      left: (leftInset?.() ?? 0) + GAP,
      top: topInset + GAP,
      bottom: BOTTOM_INSET
    };
    return new Map(sets.map(([setId, set]) => [setId, swimlaneTags(set, view, inset)]));
  });

  const tags = $derived(
    sets.flatMap(([setId, set]) => {
      const { title, lanes } = spots.get(setId)!;
      const named = set.lanes.flatMap((lane) => {
        const spot = lanes.get(lane.id);
        return spot
          ? [{ key: `${setId} ${lane.id}`, text: lane.label, title: false, ...spot }]
          : [];
      });
      return title
        ? [{ key: setId, text: set.label || msg.unnamed, title: true, ...title }, ...named]
        : named;
    })
  );
</script>

{#each sets as [setId, set] (setId)}
  <SwimlaneDrawing {set} tagged={spots.get(setId)} />
{/each}

<div class="fd-swimlane-said" role="status" aria-live="polite">{said}</div>

{#if tags.length > 0}
  <ViewportPortal target="front">
    <!-- The names are read out from the drawing. -->
    <div aria-hidden="true">
      {#each tags as tag (tag.key)}
        <div
          class="fd-swimlane-tag"
          class:fd-swimlane-tag--title={tag.title}
          style:left="{(tag.x - flow.viewport.x) / flow.viewport.zoom}px"
          style:top="{(tag.y - flow.viewport.y) / flow.viewport.zoom}px"
          style:max-width="{tag.maxWidth}px"
          style:height="{TAG_HEIGHT}px"
          style:transform="scale({1 / flow.viewport.zoom})"
          data-testid="swimlane-tag"
        >
          {tag.text}
        </div>
      {/each}
    </div>
  </ViewportPortal>
{/if}

<style>
  /* Said, not seen. */
  .fd-swimlane-said {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .fd-swimlane-tag {
    position: absolute;
    box-sizing: border-box;
    transform-origin: 0 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    pointer-events: none;
    padding: 0 var(--fd-space-xs);
    background-color: var(--fd-card);
    border: 1px solid color-mix(in srgb, var(--fd-muted-foreground) 75%, var(--fd-canvas-bg));
    border-radius: var(--fd-radius-sm);
    color: var(--fd-foreground);
    font-size: var(--fd-text-xs);
    font-weight: 600;
    line-height: 20px;
  }

  .fd-swimlane-tag--title {
    background-color: color-mix(in srgb, var(--fd-foreground) 9%, var(--fd-card));
  }
</style>
