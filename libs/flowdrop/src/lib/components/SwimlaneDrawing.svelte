<!--
  @component
  One set of drawn lanes: a title bar and a row per lane with its name at the
  left, behind buses, wires and cards. The surface never takes the pointer.

  With `edit` it also has the things to take hold of: the title bar, the name
  strips, the lower edge of each lane, the right edge and "+ Lane". It only
  reports them; `SwimlaneLayer` acts. The title and the names are tab stops.

  **Use it for** nothing by itself; `SwimlaneLayer` renders one per set, in the
  viewport layer behind the canvas.
  **Not for** keeping state or saving: that is `SwimlaneLayer`.
-->

<script lang="ts" module>
  import type { LaneGrab } from '../utils/swimlanes/gesture.js';

  export interface LaneEditing {
    /** Whether the pointer has things to take hold of; the keys work without. */
    grips: boolean;
    /** Whether the pointer is over the set, so it offers a new lane. */
    hovered: boolean;
    /** The part being dragged. */
    held: LaneGrab | null;
    /** A move onto another set. */
    refused: boolean;
    /** The part whose name is being typed (see `partKey`). */
    renaming: string | null;
    onpress: (event: PointerEvent, grab: LaneGrab) => void;
    onkey: (event: KeyboardEvent, grab: LaneGrab) => void;
    onmenu: (event: MouseEvent, grab: LaneGrab) => void;
    onrename: (grab: LaneGrab) => void;
    onfocus: (event: FocusEvent, grab: LaneGrab) => void;
    onadd: () => void;
    onaddfocus: (event: FocusEvent) => void;
    /** The set was the last one touched, so a finger is offered a new lane. */
    touched: boolean;
  }

  /** How a title or a name is found in the page. */
  export const partKey = (setId: string, laneId?: string) =>
    laneId === undefined ? setId : `${setId}/${laneId}`;
</script>

<script lang="ts">
  import { getNodeWords } from '$lib/utils/nodeWords.js';
  import { useStore } from '@xyflow/svelte';
  import Icon from '../icons/Icon.svelte';
  import type { WorkflowNode, WorkflowSwimlanes } from '../types/index.js';
  import type { SetTags } from '../utils/swimlanes/tags.js';
  import { LANE_STRIP, LANE_TITLE, swimlanesBox } from '../utils/swimlanes/geometry.js';
  import { m } from '../messages/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import Button from './primitives/Button.svelte';

  interface Props {
    setId: string;
    set: WorkflowSwimlanes;
    edit?: LaneEditing;
    /** Names shown as tags at the edge of the view: not drawn here as well. */
    tagged?: SetTags;
  }

  const { setId, set, edit, tagged }: Props = $props();

  const msg = $derived(m().swimlanes);
  const box = $derived(swimlanesBox(set));
  const title = $derived(set.label || msg.unnamed);
  /** A group box: one lane with no name of its own. */
  const group = $derived(set.lanes.length === 1 && !set.lanes[0].label);

  const fd = getInstance();
  const words = getNodeWords(fd);
  const flow = useStore();
  const keysId = $derived(`fd-lanes-keys-${fd.id}-${setId}`);
  /** Where each lane ends, from the top of the set. */
  const ends = $derived(
    set.lanes.map((_, i) =>
      set.lanes.slice(0, i + 1).reduce((sum, lane) => sum + lane.size, LANE_TITLE)
    )
  );

  /** What a lane holds, counted by kind; its ids can name nodes that are gone. */
  const inWords = (ids: readonly string[]) =>
    words.count(flow.nodes.filter((n) => ids.includes(n.id)) as WorkflowNode[]);

  const holds = (kind: LaneGrab['kind'], laneId?: string) =>
    edit?.held?.kind === kind && (!('laneId' in edit.held) || edit.held.laneId === laneId);

  /** Air above and below "+ Lane" in the title bar, at the least, in flow px. */
  const ADD_MARGIN = 4;
  let addWidth = $state(0);
  let addHeight = $state(0);
  /** "+ Lane" keeps its size on screen until it would be taller than the bar. */
  const addScale = $derived(
    Math.min(1 / flow.viewport.zoom, (LANE_TITLE - 2 * ADD_MARGIN) / (addHeight || 1))
  );

  /** Line height of a lane name and the air above and below the lines, in flow px. */
  const LINE = 20;
  const AIR = 16;
  const lines = (size: number) => Math.max(1, Math.floor((size - AIR) / LINE));
</script>

<div
  class="fd-swimlanes"
  class:fd-swimlanes--refused={edit?.refused}
  class:fd-swimlanes--hovered={edit?.hovered}
  class:fd-swimlanes--touched={edit?.touched}
  role="group"
  aria-label={title}
  style:left="{box.left}px"
  style:top="{box.top}px"
  style:width="{set.length}px"
  style:height="{box.bottom - box.top}px"
  style:--fd-swimlane-strip="{LANE_STRIP}px"
  style:--fd-swimlane-px="{1 / flow.viewport.zoom}px"
  style:--fd-swimlane-scale={1 / flow.viewport.zoom}
  style:--fd-swimlane-add-scale={addScale}
  style:--fd-swimlane-add-width="{addWidth * addScale}px"
  data-testid="swimlanes"
  data-set={setId}
>
  <div
    class="fd-swimlanes__title"
    class:fd-swimlanes__title--tagged={tagged?.title}
    style:height="{LANE_TITLE}px"
  >
    <!-- With a button over it that says the same, the text is for the eye only. -->
    <span
      class="fd-swimlanes__text"
      class:fd-swimlanes__hidden={edit?.renaming === setId}
      aria-hidden={edit ? true : undefined}
    >
      {title}
    </span>
    {#if edit}
      {@const grab = { kind: 'title', setId } as const}
      <div
        class="fd-swimlanes__part fd-swimlanes__part--title nodrag nopan"
        class:fd-swimlanes__part--grips={edit.grips}
        class:fd-swimlanes__part--held={holds('title')}
        role="button"
        tabindex="0"
        aria-label={msg.setLabel({ name: title })}
        aria-describedby="{keysId}-set"
        aria-haspopup="menu"
        data-lane-part={partKey(setId)}
        onpointerdown={(event) => edit.onpress(event, grab)}
        onkeydown={(event) => edit.onkey(event, grab)}
        oncontextmenu={(event) => edit.onmenu(event, grab)}
        ondblclick={() => edit.onrename(grab)}
        onfocus={(event) => edit.onfocus(event, grab)}
      ></div>
    {/if}
  </div>
  {#each set.lanes as lane, i (lane.id)}
    <div
      class="fd-swimlanes__lane"
      class:fd-swimlanes__lane--last={i === set.lanes.length - 1}
      class:fd-swimlanes__lane--group={group}
      role="group"
      aria-label={msg.lane({
        name: lane.label || msg.unnamedLane,
        count: lane.nodes.length,
        what: inWords(lane.nodes)
      })}
      style:height="{lane.size}px"
      data-testid="swimlane"
    >
      {#if lane.label}
        <span
          class="fd-swimlanes__name"
          class:fd-swimlanes__hidden={edit?.renaming === partKey(setId, lane.id)}
          class:fd-swimlanes__name--tagged={tagged?.lanes.has(lane.id)}
          style:-webkit-line-clamp={lines(lane.size)}
          aria-hidden={edit ? true : undefined}
        >
          {lane.label}
        </span>
      {/if}
      {#if edit}
        {@const grab = { kind: 'name', setId, laneId: lane.id } as const}
        <div
          class="fd-swimlanes__part fd-swimlanes__part--name nodrag nopan"
          class:fd-swimlanes__part--grips={edit.grips && !group}
          class:fd-swimlanes__part--held={holds('name', lane.id)}
          role="button"
          tabindex="0"
          aria-label={lane.label || msg.unnamedLane}
          aria-describedby="{keysId}-lane"
          aria-haspopup="menu"
          data-lane-part={partKey(setId, lane.id)}
          onpointerdown={(event) => edit.onpress(event, grab)}
          onkeydown={(event) => edit.onkey(event, grab)}
          oncontextmenu={(event) => edit.onmenu(event, grab)}
          ondblclick={() => edit.onrename(grab)}
          onfocus={(event) => edit.onfocus(event, grab)}
        ></div>
      {/if}
    </div>
  {/each}
  {#if edit}
    <span id="{keysId}-set" hidden>{msg.setKeys}</span>
    <span id="{keysId}-lane" hidden>{msg.laneKeys}</span>
    {#if edit.grips}
      <!-- The edges are for the pointer: the keys size from a name. -->
      <div aria-hidden="true">
        {#each set.lanes as lane, i (lane.id)}
          <div
            class="fd-swimlanes__edge fd-swimlanes__edge--lower nodrag nopan"
            class:fd-swimlanes__edge--held={holds('edge', lane.id)}
            style:top="{ends[i]}px"
            data-testid="swimlane-edge"
            role="presentation"
            onpointerdown={(event) => edit.onpress(event, { kind: 'edge', setId, laneId: lane.id })}
          ></div>
        {/each}
        <div
          class="fd-swimlanes__edge fd-swimlanes__edge--end nodrag nopan"
          class:fd-swimlanes__edge--held={holds('end')}
          data-testid="swimlane-end"
          role="presentation"
          onpointerdown={(event) => edit.onpress(event, { kind: 'end', setId })}
        ></div>
      </div>
    {/if}
    <div
      class="fd-swimlanes__add nodrag nopan"
      style:top="{LANE_TITLE / 2}px"
      bind:offsetWidth={addWidth}
      bind:offsetHeight={addHeight}
      onfocusin={(event) => edit.onaddfocus(event)}
    >
      <Button
        size="sm"
        variant="secondary"
        ariaLabel={msg.addLane}
        title={msg.addLane}
        onclick={() => edit.onadd()}
      >
        {#snippet leadingIcon()}
          <Icon icon="mdi:plus" aria-hidden="true" />
        {/snippet}
        {msg.addButton}
      </Button>
    </div>
  {/if}
</div>

<style>
  .fd-swimlanes {
    /* Never thinner than a pixel on screen. */
    --fd-swimlane-rule: max(1px, var(--fd-swimlane-px));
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
    border-radius: var(--fd-swimlane-radius);
  }

  .fd-swimlanes__title,
  .fd-swimlanes__lane {
    box-sizing: border-box;
    flex: none;
    overflow: hidden;
  }

  .fd-swimlanes__hidden {
    visibility: hidden;
  }

  .fd-swimlanes__title {
    position: relative;
    display: flex;
    align-items: center;
    padding: 0 var(--fd-space-md);
    background-color: var(--fd-swimlane-title-bg);
    border-radius: var(--fd-swimlane-radius) var(--fd-swimlane-radius) 0 0;
    font-size: var(--fd-swimlane-title-size);
    font-weight: 600;
  }

  .fd-swimlanes__title--tagged .fd-swimlanes__text,
  .fd-swimlanes__name--tagged {
    visibility: hidden;
  }

  /* The names lie over what their parts are filled with on hover and while held,
     whatever a theme fills them with. They take no pointer: the part does. */
  .fd-swimlanes__text,
  .fd-swimlanes__name {
    position: relative;
    z-index: 1;
    pointer-events: none;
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
    background-color: var(--fd-swimlane-lane-bg);
    border-top: var(--fd-swimlane-rule) solid var(--fd-swimlane-line);
  }

  .fd-swimlanes__lane:nth-child(odd) {
    background-color: var(--fd-swimlane-lane-alt-bg);
  }

  /* The fills keep inside the rounded corners of the border. */
  .fd-swimlanes__lane--last {
    border-radius: 0 0 var(--fd-swimlane-radius) var(--fd-swimlane-radius);
  }

  /* The edge of the name strip. */
  .fd-swimlanes__lane:not(.fd-swimlanes__lane--group)::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--fd-swimlane-strip);
    border-left: var(--fd-swimlane-rule) solid var(--fd-swimlane-divider);
  }

  .fd-swimlanes__name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
    width: var(--fd-swimlane-strip);
    padding: 0 var(--fd-space-xs) 0 var(--fd-space-md);
    box-sizing: border-box;
    overflow-wrap: anywhere;
    color: var(--fd-swimlane-name-color);
    font-size: var(--fd-swimlane-name-size);
    font-weight: var(--fd-swimlane-name-weight);
    line-height: 20px;
  }

  /* What can be taken hold of. Only these take the pointer. */
  .fd-swimlanes__part {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    border-radius: var(--fd-radius-sm);
    outline: none;
    touch-action: none;
    user-select: none;
  }

  .fd-swimlanes__part--title {
    right: 0;
  }

  .fd-swimlanes__part--name {
    width: var(--fd-swimlane-strip);
  }

  .fd-swimlanes__part--grips {
    pointer-events: auto;
    cursor: grab;
  }

  .fd-swimlanes__part--grips:hover {
    background-color: var(--fd-swimlane-hover-bg);
  }

  .fd-swimlanes__part:focus-visible {
    outline: calc(3 * var(--fd-swimlane-px)) solid var(--fd-ring);
    outline-offset: calc(-3 * var(--fd-swimlane-px));
  }

  .fd-swimlanes__part--held {
    cursor: grabbing;
    background-color: var(--fd-swimlane-held-bg);
  }

  /* 16px on screen at any zoom, over the line it moves. */
  .fd-swimlanes__edge {
    position: absolute;
    z-index: 1;
    pointer-events: auto;
    touch-action: none;
  }

  .fd-swimlanes__edge--lower {
    left: 0;
    right: 0;
    height: calc(16 * var(--fd-swimlane-px));
    transform: translateY(-50%);
    cursor: ns-resize;
  }

  .fd-swimlanes__edge--end {
    top: 0;
    bottom: 0;
    left: 100%;
    width: calc(16 * var(--fd-swimlane-px));
    transform: translateX(-50%);
    cursor: ew-resize;
  }

  /* The grip: a short bar in the middle of the line. */
  .fd-swimlanes__edge::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: calc(40 * var(--fd-swimlane-px));
    height: calc(4 * var(--fd-swimlane-px));
    transform: translate(-50%, -50%);
    border-radius: var(--fd-radius-full);
    background-color: var(--fd-swimlane-highlight);
    opacity: 0;
  }

  .fd-swimlanes__edge--end::after {
    width: calc(4 * var(--fd-swimlane-px));
    height: calc(40 * var(--fd-swimlane-px));
  }

  .fd-swimlanes__edge:hover::after,
  .fd-swimlanes__edge--held::after,
  .fd-swimlanes:has(.fd-swimlanes__part--name:focus-visible) .fd-swimlanes__edge::after {
    opacity: 1;
  }

  /* In the title bar, at its right end, clear of the grip of the set's edge. */
  .fd-swimlanes__add {
    --fd-swimlane-add-right: calc(10 * var(--fd-swimlane-px));
    position: absolute;
    right: var(--fd-swimlane-add-right);
    z-index: 2;
    display: flex;
    white-space: nowrap;
    transform: translateY(-50%) scale(var(--fd-swimlane-add-scale, 1));
    transform-origin: 100% 50%;
    opacity: 0;
  }

  .fd-swimlanes--hovered .fd-swimlanes__add,
  .fd-swimlanes__add:focus-within {
    opacity: 1;
    pointer-events: auto;
  }

  /* At least 24 px on screen to press at, however far out the view is; unseen. */
  .fd-swimlanes__add :global(button) {
    position: relative;
  }

  .fd-swimlanes__add :global(button)::after {
    content: '';
    position: absolute;
    top: 50%;
    right: 0;
    width: 100%;
    height: max(100%, calc(24 * var(--fd-swimlane-px) / var(--fd-swimlane-add-scale)));
    transform: translateY(-50%);
  }

  /* The title gives way only while the button is there. */
  .fd-swimlanes--hovered .fd-swimlanes__title,
  .fd-swimlanes:has(.fd-swimlanes__add:focus-within) .fd-swimlanes__title {
    padding-right: calc(
      var(--fd-swimlane-add-width) + 10 * var(--fd-swimlane-px) + var(--fd-space-xs)
    );
  }

  /* A finger does not hover, so the set touched last offers it. */
  @media (pointer: coarse) {
    .fd-swimlanes--touched .fd-swimlanes__add {
      opacity: 1;
      pointer-events: auto;
    }

    .fd-swimlanes--touched .fd-swimlanes__title {
      padding-right: calc(
        var(--fd-swimlane-add-width) + 10 * var(--fd-swimlane-px) + var(--fd-space-xs)
      );
    }
  }

  /* Far out there are only shapes; the menu of the set still adds a lane. */
  :global([data-fd-zoom='glyph']) .fd-swimlanes__add,
  :global([data-fd-zoom='map']) .fd-swimlanes__add {
    display: none;
  }

  .fd-swimlanes--refused::after {
    border: calc(2 * var(--fd-swimlane-px)) dashed var(--fd-error);
  }

  /* Zoomed out a little the names grow, as the card titles do. */
  :global([data-fd-zoom='outline']) .fd-swimlanes__title {
    font-size: var(--fd-node-zoom-outline-title-size);
  }

  :global([data-fd-zoom='outline']) .fd-swimlanes__name {
    font-size: var(--fd-swimlane-zoom-outline-name-size);
  }

  /* Zoomed far out only the shapes stay, as with the buses; the lines get
     thicker so they are still seen. */
  :global([data-fd-zoom='glyph']) .fd-swimlanes,
  :global([data-fd-zoom='map']) .fd-swimlanes {
    --fd-swimlane-rule: max(3px, var(--fd-swimlane-px));
  }

  :global([data-fd-zoom='glyph']) .fd-swimlanes__text,
  :global([data-fd-zoom='map']) .fd-swimlanes__text,
  :global([data-fd-zoom='glyph']) .fd-swimlanes__name,
  :global([data-fd-zoom='map']) .fd-swimlanes__name {
    visibility: hidden;
  }

  /* Far out, what has the keyboard still shows its name, at its size on screen. */
  :global([data-fd-zoom='glyph'])
    .fd-swimlanes__lane:has(.fd-swimlanes__part--name:focus-visible)
    .fd-swimlanes__name,
  :global([data-fd-zoom='map'])
    .fd-swimlanes__lane:has(.fd-swimlanes__part--name:focus-visible)
    .fd-swimlanes__name,
  :global([data-fd-zoom='glyph'])
    .fd-swimlanes__title:has(.fd-swimlanes__part--title:focus-visible)
    .fd-swimlanes__text,
  :global([data-fd-zoom='map'])
    .fd-swimlanes__title:has(.fd-swimlanes__part--title:focus-visible)
    .fd-swimlanes__text {
    visibility: visible;
    position: relative;
    z-index: 1;
    display: block;
    flex: none;
    width: max-content;
    overflow: visible;
    background-color: var(--fd-card);
    border-radius: var(--fd-radius-sm);
    scale: var(--fd-swimlane-scale);
    transform-origin: 0 50%;
  }

  @media (forced-colors: active) {
    .fd-swimlanes {
      --fd-swimlane-line: CanvasText;
    }

    .fd-swimlanes__part:focus-visible {
      outline-color: Highlight;
    }

    .fd-swimlanes__edge::after {
      background-color: Highlight;
    }
  }
</style>
