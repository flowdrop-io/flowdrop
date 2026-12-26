<!--
  @component
  The card body shared by `WorkflowNode`, `GatewayNode` and `ToolNode`.

  One fixed geometry from `utils/nodeGeometry.ts`. The header is always 60 px, the completion
  `trigger` ports are pins in it (y = 40), every other port is a half-pill on a shared row
  (first row y = 80, pitch 40), the width is 280 or 320, and the border is drawn inside the
  box, so every handle centre is a multiple of 20 and any output can meet any input in a
  straight wire. Every handle is placed from the geometry, never from layout.

  The node component decides what is on the card (title, ports, branches); this component
  draws it. Rows are keyed by index, so two ports with the same id (two unnamed gateway
  branches) draw two rows instead of crashing.

  The category glyph and the title carry `data-fd-glyph` and `data-fd-title`, so the zoom
  tiers (outline, glyph, map) can target them. See the Zoom levels story.

  **Use it for** a new node type that should look like the standard card.
  **Not for** a node of another shape (note, caption, terminal). It is not used on its own;
  see the Workflow node stories.
-->

<script lang="ts">
  import { Position, Handle } from '@xyflow/svelte';
  import type { NodePort } from '../../types/index.js';
  import Icon from '@iconify/svelte';
  import NodeConfigButton from './NodeConfigButton.svelte';
  import NodeTip from './NodeTip.svelte';
  import NodeProblemMark from './NodeProblemMark.svelte';
  import { getNodeProblem } from '../../utils/nodeProblem.js';
  import { wiredHandleIds } from '../../utils/wiredHandles.js';
  import { getPortColorToken, getDataTypeConfig } from '../../utils/colors.js';
  import { portShape, SHAPE_GLYPH } from '../../utils/portShape.js';
  import type { NodeGeometry } from '../../utils/nodeGeometry.js';
  import { getInstance } from '../../stores/getInstance.svelte.js';
  import { connectDragState } from '../../stores/connectDragStore.svelte.js';
  import { EVENT_PORT_ID, isTriggerEventInput } from '../../utils/reservedPorts.js';
  import { buildHandleId } from '$lib/utils/handleIds.js';
  import { m } from '$lib/messages/index.js';
  import { onMount, tick } from 'svelte';

  interface Props {
    id: string;
    selected?: boolean;
    /** Where every part of the card is (see computeNodeGeometry). */
    geometry: NodeGeometry<NodePort>;
    title: string;
    /** The "kind · id" line under the title (also the popover's code line). */
    kindLine: string;
    description: string;
    /** Iconify name of the category glyph. */
    icon: string;
    /** Any CSS colour: the header wash and the icon tile. */
    color: string;
    /** Extra BEM modifier on the root, e.g. `gateway`. */
    variant?: string;
    /** Output port ids drawn as taken (a gateway's active branches). */
    activeOutputs?: readonly string[];
    /** Muted note on the first row when no row has a port. */
    emptyNote?: string;
    /** `processing` dims the card, `error` draws it in the error colour. */
    processing?: boolean;
    error?: boolean;
    configTitle?: string;
    onconfig: () => void;
  }

  let {
    id,
    selected = false,
    geometry,
    title,
    kindLine,
    description,
    icon,
    color,
    variant,
    activeOutputs = [],
    emptyNote,
    processing = false,
    error = false,
    configTitle = 'Configure node',
    onconfig
  }: Props = $props();

  let isHandleInteraction = $state(false);

  // The Doctor's finding: a status glyph in the header; an error also takes the error border.
  const problem = getNodeProblem();
  const problemSeverity = $derived(problem?.severity ?? null);

  const fd = getInstance();
  const checker = fd.portCompatibility;

  /** Handle ids bound to a `workflow.interface` entry — see workflowStore. */
  const boundHandles = $derived(fd.workflow.interfaceBoundHandles);

  // Hoist the graph branch — three reads in the template, two of them inside
  // {#each port} loops where N×M reads add up. One getter walk per render.
  const graph = $derived(m().nodes.graph);

  /** The wire being dragged, if any: ports that take its type light up, the rest dull. */
  const dragFrom = $derived(fd.connectDrag.from);
  const dragNode = $derived(dragFrom ? fd.workflow.nodes.find((n) => n.id === id) : undefined);

  function dragClass(direction: 'input' | 'output', port: NodePort): string {
    const reserved = direction === 'input' && isTriggerEventInput(dragNode, port.id);
    const state = connectDragState(checker, dragFrom, id, direction, port, reserved);
    return state ? `fd-drag--${state}` : '';
  }

  /** Handle ids of this node's wired ports. */
  const wiredHandles = $derived(wiredHandleIds(fd.workflow.edges, id));

  /**
   * Whether a port is connected for display: wired by an edge, published on
   * the workflow interface (the caller fills or receives it), or a trigger's
   * event input (the firing fills it, MAN-26).
   */
  function isConnected(handleId: string, direction: 'input' | 'output', port: NodePort): boolean {
    return (
      wiredHandles.has(handleId) ||
      boundHandles.has(handleId) ||
      // Only trigger node types may declare an `event` input (SCH-47).
      (direction === 'input' && port.id === EVENT_PORT_ID)
    );
  }

  /** The completion trigger pins in the header, with their ports. */
  const pins = $derived(
    geometry.handles
      .filter((h) => h.kind === 'pin')
      .map((h) => {
        const handleId = buildHandleId(id, h.direction, h.portId);
        return { ...h, handleId, wired: wiredHandles.has(handleId) };
      })
  );

  /** Every row's input and output, as the handles and pills to draw. */
  const rowItems = $derived(
    geometry.rows.flatMap((row) =>
      (['input', 'output'] as const).flatMap((direction) => {
        const port = direction === 'input' ? row.input : row.output;
        if (!port) return [];
        const handleId = buildHandleId(id, direction, port.id);
        return [
          {
            key: `${row.index}-${direction}`,
            direction,
            port,
            y: row.y,
            handleId,
            wired: isConnected(handleId, direction, port),
            active: direction === 'output' && activeOutputs.includes(port.id)
          }
        ];
      })
    )
  );

  // Two-line titles hide the "kind · id" line (it is in the popover). Measured,
  // because CSS cannot tell a wrapped title from a short one.
  let titleEl: HTMLElement | undefined = $state();
  let titleWraps = $state(false);

  function measureTitle(): void {
    if (titleEl) titleWraps = titleEl.scrollHeight > 30;
  }

  onMount(() => {
    void tick().then(measureTitle);
    void document.fonts?.ready.then(measureTitle);
    // A zoom tier restyles the title (one line in outline, none in map), so it
    // is measured again whenever its box changes.
    if (typeof ResizeObserver === 'undefined' || !titleEl) return;
    const observer = new ResizeObserver(measureTitle);
    observer.observe(titleEl);
    return () => observer.disconnect();
  });
  $effect(() => {
    void title;
    void geometry.width;
    void tick().then(measureTitle);
  });

  // ---- Tooltips: the title popover and the port tooltips ----
  interface Tip {
    anchor: DOMRect;
    align: 'start' | 'end';
    variant: 'tip' | 'pop';
    title: string;
    code?: string;
    body?: string;
    note?: string;
  }
  let tip = $state<Tip | null>(null);
  let tipTimer: ReturnType<typeof setTimeout> | undefined;

  function hideTip(): void {
    clearTimeout(tipTimer);
    tip = null;
  }

  function showPortTip(
    event: Event,
    port: NodePort,
    direction: 'input' | 'output',
    open: boolean,
    pin: boolean
  ): void {
    clearTimeout(tipTimer);
    const anchor = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const bound = boundHandles.get(buildHandleId(id, direction, port.id));
    const typeName = getDataTypeConfig(checker, port.dataType)?.name ?? port.dataType;
    const body =
      port.description ||
      (pin ? (direction === 'input' ? graph.execIn : graph.execOut) : undefined);
    const notes = [
      open && port.required && direction === 'input' ? graph.portRequired : null,
      bound ? graph.publishedAs({ name: bound.name ?? bound.id }) : null
    ].filter(Boolean);
    tipTimer = setTimeout(
      () => {
        tip = {
          anchor,
          align: direction === 'output' ? 'end' : 'start',
          variant: 'tip',
          title: port.name,
          code: typeName,
          body,
          note: notes.join(' · ') || undefined
        };
      },
      tip ? 0 : 250
    );
  }

  function showNodeTip(event: MouseEvent): void {
    clearTimeout(tipTimer);
    // A button is down: cards are being dragged, and the tip would hide them.
    if (event.buttons) return;
    const anchor = (event.currentTarget as HTMLElement).getBoundingClientRect();
    tipTimer = setTimeout(() => {
      tip = {
        anchor,
        align: 'start',
        variant: 'pop',
        title: title,
        code: kindLine,
        body: description || undefined,
        note: graph.configureHint
      };
    }, 400);
  }
</script>

<!-- Node Container -->
<!-- Presentational: focus, keyboard and selection live on xyflow's node
     wrapper (see UniversalNode). double-click is a mouse convenience. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="flowdrop-workflow-node {variant ? `flowdrop-workflow-node--${variant}` : ''}"
  class:flowdrop-workflow-node--selected={selected}
  class:flowdrop-workflow-node--bands={geometry.descriptionBand > 0}
  class:flowdrop-workflow-node--processing={processing}
  class:flowdrop-workflow-node--error={error}
  class:flowdrop-workflow-node--problem-error={problemSeverity === 'error'}
  ondblclick={onconfig}
  onpointerdown={hideTip}
  onmouseup={() => {
    isHandleInteraction = false;
  }}
  data-handle-interaction={isHandleInteraction}
  aria-describedby="node-description-{id}"
  style="--_cat: {color}; width: {geometry.width}px; height: {geometry.height}px;"
>
  <!-- Header: fixed 60px. Title (2 lines at most) over "kind · id"; hovering it
       opens the node's description. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="flowdrop-workflow-node__header"
    class:flowdrop-workflow-node__header--wraps={titleWraps}
    class:flowdrop-workflow-node__header--problem={problemSeverity !== null}
    onmouseenter={showNodeTip}
    onmouseleave={hideTip}
  >
    <div class="flowdrop-workflow-node__tile" data-fd-glyph>
      <Icon {icon} class="flowdrop-workflow-node__icon" />
    </div>
    <h3 class="flowdrop-workflow-node__title" bind:this={titleEl} data-fd-title>{title}</h3>
    <span class="flowdrop-workflow-node__kind">{kindLine}</span>
    <NodeProblemMark />
  </div>

  <!-- Description band: reserved on every node while the setting is on. -->
  {#if geometry.descriptionBand > 0}
    <div class="flowdrop-workflow-node__desc">
      <p class="flowdrop-workflow-node__desc-text" id="node-description-{id}">
        {description}
      </p>
    </div>
  {:else}
    <span class="flowdrop-workflow-node__sr" id="node-description-{id}">{description}</span>
  {/if}

  <!-- Exec pins: the completion trigger, in and out, at y = 40. -->
  {#each pins as pin (pin.handleId)}
    <Handle
      type={pin.direction === 'input' ? 'target' : 'source'}
      position={pin.direction === 'input' ? Position.Left : Position.Right}
      id={pin.handleId}
      class="flowdrop-workflow-node__handle flowdrop-workflow-node__handle--pin {pin.wired
        ? 'flowdrop-workflow-node__handle--wired'
        : 'flowdrop-workflow-node__handle--open fd-handle--open'} {dragClass(
        pin.direction,
        pin.port
      )}"
      data-fd-port-type={pin.port.dataType}
      aria-label={pin.direction === 'input' ? graph.execIn : graph.execOut}
      style="top: {pin.y}px; transform: translateY(-50%);"
      tabindex={selected ? 0 : -1}
      onmouseenter={(e: Event) => showPortTip(e, pin.port, pin.direction, false, true)}
      onmouseleave={hideTip}
      onfocus={(e: Event) => showPortTip(e, pin.port, pin.direction, false, true)}
      onblur={hideTip}
    />
  {/each}

  <!-- Port rows: inputs left, outputs right, on shared rows. -->
  {#each rowItems as item (item.key)}
    {@const port = item.port}
    {@const open = !item.wired && !item.active}
    {@const portColor = `var(--fd-port-skin-color, ${getPortColorToken(checker, port)})`}
    {@const drag = dragClass(item.direction, port)}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="flowdrop-workflow-node__pill flowdrop-workflow-node__pill--{item.direction} {drag}"
      class:flowdrop-workflow-node__pill--open={open}
      class:flowdrop-workflow-node__pill--active={item.active}
      style="top: {item.y}px; --_c: {portColor};"
      onmouseenter={(e: Event) => showPortTip(e, port, item.direction, open, false)}
      onmouseleave={hideTip}
    >
      {#if item.active}
        <Icon icon="mdi:check-circle" class="flowdrop-workflow-node__pill-check" />
      {/if}
      <span class="flowdrop-workflow-node__pill-sym" aria-hidden="true"
        >{SHAPE_GLYPH[portShape(checker, port)]}</span
      >
      <span class="flowdrop-workflow-node__pill-name">{port.name}</span>
      {#if item.direction === 'input' && port.required && !item.wired}
        <span class="flowdrop-workflow-node__pill-required" aria-hidden="true">*</span>
      {/if}
    </div>
    <Handle
      type={item.direction === 'input' ? 'target' : 'source'}
      position={item.direction === 'input' ? Position.Left : Position.Right}
      id={item.handleId}
      class="flowdrop-workflow-node__handle {open
        ? 'flowdrop-workflow-node__handle--open fd-handle--open'
        : 'flowdrop-workflow-node__handle--wired'} {drag}"
      data-fd-port-type={port.dataType}
      aria-label={item.direction === 'input'
        ? graph.connectInputPort({ name: port.name })
        : graph.connectOutputPort({ name: port.name })}
      style="top: {item.y}px; transform: translateY(-50%); --_c: {portColor};"
      tabindex={selected ? 0 : -1}
      onmouseenter={(e: Event) => showPortTip(e, port, item.direction, open, false)}
      onmouseleave={hideTip}
      onfocus={(e: Event) => showPortTip(e, port, item.direction, open, false)}
      onblur={hideTip}
    />
  {/each}

  {#if emptyNote}
    <p class="flowdrop-workflow-node__empty" style="top: {geometry.rows[0].y}px">{emptyNote}</p>
  {/if}

  <!-- Config button -->
  <NodeConfigButton onclick={onconfig} title={configTitle} />
</div>

{#if tip}
  <NodeTip
    anchor={tip.anchor}
    align={tip.align}
    variant={tip.variant}
    title={tip.title}
    code={tip.code}
    body={tip.body}
    note={tip.note}
  />
{/if}

<style>
  /* The card. Its size is set inline from the geometry; the border is an inset
     ring on ::after (above the header wash), so it never adds to the box. */
  .flowdrop-workflow-node {
    --_border: var(--fd-node-border);
    --_ring: inset 0 0 0 var(--fd-node-border-width) var(--_border);
    position: relative;
    box-sizing: border-box;
    background-color: var(--fd-node-bg);
    backdrop-filter: var(--fd-node-backdrop-filter);
    border-radius: var(--fd-node-radius);
    box-shadow: var(--fd-node-shadow);
    z-index: 10;
    color: var(--fd-foreground);
    transition:
      box-shadow var(--fd-transition-fast),
      background-color var(--fd-transition-fast);
  }

  .flowdrop-workflow-node::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: var(--_ring);
    pointer-events: none;
    z-index: 1;
  }

  .flowdrop-workflow-node:hover {
    --_border: var(--fd-node-border-hover);
    box-shadow: var(--fd-node-shadow-hover);
  }

  .flowdrop-workflow-node--processing {
    opacity: 0.7;
  }

  .flowdrop-workflow-node--error {
    --_border: var(--fd-error);
    background-color: var(--fd-error-muted);
  }

  .flowdrop-workflow-node--problem-error {
    --_border: var(--fd-error);
  }

  .flowdrop-workflow-node--selected,
  .flowdrop-workflow-node--selected:hover {
    --_border: var(--fd-node-selected-border);
    box-shadow:
      0 0 0 var(--fd-node-selected-edge) var(--fd-node-selected-border),
      0 0 0 calc(var(--fd-node-selected-edge) + var(--fd-node-selected-ring-width))
        var(--fd-node-selected-ring),
      var(--fd-node-shadow-hover);
  }

  /* Focus ring is centralized in base.css (drawn on the .svelte-flow__node
     wrapper, which is the focusable element). */

  /* Header: 60px, a category wash, a solid icon tile, the title over "kind · id". */
  .flowdrop-workflow-node__header {
    position: absolute;
    inset: 0 0 auto 0;
    height: 60px;
    box-sizing: border-box;
    display: grid;
    grid-template-columns: var(--fd-node-tile-size) minmax(0, 1fr);
    grid-template-rows: 20px 20px;
    column-gap: var(--fd-space-md);
    align-items: center;
    padding: 10px var(--fd-node-header-pad-x);
    background: color-mix(in srgb, var(--_cat) var(--fd-node-header-wash), var(--fd-node-bg));
    border-top-left-radius: var(--fd-node-radius);
    border-top-right-radius: var(--fd-node-radius);
  }

  .flowdrop-workflow-node__header--problem {
    grid-template-columns: var(--fd-node-tile-size) minmax(0, 1fr) auto;
    /* The gear sits over the header's top-right: end the mark left of it, and
       keep it there whether or not the gear is showing. */
    padding-right: var(--fd-node-config-btn-slot);
  }

  /* The Doctor's glyph, after the title (first row). */
  .flowdrop-workflow-node__header :global(.fd-node-problem) {
    grid-column: 3;
    grid-row: 1;
  }

  .flowdrop-workflow-node__tile {
    grid-row: 1 / 3;
    align-self: start;
    margin-top: calc((40px - var(--fd-node-tile-size)) / 2);
    display: var(--fd-node-icon-display, flex);
    align-items: center;
    justify-content: center;
    width: var(--fd-node-tile-size);
    height: var(--fd-node-tile-size);
    border-radius: var(--fd-node-tile-radius);
    background: var(--_cat);
    box-shadow: var(--fd-node-tile-shadow);
  }

  .flowdrop-workflow-node__tile :global(.flowdrop-workflow-node__icon) {
    width: var(--fd-node-tile-glyph);
    height: var(--fd-node-tile-glyph);
    color: var(--fd-node-tile-fg);
  }

  .flowdrop-workflow-node__title {
    grid-column: 2;
    margin: 0;
    min-width: 0;
    font-size: var(--fd-node-title-size);
    font-weight: var(--fd-node-title-weight);
    line-height: 20px;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  /* One line: the title takes the first row and the kind line the second. A
     wrapped title takes both rows and the kind line gives way. */
  .flowdrop-workflow-node__header--wraps .flowdrop-workflow-node__title {
    grid-row: 1 / 3;
    align-self: start;
  }

  .flowdrop-workflow-node__kind {
    grid-column: 2;
    min-width: 0;
    font-size: var(--fd-node-kind-size);
    line-height: 20px;
    color: var(--fd-node-kind-fg);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .flowdrop-workflow-node__header--wraps .flowdrop-workflow-node__kind {
    display: none;
  }

  /* Description band: 60px (10 air, 2 lines at 12/20, 10 air, hairline). */
  .flowdrop-workflow-node__desc {
    position: absolute;
    inset: 60px 0 auto 0;
    height: 60px;
    box-sizing: border-box;
    padding: 10px var(--fd-node-header-pad-x);
  }

  .flowdrop-workflow-node__desc-text {
    margin: 0;
    font-size: var(--fd-text-xs);
    line-height: 20px;
    color: var(--fd-muted-foreground);
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  /* The hairline closing the band, inset like the text. */
  .flowdrop-workflow-node__desc::after {
    content: '';
    position: absolute;
    inset: auto var(--fd-node-header-pad-x) 0 var(--fd-node-header-pad-x);
    height: 1px;
    background: var(--fd-node-desc-rule);
  }

  .flowdrop-workflow-node__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* Port pills: half-pills growing out of the card edge, on the row centre. */
  .flowdrop-workflow-node__pill {
    position: absolute;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    max-width: var(--fd-node-pill-max-width);
    height: var(--fd-node-pill-height);
    box-sizing: border-box;
    font-size: var(--fd-node-pill-size);
    font-weight: var(--fd-node-pill-weight);
    color: var(--fd-foreground);
    background: color-mix(in srgb, var(--_c) var(--fd-node-pill-wired-mix), var(--fd-node-bg));
    cursor: default;
    transition: filter var(--fd-transition-fast);
  }

  .flowdrop-workflow-node__pill:hover {
    filter: var(--fd-node-pill-hover-filter);
  }

  .flowdrop-workflow-node__pill--input {
    left: 0;
    padding: 0 var(--fd-node-pill-pad-inner) 0 var(--fd-node-pill-pad-edge);
    border-radius: 0 var(--fd-node-pill-radius) var(--fd-node-pill-radius) 0;
  }

  .flowdrop-workflow-node__pill--output {
    right: 0;
    flex-direction: row-reverse;
    padding: 0 var(--fd-node-pill-pad-edge) 0 var(--fd-node-pill-pad-inner);
    border-radius: var(--fd-node-pill-radius) 0 0 var(--fd-node-pill-radius);
  }

  /* Open: bare, a grey name beside the ring handle. The outline comes back
     where it means something: on hover (pill or handle) and on the handle a
     wire being dragged can land on. It stops at the card edge. */
  .flowdrop-workflow-node__pill--open {
    background: transparent;
    color: var(--fd-node-pill-open-fg);
  }

  .flowdrop-workflow-node__pill--open:is(:hover, :has(+ :global(.svelte-flow__handle:hover))) {
    background: var(--fd-node-bg);
    color: var(--fd-foreground);
    filter: none;
  }

  .flowdrop-workflow-node__pill--open.flowdrop-workflow-node__pill--input:is(
      :hover,
      :has(+ :global(.svelte-flow__handle:hover))
    ) {
    box-shadow: var(--fd-node-pill-open-ring-input);
  }

  .flowdrop-workflow-node__pill--open.flowdrop-workflow-node__pill--output:is(
      :hover,
      :has(+ :global(.svelte-flow__handle:hover))
    ) {
    box-shadow: var(--fd-node-pill-open-ring-output);
  }

  /* Drop target: the handle under a dragged wire that would accept it. */
  .flowdrop-workflow-node__pill--open:has(+ :global(.svelte-flow__handle.valid)) {
    --fd-node-pill-open-border: var(--_c);
    background: color-mix(in srgb, var(--_c) var(--fd-node-pill-target-mix), var(--fd-node-bg));
    color: var(--fd-foreground);
  }

  .flowdrop-workflow-node__pill--open.flowdrop-workflow-node__pill--input:has(
      + :global(.svelte-flow__handle.valid)
    ) {
    box-shadow: var(--fd-node-pill-open-ring-input);
  }

  .flowdrop-workflow-node__pill--open.flowdrop-workflow-node__pill--output:has(
      + :global(.svelte-flow__handle.valid)
    ) {
    box-shadow: var(--fd-node-pill-open-ring-output);
  }

  /* Shape glyph (S # B [] {} ? T ()): what the port carries, colour-free, next to the handle. */
  .flowdrop-workflow-node__pill-sym {
    flex: none;
    min-width: var(--fd-node-pill-sym-min);
    margin: 0 var(--fd-node-pill-sym-gap) 0 0;
    font-family: var(--fd-font-mono);
    font-size: var(--fd-node-pill-sym-size);
    font-weight: var(--fd-node-pill-sym-weight);
    letter-spacing: -0.02em;
    text-align: center;
    color: color-mix(in srgb, var(--_c) var(--fd-node-pill-sym-mix), var(--fd-foreground));
  }

  .flowdrop-workflow-node__pill--output .flowdrop-workflow-node__pill-sym {
    margin: 0 0 0 var(--fd-node-pill-sym-gap);
  }

  .flowdrop-workflow-node__pill--open .flowdrop-workflow-node__pill-sym {
    color: var(--_c);
  }

  .flowdrop-workflow-node__pill-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    line-height: var(--fd-node-pill-height);
  }

  .flowdrop-workflow-node__pill :global(.flowdrop-workflow-node__pill-check) {
    flex: none;
    width: 14px;
    height: 14px;
    margin: 0 4px 0 0;
    color: var(--_c);
  }

  .flowdrop-workflow-node__pill--output :global(.flowdrop-workflow-node__pill-check) {
    margin: 0 0 0 4px;
  }

  /* A note on the first row of a card that has no ports at all. */
  .flowdrop-workflow-node__empty {
    position: absolute;
    left: var(--fd-node-header-pad-x);
    right: var(--fd-node-header-pad-x);
    margin: 0;
    transform: translateY(-50%);
    font-size: var(--fd-text-xs);
    line-height: 20px;
    color: var(--fd-muted-foreground);
  }

  .flowdrop-workflow-node__pill-required {
    flex: none;
    margin-left: 1px;
    color: var(--fd-node-pill-required);
  }

  /* Handles: placed from the geometry (inline top), centred on the card edge.
     Wired = filled with the type colour; open = outlined in it. Above the
     card's border ring (::after, z-index 1), so an open port's fill hides the
     border it sits on instead of letting it run through the ring. */
  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle) {
    z-index: 2;
    --fd-handle-fill: var(--_c);
    --fd-handle-border-color: var(--fd-handle-border);
  }

  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle--open) {
    --fd-handle-fill: var(--fd-node-bg);
    --fd-handle-border-color: var(--_c);
  }

  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle:hover::before) {
    background-color: var(--fd-handle-fill) !important;
    transform: scale(1.2);
  }

  :global(.flowdrop-workflow-node__handle:hover) {
    transform: translateY(-50%);
  }

  /* Exec pins: a blank interface tag (InterfaceTag's `[ >` shape) pointing the
     way the run flows. Not a circled triangle: that read as a play button.
     Filled ink when wired, outlined grey when open. An open pin shows only
     on a hovered, focused or selected card, or under a wire being dragged. Its
     halo (hover, ready to receive) is the same tag, larger: no round shadow. */
  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle--pin) {
    --_c: var(--fd-node-pin-wired);
    --fd-handle-fill: var(--_c);
    --_pin-solid: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 11'%3E%3Cpath d='M2.5 0H11l5 5.5-5 5.5H2.5A2.5 2.5 0 0 1 0 8.5v-6A2.5 2.5 0 0 1 2.5 0z'/%3E%3C/svg%3E");
    --_pin-mask: var(--_pin-solid);
    box-shadow: none;
    transition: opacity var(--fd-transition-normal);
  }

  :global(
    .svelte-flow
      .svelte-flow__handle.flowdrop-workflow-node__handle--pin.flowdrop-workflow-node__handle--open
  ) {
    --_c: var(--fd-node-pin-open);
    --_pin-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 11'%3E%3Cpath d='M2.5.75h8.1L15 5.5l-4.4 4.75H2.5A1.75 1.75 0 0 1 .75 8.5v-6A1.75 1.75 0 0 1 2.5.75z' fill='none' stroke='black' stroke-width='1.5' stroke-linejoin='round'/%3E%3C/svg%3E");
    opacity: 0;
  }

  .flowdrop-workflow-node:is(:hover, :focus-within)
    :global(.svelte-flow__handle.flowdrop-workflow-node__handle--pin),
  :global(.svelte-flow__node:is(.selected, :focus-visible))
    .flowdrop-workflow-node
    :global(.svelte-flow__handle.flowdrop-workflow-node__handle--pin),
  :global(
    .svelte-flow
      .svelte-flow__handle.flowdrop-workflow-node__handle--pin:is(
        .valid,
        .connectingfrom,
        .connectingto,
        .fd-drag--ready
      )
  ) {
    opacity: 1;
  }

  /* A pin ready to receive is drawn in ink, open or not. */
  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle--pin.fd-drag--ready) {
    --_c: var(--fd-node-pin-wired);
  }

  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle--pin::before) {
    width: var(--fd-node-pin-width);
    height: var(--fd-node-pin-size);
    border: none;
    border-radius: 0;
    mask: var(--_pin-mask) center / 100% 100% no-repeat;
  }

  :global(
    .svelte-flow
      .svelte-flow__handle.flowdrop-workflow-node__handle.flowdrop-workflow-node__handle--pin:hover::after
  ),
  :global(
    .svelte-flow
      .svelte-flow__handle.flowdrop-workflow-node__handle.flowdrop-workflow-node__handle--pin.fd-drag--ready::after
  ) {
    width: calc(var(--fd-node-pin-width) + var(--fd-node-halo-pad));
    height: calc(var(--fd-node-pin-size) + var(--fd-node-halo-pad));
    border-radius: 0;
    mask: var(--_pin-solid) center / 100% 100% no-repeat;
  }

  /* An open pin's outline is hollow: back it with the card fill so the card
     border it sits on does not show through. The halo (hover, ready) takes
     ::after over, as the rules below come later at equal specificity. */
  :global(
    .svelte-flow
      .svelte-flow__handle.flowdrop-workflow-node__handle--pin.flowdrop-workflow-node__handle--open::after
  ) {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: -1;
    translate: -50% -50%;
    width: var(--fd-node-pin-width);
    height: var(--fd-node-pin-size);
    background: var(--fd-node-bg);
    mask: var(--_pin-solid) center / 100% 100% no-repeat;
    pointer-events: none;
  }

  /* Outline and glyph tiers draw every wired handle as the same edge stub. */
  :global(
    :is([data-fd-zoom='outline'], [data-fd-zoom='glyph'])
      .svelte-flow
      .svelte-flow__handle.flowdrop-workflow-node__handle--pin::before
  ) {
    width: var(--fd-node-zoom-stub-width);
    height: var(--fd-node-zoom-stub-height);
    border-radius: var(--fd-node-zoom-stub-radius);
    mask: none;
  }

  /* ----- Wire drag: the ports that take the dragged type are ready to receive -----
     A halo in the port's own shape and colour, breathing slowly, and the open
     pill outlined as on hover. Every other port dulls, but stays a valid drop
     (the runtime may cast): the one under the wire comes back to full. */
  .flowdrop-workflow-node__pill.fd-drag--dull:not(:has(+ :global(.svelte-flow__handle.valid))),
  :global(
    .svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle.fd-drag--dull:not(.valid)
  ) {
    opacity: var(--fd-node-drag-dull-opacity);
  }

  .flowdrop-workflow-node__pill--open.fd-drag--ready {
    background: var(--fd-node-bg);
    color: var(--fd-foreground);
  }

  .flowdrop-workflow-node__pill--open.flowdrop-workflow-node__pill--input.fd-drag--ready {
    box-shadow: var(--fd-node-pill-open-ring-input);
  }

  .flowdrop-workflow-node__pill--open.flowdrop-workflow-node__pill--output.fd-drag--ready {
    box-shadow: var(--fd-node-pill-open-ring-output);
  }

  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle.fd-drag--ready::after),
  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle--pin:hover::after) {
    content: '';
    position: absolute;
    /* Centred by translate, not inset + auto margins: the halo is larger than
       the handle box, and an over-sized auto-margin box spills to the right. */
    top: 50%;
    left: 50%;
    z-index: -1;
    translate: -50% -50%;
    width: var(--fd-node-halo-size);
    height: var(--fd-node-halo-size);
    border-radius: var(--fd-radius-full);
    background: color-mix(in srgb, var(--_c) var(--fd-node-halo-mix), transparent);
    pointer-events: none;
  }

  :global(.svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle.fd-drag--ready::after) {
    animation: fd-node-breathe var(--fd-node-halo-breath) ease-in-out infinite alternate;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(
      .svelte-flow .svelte-flow__handle.flowdrop-workflow-node__handle.fd-drag--ready::after
    ) {
      animation: none;
    }
  }

  /* breathe in, breathe out (alternate) */
  @keyframes -global-fd-node-breathe {
    from {
      transform: scale(0.9);
      opacity: 0.45;
    }
    to {
      transform: scale(1.15);
      opacity: 1;
    }
  }

  /* ----- Zoom tiers (editor.zoomTiers): the same box, a different drawing -----
     Fixed flow px from the --fd-node-zoom-* tokens, never divided by the zoom:
     Svelte Flow scales the canvas and the drawing changes only at a tier
     boundary. Parts are hidden with `visibility`, never removed or resized, so
     every handle stays where it is and no edge moves.
     outline: the header with a one-line title, ports as unlabelled bars.
     glyph:   a solid category tile and a two-line title, centred.
     map:     a solid category block with a white glyph. */
  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__header {
    padding-right: var(--fd-node-zoom-outline-pad-end);
    column-gap: var(--fd-node-zoom-outline-gap);
  }

  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__title {
    grid-row: 1 / 3;
    align-self: center;
    display: block;
    font-size: var(--fd-node-zoom-outline-title-size);
    line-height: var(--fd-node-zoom-outline-title-line);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  :global([data-fd-zoom='map']) .flowdrop-workflow-node__title,
  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__kind,
  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node__kind,
  :global([data-fd-zoom='map']) .flowdrop-workflow-node__kind {
    display: none;
  }

  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__pill {
    width: var(--fd-node-zoom-bar-wired-width);
    height: var(--fd-node-zoom-bar-height);
    padding: 0;
    background: color-mix(in srgb, var(--_c) var(--fd-node-zoom-bar-wired-mix), var(--fd-node-bg));
    box-shadow: none;
  }

  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__pill > * {
    visibility: hidden;
  }

  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__pill--input {
    border-radius: 0 var(--fd-node-zoom-bar-radius) var(--fd-node-zoom-bar-radius) 0;
  }

  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__pill--output {
    border-radius: var(--fd-node-zoom-bar-radius) 0 0 var(--fd-node-zoom-bar-radius);
  }

  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__pill--open {
    width: var(--fd-node-zoom-bar-open-width);
    background: var(--fd-node-zoom-bar-open-bg);
  }

  :global([data-fd-zoom='outline']) .flowdrop-workflow-node__desc,
  :global([data-fd-zoom='outline']) .flowdrop-workflow-node :global(.flowdrop-node-config-btn) {
    visibility: hidden;
  }

  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node__header,
  :global([data-fd-zoom='map']) .flowdrop-workflow-node__header {
    inset: 0;
    height: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--fd-node-zoom-tile-gap);
    padding: 0 var(--fd-node-zoom-tile-pad);
    background: transparent;
    border-radius: inherit;
  }

  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node__tile,
  :global([data-fd-zoom='map']) .flowdrop-workflow-node__tile {
    display: flex;
    flex: none;
    width: var(--fd-node-zoom-tile-size);
    height: var(--fd-node-zoom-tile-size);
    margin: 0;
    align-self: center;
    border-radius: var(--fd-node-zoom-tile-radius);
    box-shadow: none;
  }

  :global([data-fd-zoom='glyph'])
    .flowdrop-workflow-node__tile
    :global(.flowdrop-workflow-node__icon),
  :global([data-fd-zoom='map'])
    .flowdrop-workflow-node__tile
    :global(.flowdrop-workflow-node__icon) {
    width: var(--fd-node-zoom-tile-glyph);
    height: var(--fd-node-zoom-tile-glyph);
  }

  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node__title {
    flex: 0 1 auto;
    align-self: center;
    max-width: var(--fd-node-zoom-title-max);
    overflow-wrap: break-word;
    font-size: var(--fd-node-zoom-title-size);
    line-height: var(--fd-node-zoom-title-leading);
    letter-spacing: var(--fd-node-zoom-title-tracking);
    text-align: left;
  }

  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node__pill,
  :global([data-fd-zoom='map']) .flowdrop-workflow-node__pill,
  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node__desc,
  :global([data-fd-zoom='map']) .flowdrop-workflow-node__desc,
  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node__empty,
  :global([data-fd-zoom='map']) .flowdrop-workflow-node__empty,
  :global([data-fd-zoom='glyph']) .flowdrop-workflow-node :global(.flowdrop-node-config-btn),
  :global([data-fd-zoom='map']) .flowdrop-workflow-node :global(.flowdrop-node-config-btn) {
    visibility: hidden;
  }

  :global([data-fd-zoom='map']) .flowdrop-workflow-node {
    --_ring: none;
    background-color: color-mix(
      in srgb,
      var(--_cat) var(--fd-node-zoom-map-mix),
      var(--fd-node-bg)
    );
  }

  :global([data-fd-zoom='map']) .flowdrop-workflow-node:not(.flowdrop-workflow-node--selected) {
    box-shadow: var(--fd-node-zoom-map-shadow);
  }

  :global([data-fd-zoom='map']) .flowdrop-workflow-node--error,
  :global([data-fd-zoom='map']) .flowdrop-workflow-node--problem-error {
    --_cat: var(--fd-error);
  }

  :global([data-fd-zoom='map']) .flowdrop-workflow-node__tile {
    width: var(--fd-node-zoom-map-tile-size);
    height: var(--fd-node-zoom-map-tile-size);
    border-radius: var(--fd-node-zoom-map-tile-radius);
    background: color-mix(in srgb, var(--_cat) var(--fd-node-zoom-map-tile-mix), transparent);
    box-shadow: none;
  }

  :global([data-fd-zoom='map'])
    .flowdrop-workflow-node__tile
    :global(.flowdrop-workflow-node__icon) {
    width: var(--fd-node-zoom-map-glyph);
    height: var(--fd-node-zoom-map-glyph);
  }

  /* Reveal the NodeConfigButton (gear) when the node is hovered. */
  .flowdrop-workflow-node:hover {
    --fd-config-btn-opacity: 1;
  }
</style>
