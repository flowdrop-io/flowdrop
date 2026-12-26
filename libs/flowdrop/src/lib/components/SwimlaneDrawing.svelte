<!--
  @component
  One set of drawn lanes: a title bar and a row per lane with its name at the
  left. A picture only, behind buses, wires and cards, that never takes the
  pointer. Render it in `SwimlaneLayer`.
-->

<script lang="ts">
  import { ViewportPortal } from '@xyflow/svelte';
  import type { WorkflowSwimlanes } from '../types/index.js';
  import type { SetTags } from '../utils/swimlanes/tags.js';
  import { LANE_STRIP, LANE_TITLE, swimlanesBox } from '../utils/swimlanes/geometry.js';
  import { m } from '../messages/index.js';

  interface Props {
    set: WorkflowSwimlanes;
    /** Names shown as tags at the edge of the view: not drawn here as well. */
    tagged?: SetTags;
  }

  const { set, tagged }: Props = $props();

  const msg = $derived(m().swimlanes);
  const box = $derived(swimlanesBox(set));
  const title = $derived(set.label || msg.unnamed);
  /** A group box: one lane with no name of its own. */
  const group = $derived(set.lanes.length === 1 && !set.lanes[0].label);

  /** Line height of a lane name and the air above and below the lines, in flow px. */
  const LINE = 20;
  const AIR = 16;
  const lines = (size: number) => Math.max(1, Math.floor((size - AIR) / LINE));
</script>

<ViewportPortal target="back" style="z-index: -1">
  <div
    class="fd-swimlanes"
    role="group"
    aria-label={title}
    style:left="{box.left}px"
    style:top="{box.top}px"
    style:width="{set.length}px"
    style:height="{box.bottom - box.top}px"
    style:--fd-swimlane-strip="{LANE_STRIP}px"
    data-testid="swimlanes"
  >
    <div
      class="fd-swimlanes__title"
      class:fd-swimlanes__title--tagged={tagged?.title}
      style:height="{LANE_TITLE}px"
    >
      <span class="fd-swimlanes__text">{title}</span>
    </div>
    {#each set.lanes as lane (lane.id)}
      <div
        class="fd-swimlanes__lane"
        class:fd-swimlanes__lane--group={group}
        role="group"
        aria-label={msg.lane({ name: lane.label || msg.unnamedLane, count: lane.nodes.length })}
        style:height="{lane.size}px"
        data-testid="swimlane"
      >
        {#if lane.label}
          <span
            class="fd-swimlanes__name"
            class:fd-swimlanes__name--tagged={tagged?.lanes.has(lane.id)}
            style:-webkit-line-clamp={lines(lane.size)}
          >
            {lane.label}
          </span>
        {/if}
      </div>
    {/each}
  </div>
</ViewportPortal>

<style>
  .fd-swimlanes {
    --fd-swimlane-line: color-mix(in srgb, var(--fd-muted-foreground) 75%, var(--fd-canvas-bg));
    --fd-swimlane-rule: 1px;
    position: absolute;
    display: flex;
    flex-direction: column;
    pointer-events: none;
    color: var(--fd-foreground);
  }

  /* The outer border lies over the rows, so it takes none of their room. */
  .fd-swimlanes::after {
    content: '';
    position: absolute;
    inset: 0;
    border: var(--fd-swimlane-rule) solid var(--fd-swimlane-line);
    border-radius: var(--fd-radius-sm);
  }

  .fd-swimlanes__title,
  .fd-swimlanes__lane {
    box-sizing: border-box;
    flex: none;
    overflow: hidden;
  }

  .fd-swimlanes__title {
    display: flex;
    align-items: center;
    padding: 0 var(--fd-space-md);
    background-color: color-mix(in srgb, var(--fd-foreground) 9%, transparent);
    border-radius: var(--fd-radius-sm) var(--fd-radius-sm) 0 0;
    font-size: var(--fd-text-lg);
    font-weight: 600;
  }

  .fd-swimlanes__title--tagged .fd-swimlanes__text,
  .fd-swimlanes__name--tagged {
    visibility: hidden;
  }

  .fd-swimlanes__text {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .fd-swimlanes__lane {
    position: relative;
    display: flex;
    align-items: center;
    background-color: color-mix(in srgb, var(--fd-foreground) 2%, transparent);
    border-top: var(--fd-swimlane-rule) solid var(--fd-swimlane-line);
  }

  .fd-swimlanes__lane:nth-child(odd) {
    background-color: color-mix(in srgb, var(--fd-foreground) 5%, transparent);
  }

  /* The edge of the name strip. */
  .fd-swimlanes__lane:not(.fd-swimlanes__lane--group)::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--fd-swimlane-strip);
    border-left: var(--fd-swimlane-rule) solid var(--fd-border-strong);
  }

  .fd-swimlanes__name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
    width: var(--fd-swimlane-strip);
    padding: 0 var(--fd-space-xs) 0 var(--fd-space-md);
    box-sizing: border-box;
    overflow-wrap: anywhere;
    font-size: var(--fd-text-md);
    font-weight: 600;
    line-height: 20px;
  }

  /* Zoomed far out only the shapes stay, as with the buses; the lines get
     thicker so they are still seen. */
  :global([data-fd-zoom='glyph']) .fd-swimlanes,
  :global([data-fd-zoom='map']) .fd-swimlanes {
    --fd-swimlane-rule: 3px;
  }

  :global([data-fd-zoom='glyph']) .fd-swimlanes__text,
  :global([data-fd-zoom='map']) .fd-swimlanes__text,
  :global([data-fd-zoom='glyph']) .fd-swimlanes__name,
  :global([data-fd-zoom='map']) .fd-swimlanes__name {
    visibility: hidden;
  }

  @media (forced-colors: active) {
    .fd-swimlanes {
      --fd-swimlane-line: CanvasText;
    }
  }
</style>
