<!--
  @component
  One bus of `BusLayer`: its path, wires, cable, points and names. Wire ends
  come from xyflow's measured handles, the routes from `utils/bus/route.ts`,
  and they are only worked out again when something they depend on changes.
  With `edit` it also has the things to take hold of: the two ends, the straight
  pieces, the points and the name. It only reports them; `BusLayer` acts.

  The name is the bus's one tab stop: it carries the role, the name and the
  description of what is connected. The shapes are hidden from screen readers.

  **Use it for** nothing by itself; `BusLayer` renders one per bus.
  **Not for** keeping selection or saving: that is `BusLayer`.
-->

<script lang="ts" module>
  import type { BusGrab } from '../utils/bus/gesture.js';

  /** What was pressed: the name and a wire also open a menu. */
  export type BusPressed = 'bus' | 'name' | 'wire';

  export interface BusEditing {
    selected: boolean;
    /** Whether the pointer has things to take hold of. */
    grips: boolean;
    /** The name being typed, while renaming. */
    name: string | null;
    onpress: (event: PointerEvent, grab: BusGrab, pressed: BusPressed) => void;
    onmenu: (event: MouseEvent, grab: BusGrab) => void;
    onunpin: (port: string) => void;
    onname: (value: string) => void;
    onsubmit: () => void;
    oncancel: () => void;
  }
</script>

<script lang="ts">
  import { useStore, ViewportPortal, type InternalNode } from '@xyflow/svelte';
  import type { Attachment } from 'svelte/attachments';
  import { on } from 'svelte/events';
  import { ARROW_HALF_WIDTH_PX, ARROW_LENGTH_PX } from '../config/constants.js';
  import { lanePath } from '../layout/lanePath.js';
  import { m } from '../messages/index.js';
  import type { ReshapePart } from '../utils/bus/keyboard.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import type { BusPoint, WorkflowNode } from '../types/index.js';
  import { nearestOnPath, pathThrough } from '../utils/bus/path.js';
  import { routeBus } from '../utils/bus/route.js';
  import {
    busGeometry,
    labelSpot,
    showsLineName,
    type BusCard,
    type BusEnd,
    type BusGeometry,
    type BusScene
  } from '../utils/bus/scene.js';
  import { isEdgeHot } from '../utils/runEdges.js';
  import { nodeCanvasLabel } from '../utils/workflowInterface.js';
  import InterfaceNameInput from './InterfaceNameInput.svelte';
  import NodeTip from './nodes/NodeTip.svelte';
  import Button from './primitives/Button.svelte';

  interface Props {
    scene: BusScene;
    /** The workflow's nodes: where the cards without a wire to this bus stand. */
    nodes: readonly WorkflowNode[];
    edit?: BusEditing;
    /** Something is in hand that the bus can take; `at` is where it would land. */
    offer?: { at: BusPoint | null } | null;
    /** Given where the lines of a cable can be opened. */
    onlines?: (nodeId: string, x: number, y: number) => void;
    /** What is connected to what, for a screen reader. */
    description: string;
    /** The part the arrow keys move, while reshaping. */
    part?: ReshapePart;
    /** The lines being followed: they stay lit and the rest fades. Empty fades all of it. */
    follow?: readonly string[] | null;
    /** The pointer is on a wire that can be followed (its key), or has left it. */
    onpeek?: (key: string | null) => void;
    /** A wire was clicked, to keep following it. */
    onkeep?: (key: string) => void;
  }

  const {
    scene,
    nodes,
    edit,
    offer = null,
    onlines,
    description,
    part,
    follow = null,
    onpeek,
    onkeep
  }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const msg = $derived(m().bus);

  /** Corner radius of a wire, in flow px. */
  const CORNER = 6;
  /** From the middle of a port to the edge of its handle, where a plain wire's arrow ends too. */
  const PORT_REACH = 10;
  /** The plug and the bigger arrow of a cable. */
  const PLUG_REACH = 4;
  const CABLE_ARROW = { length: 14, half: 9 };

  /** xyflow's view of a node. Reading `flow.nodes` follows moves and measuring. */
  function internal(nodeId: string): InternalNode | undefined {
    void flow.nodes;
    return flow.nodeLookup.get(nodeId);
  }

  function size(nodeId: string): { width: number; height: number } | undefined {
    const { width, height } = internal(nodeId)?.measured ?? {};
    return width && height ? { width, height } : undefined;
  }

  function card(nodeId: string): BusCard | undefined {
    const node = internal(nodeId);
    const measured = size(nodeId);
    const bounds = node?.internals.handleBounds;
    if (!node || !measured || !bounds) return undefined;
    const { x, y } = node.internals.positionAbsolute;
    const centres = (handles: typeof bounds.source) =>
      (handles ?? []).map((handle) => ({
        id: handle.id ?? '',
        at: [x + handle.x + handle.width / 2, y + handle.y + handle.height / 2] as BusPoint
      }));
    return { x, y, ...measured, inputs: centres(bounds.target), outputs: centres(bounds.source) };
  }

  // A string, so that a change elsewhere on the canvas ends here: the routes
  // below only run again when this bus's geometry differs.
  const geometry = $derived(JSON.stringify(busGeometry(scene, nodes, card, size)));
  const drawn = $derived.by(() => {
    const { path, ends, obstacles } = JSON.parse(geometry) as BusGeometry;
    const routes = routeBus(path, ends, obstacles);
    const ports = new Map(ends.map((end) => [end.key, end]));
    const spot = labelSpot(
      path,
      [...routes.values()].map(({ at }) => at)
    );
    const points = path.map((point) => point.join()).join(' L ');
    return { path, d: `M ${points}`, spot, routes, ports };
  });

  const pieces = $derived(
    drawn.path.slice(1).map((to, index) => {
      const from = drawn.path[index];
      return { index, d: `M ${from.join()} L ${to.join()}`, vertical: from[0] === to[0] };
    })
  );

  /** The two ends, each with an arrow pointing the way it goes on. */
  const tips = $derived(
    ([0, 1] as const).map((end) => {
      const [at, before] = end
        ? [drawn.path[drawn.path.length - 1], drawn.path[drawn.path.length - 2]]
        : [drawn.path[0], drawn.path[1]];
      const [dx, dy] = [Math.sign(at[0] - before[0]), Math.sign(at[1] - before[1])];
      const arrow = dx
        ? `M ${at[0] - 2 * dx},${at[1] - 4} l ${4 * dx},4 l ${-4 * dx},4`
        : `M ${at[0] - 4},${at[1] - 2 * dy} l 4,${4 * dy} l 4,${-4 * dy}`;
      return { end, at, arrow };
    })
  );

  /** Where the wire of a port (or a node's cable) meets the bus now. */
  export function meets(port: string): BusPoint | undefined {
    return wires.find((wire) => wire.end.for === port)?.at;
  }

  /** Where the name is. */
  export function nameSpot(): BusPoint {
    return drawn.spot;
  }

  /** "Bus Article fields", without saying "Bus Bus 2" for a bus that has no name of its own. */
  const spoken = $derived(
    !scene.label || scene.label === msg.unnamed || scene.label.startsWith(`${msg.unnamed} `)
      ? scene.label || msg.unnamed
      : msg.name({ name: scene.label })
  );
  const describedBy = $derived(`fd-bus-${fd.id}-${scene.id}`);

  function nameOf(nodeId: string): string {
    const node = nodes.find((candidate) => candidate.id === nodeId);
    return node ? nodeCanvasLabel(node) : nodeId;
  }

  /** The least a thing to take hold of measures on screen, however far out the view is. */
  const reach = (size: number): number => Math.max(size, size / flow.viewport.zoom);

  let tip = $state.raw<{ anchor: DOMRect; text: string } | null>(null);
  let tipTimer: ReturnType<typeof setTimeout> | undefined;

  function hideTip(): void {
    clearTimeout(tipTimer);
    tip = null;
  }

  function showTip(element: Element, text: () => string): void {
    hideTip();
    tipTimer = setTimeout(
      () => (tip = { anchor: element.getBoundingClientRect(), text: text() }),
      400
    );
  }

  $effect(() => () => clearTimeout(tipTimer));

  /**
   * Something of the bus to take hold of. Listeners on the element itself, so
   * the canvas's own (pan, zoom on double-click, its menu) never hear of it.
   */
  function handle(
    grab: () => BusGrab,
    pressed: BusPressed = 'bus',
    help?: () => string
  ): Attachment<Element> {
    return (element) => {
      const offs = [
        on(element, 'pointerenter', () => {
          if (help) showTip(element, help);
        }),
        on(element, 'pointerleave', hideTip),
        on(element, 'pointerdown', (event) => {
          if ((event.target as Element).closest('input')) return;
          hideTip();
          edit?.onpress(event as PointerEvent, grab(), pressed);
        }),
        // One finger must not move the view; two go through, to zoom. A drag from
        // a wire does move it.
        on(element, 'touchstart', (event) => {
          if (pressed !== 'wire' && (event as TouchEvent).touches.length === 1) {
            event.stopPropagation();
          }
        }),
        on(element, 'contextmenu', (event) => {
          // With nothing to edit there is no menu of ours, so the browser's stays.
          if (!edit) return;
          event.preventDefault();
          event.stopPropagation();
          hideTip();
          edit.onmenu(event as MouseEvent, grab());
        }),
        on(element, 'dblclick', (event) => {
          event.preventDefault();
          event.stopPropagation();
          const held = grab();
          if (held.kind === 'pin') edit?.onunpin(held.for);
        })
      ];
      return () => offs.forEach((off) => off());
    };
  }

  const nameGrab = (): BusGrab => ({
    kind: 'piece',
    index: nearestOnPath(drawn.path, drawn.spot).index
  });

  function isHot(end: BusEnd): boolean {
    return end.edges.some(({ source, target }) =>
      isEdgeHot(fd.playground.nodeStatusFor(source), fd.playground.nodeStatusFor(target))
    );
  }

  const wires = $derived(
    scene.ends.flatMap((end) => {
      const route = drawn.routes.get(end.key);
      const port = drawn.ports.get(end.key);
      if (!route || !port) return [];
      const cable = end.kind === 'plug';
      const arrow = cable ? CABLE_ARROW : { length: ARROW_LENGTH_PX, half: ARROW_HALF_WIDTH_PX };
      const tip = port.port[0] - (cable ? PLUG_REACH : PORT_REACH);
      // Drawn the way the data runs, as a plain wire is: an input's wire ends in its arrow.
      const into = end.kind !== 'line';
      const drawnPath = into
        ? lanePath([...route.points].reverse(), CORNER, port.port[0] - tip + arrow.length)
        : lanePath(route.points, CORNER, 0);
      return [
        {
          end,
          lit: !!follow && end.lines.some((line) => follow.includes(line)),
          arrow: into
            ? `${tip},${port.port[1]} ${tip - arrow.length},${port.port[1] - arrow.half} ${tip - arrow.length},${port.port[1] + arrow.half}`
            : '',
          at: route.at,
          port: port.port,
          pinned: !!port.pin,
          hot: isHot(end),
          d: drawnPath.d
        }
      ];
    })
  );

  /** The part of the bus the followed lines run through. */
  const trace = $derived.by(() => {
    const spots = follow ? wires.filter((wire) => wire.lit).map((wire) => wire.at) : [];
    const points = pathThrough(drawn.path, spots);
    return points.length ? `M ${points.map((point) => point.join()).join(' L ')}` : '';
  });

  /** What follows a wire: pointing at it peeks, a click keeps it. */
  function followed(key: string): Attachment<Element> {
    return (element) => {
      const offs = [
        on(element, 'pointerenter', (event) => {
          // Not in the middle of a drag.
          if (!(event as PointerEvent).buttons) onpeek?.(key);
        }),
        on(element, 'pointerleave', () => onpeek?.(null)),
        on(element, 'click', () => onkeep?.(key))
      ];
      return () => offs.forEach((off) => off());
    };
  }

  /** Room to take hold of a point, without covering the middle of the one beside it. */
  function pointReach(at: BusPoint): number {
    const apart = wires
      .map((wire) => Math.hypot(wire.at[0] - at[0], wire.at[1] - at[1]))
      .filter((distance) => distance > 0);
    return Math.max(4, Math.min(reach(9), ...apart.map((distance) => distance / 2)));
  }

  /** The line names beside the ports: one label per port, with every line it takes. */
  const lineNames = $derived.by(() => {
    const taps = wires.filter((wire) => wire.end.kind === 'tap');
    return taps.flatMap((wire) => {
      const same = taps.filter((other) => other.end.for === wire.end.for);
      if (same[0] !== wire || (same.length === 1 && !showsLineName(wire.end))) return [];
      const text = same.map((other) => other.end.line).join(', ');
      return [{ for: wire.end.for, at: wire.port, text }];
    });
  });
</script>

<ViewportPortal target="back">
  <svg
    class="fd-bus"
    style:--fd-bus-px="{1 / flow.viewport.zoom}px"
    class:fd-bus--selected={edit?.selected}
    class:fd-bus--follow={follow}
    aria-hidden="true"
    data-testid="bus"
    data-bus-id={scene.id}
    data-selected={edit?.selected || undefined}
  >
    {#if edit?.selected}
      <path class="fd-bus__halo" d={drawn.d} />
    {/if}
    {#if offer}
      <path
        class="fd-bus__offer"
        class:fd-bus__offer--near={offer.at}
        d={drawn.d}
        data-testid="bus-offer"
        data-near={offer.at ? true : undefined}
      />
    {/if}
    {#each wires as wire (wire.end.key)}
      <g class="fd-bus__run" class:fd-bus__run--lit={wire.lit} data-lit={wire.lit || undefined}>
        {#if wire.end.kind === 'plug'}
          <g
            class="fd-bus__cable"
            class:fd-bus__cable--hot={wire.hot}
            data-testid="bus-cable"
            data-node={wire.end.nodeId}
            data-hot={wire.hot || undefined}
          >
            <path class="fd-bus__cable-body" d={wire.d} />
            <path class="fd-bus__cable-hollow" d={wire.d} />
            <polygon class="fd-bus__head" points={wire.arrow} data-testid="bus-arrow" />
          </g>
        {:else}
          <path
            class="fd-bus__wire"
            class:fd-bus__wire--hot={wire.hot}
            d={wire.d}
            data-testid="bus-wire"
            data-kind={wire.end.kind}
            data-for={wire.end.for}
            data-hot={wire.hot || undefined}
          />
          {#if wire.arrow}
            <polygon
              class="fd-bus__head"
              class:fd-bus__head--hot={wire.hot}
              points={wire.arrow}
              data-testid="bus-arrow"
            />
          {/if}
        {/if}
        {#if edit?.grips}
          <path
            class="fd-bus__wire-hit"
            style:stroke-width="{reach(14)}px"
            d={wire.d}
            data-testid="bus-wire-hit"
            data-for={wire.end.for}
            {@attach handle(() => ({ kind: 'pin', for: wire.end.for }), 'wire')}
            {@attach followed(wire.end.key)}
          />
        {:else if !edit && onpeek}
          <path
            class="fd-bus__wire-hit"
            style:stroke-width="{reach(14)}px"
            d={wire.d}
            data-testid="bus-wire-follow"
            data-for={wire.end.for}
            {@attach followed(wire.end.key)}
          />
        {/if}
      </g>
    {/each}
    <!-- The band, and on it the deck, which leaves the band's edge as an outline. -->
    <g class="fd-bus__track">
      <path class="fd-bus__band" d={drawn.d} data-testid="bus-path" />
      <path class="fd-bus__deck" d={drawn.d} />
    </g>
    <path class="fd-bus__core" d={drawn.d} />
    {#if trace}
      <path class="fd-bus__trace" d={trace} data-testid="bus-trace" />
    {/if}
    {#if edit?.grips}
      {#each pieces as piece (piece.index)}
        <path
          class="fd-bus__hit"
          style:cursor={piece.vertical ? 'ew-resize' : 'ns-resize'}
          style:stroke-width="{reach(22)}px"
          d={piece.d}
          data-testid="bus-piece"
          {@attach handle(() => ({ kind: 'piece', index: piece.index }))}
        />
      {/each}
    {/if}
  </svg>

  {#if edit && edit.name !== null}
    <div
      class="fd-bus__name fd-bus__name--editing"
      style:left="{drawn.spot[0]}px"
      style:top="{drawn.spot[1]}px"
    >
      <InterfaceNameInput
        value={edit.name}
        label={msg.nameLabel}
        error={edit.name.trim() ? null : msg.nameEmpty}
        onchange={edit.onname}
        onsubmit={edit.onsubmit}
        oncancel={edit.oncancel}
        testId="bus-name-input"
      />
    </div>
  {:else}
    <!-- A read-only bus is still a tab stop: its description is how it is read. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class="fd-bus__name"
      class:fd-bus__name--button={edit?.grips}
      class:fd-bus__name--selected={edit?.selected}
      style:left="{drawn.spot[0]}px"
      style:top="{drawn.spot[1]}px"
      style:--fd-bus-target="{24 / flow.viewport.zoom}px"
      role={edit ? 'button' : 'group'}
      tabindex="0"
      aria-haspopup={edit ? 'menu' : undefined}
      aria-label={spoken}
      aria-describedby={describedBy}
      data-testid="bus-name"
      data-bus-name={scene.id}
      {@attach handle(nameGrab, 'name')}
    >
      {scene.label || msg.unnamed}
    </div>
  {/if}
  <span id={describedBy} hidden>{description}</span>

  <!-- Line names and counts are in the bus's description: not read a second time. -->
  {#each lineNames as name (name.for)}
    <div
      class="fd-bus__line-name"
      aria-hidden="true"
      style:left="{name.at[0]}px"
      style:top="{name.at[1]}px"
      data-testid="bus-line-name"
      data-for={name.for}
    >
      {name.text}
    </div>
  {/each}

  {#each wires as wire (wire.end.key)}
    {#if wire.end.kind === 'plug' && onlines}
      <div
        class="fd-bus__lines"
        style:left="{wire.port[0]}px"
        style:top="{wire.port[1]}px"
        style:--fd-bus-target="{24 / flow.viewport.zoom}px"
      >
        <Button
          size="sm"
          class="nodrag nopan"
          tabindex={-1}
          ariaLabel={msg.listLabel({
            node: nameOf(wire.end.nodeId),
            count: wire.end.count,
            spare: wire.end.spare
          })}
          onclick={(event) => {
            const box = (event.currentTarget as Element).getBoundingClientRect();
            onlines(wire.end.nodeId, box.left, box.bottom + 4);
          }}
        >
          <span data-testid="bus-count" data-node={wire.end.nodeId}>
            {msg.lines({ count: wire.end.count })}
          </span>
          {#if wire.end.spare}
            <span class="fd-bus__spare" data-testid="bus-spare">+{wire.end.spare}</span>
          {/if}
        </Button>
      </div>
    {:else if wire.end.kind === 'plug'}
      <div
        class="fd-bus__count"
        aria-hidden="true"
        style:left="{wire.port[0]}px"
        style:top="{wire.port[1]}px"
        data-testid="bus-count"
        data-node={wire.end.nodeId}
      >
        {msg.lines({ count: wire.end.count })}
      </div>
    {/if}
  {/each}
</ViewportPortal>

<ViewportPortal target="front">
  <svg
    class="fd-bus"
    style:--fd-bus-px="{1 / flow.viewport.zoom}px"
    class:fd-bus--selected={edit?.selected}
    class:fd-bus--follow={follow}
    aria-hidden="true"
  >
    {#each wires as wire (wire.end.key)}
      {#if wire.end.kind === 'plug'}
        <rect
          class="fd-bus__plug"
          class:fd-bus__plug--hot={wire.hot}
          class:fd-bus__plug--lit={wire.lit}
          x={wire.port[0] - 4}
          y={wire.port[1] - 9}
          width="8"
          height="18"
          rx="3"
          data-testid="bus-plug"
        />
      {/if}
      <circle
        class="fd-bus__point"
        class:fd-bus__point--hot={wire.hot}
        class:fd-bus__point--pinned={wire.pinned}
        class:fd-bus__point--lit={wire.lit}
        cx={wire.at[0]}
        cy={wire.at[1]}
        r={wire.pinned ? 6.5 : 4}
        data-testid="bus-point"
        data-for={wire.end.for}
        data-pinned={wire.pinned || undefined}
      />
      {#if edit?.grips}
        <circle
          class="fd-bus__area fd-bus__area--point"
          cx={wire.at[0]}
          cy={wire.at[1]}
          r={pointReach(wire.at)}
          data-testid="bus-point-area"
          data-for={wire.end.for}
          {@attach handle(
            () => ({ kind: 'pin', for: wire.end.for }),
            'bus',
            () => (wire.pinned ? msg.pinnedTip : msg.pinTip)
          )}
          {@attach followed(wire.end.key)}
        />
      {/if}
    {/each}
    {#if offer?.at}
      <circle
        class="fd-bus__landing"
        cx={offer.at[0]}
        cy={offer.at[1]}
        r={reach(7)}
        data-testid="bus-landing"
      />
    {/if}
    {#if part?.kind === 'piece' && pieces[part.index]}
      <path class="fd-bus__part" d={pieces[part.index].d} data-testid="bus-part" />
    {/if}
    <!-- Over the points: a wire that meets the bus at its end must not hide the grip. -->
    {#if edit?.grips}
      {#each tips as { end, at, arrow } (end)}
        <g class="fd-bus__end">
          <circle class="fd-bus__grip" cx={at[0]} cy={at[1]} r="10" />
          <path class="fd-bus__arrow" d={arrow} />
          <circle
            class="fd-bus__area fd-bus__area--end"
            cx={at[0]}
            cy={at[1]}
            r={reach(16)}
            data-testid="bus-end"
            data-end={end}
            {@attach handle(
              () => ({ kind: 'end', end }),
              'bus',
              () => msg.endTip
            )}
          />
        </g>
      {/each}
    {/if}
    {#if part && part.kind !== 'piece'}
      {@const spot =
        part.kind === 'end' ? tips[part.end].at : wires.find((w) => w.end.for === part.for)?.at}
      {#if spot}
        <circle
          class="fd-bus__part"
          cx={spot[0]}
          cy={spot[1]}
          r={reach(15)}
          data-testid="bus-part"
        />
      {/if}
    {/if}
  </svg>
</ViewportPortal>

{#if tip}
  <NodeTip anchor={tip.anchor} title={tip.text} />
{/if}

<style>
  /* A dot at the flow origin that draws outside itself, in flow coordinates. */
  .fd-bus {
    position: absolute;
    top: 0;
    left: 0;
    width: 1px;
    height: 1px;
    overflow: visible;
    pointer-events: none;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .fd-bus__band {
    stroke: var(--fd-bus-outline);
    stroke-width: var(--fd-bus-width);
  }

  .fd-bus__deck {
    stroke: var(--fd-bus-band);
    stroke-width: calc(
      var(--fd-bus-width) - 2 * max(var(--fd-bus-outline-width), var(--fd-bus-px))
    );
  }

  .fd-bus__core {
    stroke: var(--fd-bus-core);
    stroke-width: var(--fd-bus-core-width);
    stroke-dasharray: 2 7;
  }

  .fd-bus__wire {
    stroke: var(--fd-edge-data);
    /* As wide as a plain data wire. */
    stroke-width: 2px;
  }

  .fd-bus__wire--hot {
    stroke: var(--fd-success);
    stroke-width: 2.5px;
  }

  .fd-bus__cable-body {
    stroke: var(--fd-edge-data);
    stroke-width: 9px;
    stroke-linecap: butt;
  }

  .fd-bus__cable-hollow {
    stroke: var(--fd-canvas-bg);
    stroke-width: 4px;
    stroke-linecap: butt;
  }

  .fd-bus__cable--hot .fd-bus__cable-body {
    stroke: var(--fd-success);
  }

  .fd-bus__plug,
  .fd-bus__head {
    fill: var(--fd-edge-data);
  }

  .fd-bus__head--hot,
  .fd-bus__cable--hot .fd-bus__head {
    fill: var(--fd-success);
  }

  .fd-bus__plug--hot {
    fill: var(--fd-success);
  }

  .fd-bus__point {
    fill: var(--fd-card);
    stroke: var(--fd-bus-outline);
    stroke-width: var(--fd-bus-point-width);
  }

  .fd-bus__point--hot {
    stroke: var(--fd-success);
  }

  /* Placed by hand: filled and ringed, so it stands out from the band. */
  .fd-bus__point--pinned {
    fill: var(--fd-bus-mark);
    stroke: var(--fd-card);
    stroke-width: 2.5px;
  }

  .fd-bus__point--pinned.fd-bus__point--hot {
    fill: var(--fd-success);
  }

  .fd-bus__halo {
    stroke: var(--fd-bus-halo);
    stroke-width: 24px;
  }

  .fd-bus--selected .fd-bus__band,
  .fd-bus--selected .fd-bus__grip,
  .fd-bus--selected .fd-bus__arrow {
    stroke: var(--fd-bus-selected-outline);
  }

  .fd-bus--selected .fd-bus__deck {
    stroke: var(--fd-bus-selected-band);
  }

  .fd-bus--selected .fd-bus__core {
    stroke: var(--fd-bus-selected-core);
  }

  /* Ready to take what is in hand, and more so within reach. */
  .fd-bus__offer {
    stroke: var(--fd-bus-offer);
    stroke-width: 26px;
  }

  .fd-bus__offer--near {
    stroke: var(--fd-bus-offer-near);
    stroke-width: 32px;
  }

  .fd-bus__landing {
    fill: var(--fd-ring);
    stroke: var(--fd-card);
    stroke-width: 3px;
  }

  /* What the arrow keys move. */
  .fd-bus__part {
    fill: none;
    stroke: var(--fd-ring);
    stroke-width: 4px;
    stroke-dasharray: 7 5;
    stroke-linecap: butt;
  }

  /* A piece lies on the band, which the selection already colours. */
  path.fd-bus__part {
    stroke: var(--fd-bus-piece);
    stroke-width: var(--fd-bus-piece-width);
  }

  .fd-bus__wire-hit {
    stroke: transparent;
    stroke-linecap: butt;
    pointer-events: stroke;
    cursor: pointer;
  }

  /* Following a line: its wires and its part of the bus stay, the rest fades. The
     wait keeps the canvas still while the pointer only passes over wires. */
  .fd-bus--follow .fd-bus__run:not(.fd-bus__run--lit),
  .fd-bus--follow .fd-bus__track,
  .fd-bus--follow .fd-bus__core,
  .fd-bus--follow .fd-bus__plug:not(.fd-bus__plug--lit),
  .fd-bus--follow .fd-bus__point:not(.fd-bus__point--lit) {
    opacity: 0.2;
    transition: opacity 120ms ease 150ms;
  }

  .fd-bus__run--lit .fd-bus__wire {
    stroke: var(--fd-edge-data-selected);
    stroke-width: 3px;
  }

  .fd-bus__run--lit .fd-bus__cable-body {
    stroke: var(--fd-edge-data-selected);
  }

  .fd-bus__run--lit .fd-bus__head,
  .fd-bus__plug--lit {
    fill: var(--fd-edge-data-selected);
  }

  .fd-bus__point--lit {
    stroke: var(--fd-edge-data-selected);
  }

  .fd-bus__trace {
    stroke: var(--fd-edge-data-selected);
    stroke-width: 5px;
  }

  @media (prefers-reduced-motion: reduce) {
    .fd-bus--follow * {
      transition: none !important;
    }
  }

  /* Where the count of a cable is, as something to press. */
  .fd-bus__lines {
    position: absolute;
    transform: translate(calc(-100% - 8px), 8px);
    white-space: nowrap;
    pointer-events: auto;
  }

  .fd-bus__spare {
    margin-left: var(--fd-space-2xs);
    color: var(--fd-muted-foreground);
  }

  /* What takes the pointer, unseen. */
  .fd-bus__hit {
    stroke: transparent;
    stroke-linecap: butt;
    pointer-events: stroke;
    touch-action: none;
  }

  .fd-bus__area {
    fill: transparent;
    pointer-events: all;
    touch-action: none;
  }

  .fd-bus__area--end {
    cursor: move;
  }

  .fd-bus__area--point {
    cursor: grab;
  }

  .fd-bus__grip {
    fill: var(--fd-card);
    stroke: var(--fd-bus-outline);
    stroke-width: var(--fd-bus-grip-width);
  }

  .fd-bus__arrow {
    stroke: var(--fd-bus-arrow);
    stroke-width: var(--fd-bus-point-width);
  }

  .fd-bus__end:hover .fd-bus__grip {
    fill: var(--fd-muted);
  }

  .fd-bus__name,
  .fd-bus__line-name,
  .fd-bus__count {
    position: absolute;
    white-space: nowrap;
    line-height: 1;
    pointer-events: none;
  }

  .fd-bus__name {
    transform: translate(-50%, -50%);
    padding: var(--fd-bus-name-padding);
    background-color: var(--fd-card);
    border: var(--fd-bus-name-border);
    border-radius: var(--fd-bus-name-radius);
    box-shadow: var(--fd-bus-name-shadow);
    color: var(--fd-foreground);
    font-size: var(--fd-bus-name-size);
    font-weight: 600;
  }

  .fd-bus__line-name,
  .fd-bus__count {
    padding: 1px var(--fd-space-3xs);
    background-color: color-mix(in srgb, var(--fd-canvas-bg) 85%, transparent);
    border-radius: var(--fd-radius-sm);
    color: var(--fd-foreground);
    font-size: var(--fd-text-2xs);
  }

  .fd-bus__line-name {
    /* Beside the port, just above its wire. */
    transform: translate(calc(-100% - var(--fd-handle-visual-size) / 2 - 2px), calc(-100% - 2px));
    color: var(--fd-bus-line-name-color);
    font-family: var(--fd-bus-line-name-font);
  }

  .fd-bus__count {
    transform: translate(calc(-100% - 8px), 8px);
    color: var(--fd-muted-foreground);
  }

  .fd-bus__name--button {
    pointer-events: auto;
    cursor: pointer;
    touch-action: none;
    user-select: none;
  }

  /* At least 24 px on screen to press at, however far out the view is; unseen. */
  .fd-bus__name--button::after,
  .fd-bus__lines :global(button)::after {
    content: '';
    position: absolute;
    left: 50%;
    width: max(100%, var(--fd-bus-target));
    height: max(100%, var(--fd-bus-target));
    transform: translateX(-50%);
  }

  .fd-bus__name--button::after {
    top: 50%;
    transform: translate(-50%, -50%);
  }

  /* Downwards only: the cable runs above it. */
  .fd-bus__lines :global(button) {
    position: relative;
  }

  .fd-bus__lines :global(button)::after {
    top: 0;
  }

  .fd-bus__name--selected {
    border-color: var(--fd-bus-selected-outline);
    outline: var(--fd-bus-name-selected-outline);
  }

  .fd-bus__name:focus-visible {
    outline: 3px solid var(--fd-ring);
    outline-offset: 2px;
  }

  .fd-bus__name[role='group'] {
    pointer-events: auto;
  }

  .fd-bus__name--editing {
    pointer-events: auto;
    border-color: var(--fd-ring);
  }

  /* The field takes the name's place and look. */
  .fd-bus__name--editing :global(.fd-iface-name) {
    height: 1lh;
    font-family: var(--fd-font-sans);
    font-size: inherit;
    font-weight: inherit;
    text-align: center;
  }

  /* The hint under it stays readable over the wires. */
  .fd-bus__name--editing :global(.fd-iface-name__hint),
  .fd-bus__name--editing :global(.fd-iface-name__error) {
    left: 50%;
    transform: translateX(-50%);
    padding: 1px var(--fd-space-3xs);
    background-color: var(--fd-card);
    border-radius: var(--fd-radius-sm);
    font-weight: 400;
  }

  /* Zoom tiers, as the interface tags: outline drops the secondary text, glyph
     and map keep only the shapes. */
  :global([data-fd-zoom='outline']) .fd-bus__lines,
  :global([data-fd-zoom='glyph']) .fd-bus__lines,
  :global([data-fd-zoom='map']) .fd-bus__lines,
  :global([data-fd-zoom='outline']) .fd-bus__count,
  :global([data-fd-zoom='glyph']) .fd-bus__count,
  :global([data-fd-zoom='map']) .fd-bus__count,
  :global([data-fd-zoom='glyph']) .fd-bus__line-name,
  :global([data-fd-zoom='map']) .fd-bus__line-name {
    visibility: hidden;
  }

  /* As the card titles, the bus's name grows when zoomed out a little. */
  :global([data-fd-zoom='outline']) .fd-bus__name {
    font-size: var(--fd-swimlane-zoom-outline-name-size);
  }

  /* The name is a tab stop, so it is made unseen rather than removed. */
  :global([data-fd-zoom='glyph']) .fd-bus__name:not(:focus-visible),
  :global([data-fd-zoom='map']) .fd-bus__name:not(:focus-visible) {
    opacity: 0;
    pointer-events: none;
  }

  /* Windows high contrast keeps our SVG colours unless told otherwise. */
  @media (forced-colors: active) {
    .fd-bus__band,
    .fd-bus__deck,
    .fd-bus__wire,
    .fd-bus__cable-body,
    .fd-bus__point,
    .fd-bus__grip,
    .fd-bus__arrow {
      stroke: CanvasText;
    }

    .fd-bus__core,
    .fd-bus--selected .fd-bus__core,
    .fd-bus__cable-hollow {
      stroke: Canvas;
    }

    .fd-bus__point,
    .fd-bus__grip {
      fill: Canvas;
    }

    .fd-bus__plug,
    .fd-bus__head,
    .fd-bus__point--pinned {
      fill: CanvasText;
    }

    .fd-bus__run--lit .fd-bus__wire,
    .fd-bus__run--lit .fd-bus__cable-body,
    .fd-bus__trace,
    .fd-bus__halo,
    .fd-bus__offer,
    .fd-bus__part,
    .fd-bus--selected .fd-bus__band,
    .fd-bus--selected .fd-bus__deck,
    .fd-bus--selected .fd-bus__grip,
    .fd-bus--selected .fd-bus__arrow {
      stroke: Highlight;
    }

    .fd-bus__landing {
      fill: Highlight;
    }

    path.fd-bus__part {
      stroke: Canvas;
    }

    .fd-bus__name--selected,
    .fd-bus__name:focus-visible {
      outline: 3px solid Highlight;
    }
  }
</style>
