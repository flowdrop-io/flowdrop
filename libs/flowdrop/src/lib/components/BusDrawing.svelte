<!--
  @component
  One bus of `BusLayer`: its path, wires, cable, points and names. Wire ends
  come from xyflow's measured handles, the routes from `utils/bus/route.ts`,
  and they are only worked out again when something they depend on changes.

  **Use it for** nothing by itself; `BusLayer` renders one per bus.
  **Not for** editing a bus: it is view only.
-->

<script lang="ts">
  import { useStore, ViewportPortal, type InternalNode } from '@xyflow/svelte';
  import { lanePath } from '../layout/lanePath.js';
  import { m } from '../messages/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import type { BusPoint, WorkflowNode } from '../types/index.js';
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

  interface Props {
    scene: BusScene;
    /** The workflow's nodes: where the cards without a wire to this bus stand. */
    nodes: readonly WorkflowNode[];
  }

  const { scene, nodes }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const msg = $derived(m().bus);

  /** Corner radius of a wire, in flow px. */
  const CORNER = 6;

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
    const points = path.map((point) => point.join()).join(' L ');
    return { d: `M ${points}`, spot: labelSpot(path), routes, ports };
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
      return [
        {
          end,
          at: route.at,
          port: port.port,
          pinned: !!port.pin,
          hot: isHot(end),
          d: lanePath(route.points, CORNER, 0).d
        }
      ];
    })
  );
</script>

<ViewportPortal target="back">
  <svg
    class="fd-bus"
    role="img"
    aria-label={scene.label ? msg.name({ name: scene.label }) : msg.unnamed}
    data-testid="bus"
    data-bus-id={scene.id}
  >
    {#each wires as wire (wire.end.key)}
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
      {/if}
    {/each}
    <path class="fd-bus__band" d={drawn.d} data-testid="bus-path" />
    <path class="fd-bus__core" d={drawn.d} />
  </svg>

  {#if scene.label}
    <div
      class="fd-bus__name"
      style:left="{drawn.spot[0]}px"
      style:top="{drawn.spot[1]}px"
      data-testid="bus-name"
    >
      {scene.label}
    </div>
  {/if}

  {#each wires as wire (wire.end.key)}
    {#if showsLineName(wire.end)}
      <div
        class="fd-bus__line-name"
        style:left="{wire.port[0]}px"
        style:top="{wire.port[1]}px"
        data-testid="bus-line-name"
        data-for={wire.end.for}
      >
        {wire.end.line}
      </div>
    {:else if wire.end.kind === 'plug'}
      <div
        class="fd-bus__count"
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
  <svg class="fd-bus" aria-hidden="true">
    {#each wires as wire (wire.end.key)}
      {#if wire.end.kind === 'plug'}
        <rect
          class="fd-bus__plug"
          class:fd-bus__plug--hot={wire.hot}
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
        cx={wire.at[0]}
        cy={wire.at[1]}
        r={wire.pinned ? 5.5 : 4}
        data-testid="bus-point"
        data-for={wire.end.for}
      />
    {/each}
  </svg>
</ViewportPortal>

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
    stroke: var(--fd-edge-data);
    stroke-width: 14px;
  }

  .fd-bus__core {
    stroke: var(--fd-canvas-bg);
    stroke-width: 2px;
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

  .fd-bus__plug {
    fill: var(--fd-edge-data);
  }

  .fd-bus__plug--hot {
    fill: var(--fd-success);
  }

  .fd-bus__point {
    fill: var(--fd-card);
    stroke: var(--fd-edge-data);
    stroke-width: 2px;
  }

  .fd-bus__point--hot {
    stroke: var(--fd-success);
  }

  .fd-bus__point--pinned {
    fill: var(--fd-edge-data);
    stroke: var(--fd-card);
  }

  .fd-bus__point--pinned.fd-bus__point--hot {
    fill: var(--fd-success);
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
    padding: var(--fd-space-3xs) var(--fd-space-xs);
    background-color: var(--fd-card);
    border: 2px solid var(--fd-edge-data);
    border-radius: var(--fd-radius-full);
    color: var(--fd-foreground);
    font-size: var(--fd-text-xs);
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
    font-family: var(--fd-font-mono);
  }

  .fd-bus__count {
    transform: translate(calc(-100% - 8px), 8px);
    color: var(--fd-muted-foreground);
  }

  /* Zoom tiers, as the interface tags: outline drops the secondary text, glyph
     and map keep only the shapes. */
  :global([data-fd-zoom='outline']) .fd-bus__count,
  :global([data-fd-zoom='glyph']) .fd-bus__count,
  :global([data-fd-zoom='map']) .fd-bus__count,
  :global([data-fd-zoom='glyph']) .fd-bus__name,
  :global([data-fd-zoom='map']) .fd-bus__name,
  :global([data-fd-zoom='glyph']) .fd-bus__line-name,
  :global([data-fd-zoom='map']) .fd-bus__line-name {
    visibility: hidden;
  }
</style>
