<!--
  @component
  A square node that shows only its icon, with the ports on its edges.

  Port rendering:
  - Exposure (`data.config.ports`, falling back to each port's `exposedByDefault`) decides
    which ports render. A port that is not exposed is hidden.
  - Order: `data.config.ports` overrides the metadata default (`displayOrder`); ports it does
    not list follow in the default order.

  **Use it for** a node type that declares `type: "square"`, where the icon says enough.
  **Not for** a node that needs a title or a description; use `WorkflowNode`.
-->

<script lang="ts">
  import { getNodeWords } from '$lib/utils/nodeWords.js';
  import { Position, Handle } from '@xyflow/svelte';
  import type {
    ConfigValues,
    NodeMetadata,
    NodeExtensions,
    NodePort,
    DynamicPort,
    PortsConfig
  } from '../../types/index.js';
  import { dynamicPortToNodePort } from '../../types/index.js';
  import Icon from '../../icons/Icon.svelte';
  import { getPortColorToken, getCategoryColorToken } from '$lib/utils/colors.js';
  import { getNodeIcon } from '../../utils/icons.js';
  import { getInstance } from '../../stores/getInstance.svelte.js';
  import { orderPortsFor, isPortVisible } from '../../utils/portUtils.js';
  import { computeShapeGeometry, SHAPE_MIN_SIZE } from '../../utils/nodeGeometry.js';
  import { buildHandleId } from '$lib/utils/handleIds.js';
  import { interfaceBoundTooltip } from '$lib/utils/workflowInterface.js';
  import NodeConfigButton from './NodeConfigButton.svelte';
  import NodeProblemMark from './NodeProblemMark.svelte';
  import AlertCircleIcon from '../icons/AlertCircleIcon.svelte';

  interface Props {
    /** The node's id on the canvas. */
    id: string;
    /** The node: label, config (`ports`, dynamic ports) and node type. */
    data: {
      label: string;
      config: ConfigValues;
      metadata: NodeMetadata;
      extensions?: NodeExtensions;
      onConfigOpen?: (node: {
        id: string;
        type: string;
        data: { label: string; config: ConfigValues; metadata: NodeMetadata };
      }) => void;
    };
    /** Whether the node is selected. A selected node draws its selection border and keeps the config gear visible. */
    selected?: boolean;
    /** Not passed by the editor: run state is drawn by `NodeStatusOverlay`. */
    isProcessing?: boolean;
    /** Not passed by the editor: run state is drawn by `NodeStatusOverlay`. */
    isError?: boolean;
  }

  let props: Props = $props();

  const fd = getInstance();
  const words = getNodeWords(fd);
  const checker = fd.portCompatibility;

  /** Handle ids bound to a `workflow.interface` entry — see workflowStore. */
  const boundHandles = $derived(fd.workflow.interfaceBoundHandles);

  /**
   * Per-instance port order + exposure, in config. Order overrides the metadata
   * default; exposure is semantic (a not-exposed port is hidden, not wireable,
   * not runtime-overridable).
   */
  const portsConfig = $derived((props.data.config?.ports as PortsConfig | undefined) ?? {});

  /**
   * Get icon using the same resolution as WorkflowNode
   * Uses getNodeIcon utility with category fallback
   */
  let squareIcon = $derived(
    getNodeIcon(fd.categories, props.data.metadata?.icon, props.data.metadata?.category)
  );

  /**
   * Get icon color using category-based color tokens for consistency
   * Falls back to primary color if category not available
   */
  let squareColor = $derived(getCategoryColorToken(fd.categories, props.data.metadata?.category));

  // Handle configuration sidebar - now using global ConfigSidebar
  function openConfigSidebar(): void {
    if (props.data.onConfigOpen) {
      // Create a WorkflowNodeType-like object for the global ConfigSidebar
      const nodeForConfig = {
        id: props.id,
        type: 'square',
        data: props.data
      };
      props.data.onConfigOpen(nodeForConfig);
    }
  }

  // Handle double-click to open config
  function handleDoubleClick(): void {
    openConfigSidebar();
  }

  // Handle single click to open config
  function handleClick(): void {
    openConfigSidebar();
  }

  const dynamicInputs = $derived(
    ((props.data.config?.dynamicInputs as DynamicPort[]) || []).map((port) =>
      dynamicPortToNodePort(port, 'input')
    )
  );

  const dynamicOutputs = $derived(
    ((props.data.config?.dynamicOutputs as DynamicPort[]) || []).map((port) =>
      dynamicPortToNodePort(port, 'output')
    )
  );

  /**
   * All visible input ports in user-defined order.
   */
  const visibleInputPorts = $derived(
    orderPortsFor(
      [...(props.data.metadata?.inputs ?? []), ...dynamicInputs],
      portsConfig.inputs
    ).filter((p: NodePort) => isPortVisible(p, 'input', portsConfig))
  );

  /**
   * All visible output ports in user-defined order.
   */
  const visibleOutputPorts = $derived(
    orderPortsFor(
      [...(props.data.metadata?.outputs ?? []), ...dynamicOutputs],
      portsConfig.outputs
    ).filter((p: NodePort) => isPortVisible(p, 'output', portsConfig))
  );

  /**
   * The box and the handles, from the shared geometry: the slot is 80 wide and a
   * multiple of 40 tall, the visible square (80 × 80) sits centred in it, and
   * every handle centre is a multiple of 20 from the top.
   */
  const geometry = $derived(
    computeShapeGeometry({
      inputs: visibleInputPorts,
      outputs: visibleOutputPorts,
      width: SHAPE_MIN_SIZE
    })
  );
  const inputHandles = $derived(geometry.handles.filter((h) => h.direction === 'input'));
  /** Handle ids with an edge on them: the zoom tiers hide the open ones. */
  const wired = $derived(fd.workflow.wiredHandles(props.id));
  const outputHandles = $derived(geometry.handles.filter((h) => h.direction === 'output'));
</script>

<!-- Input Handles: 1 port centered at 40px; N ports at 20px start, 40px gap -->
{#each inputHandles as h (h.portId)}
  {@const port = h.port}
  {@const boundEntry = boundHandles.get(buildHandleId(props.id, 'input', port.id))}
  <Handle
    type="target"
    position={Position.Left}
    title={fd.workflowInterface ? interfaceBoundTooltip(boundEntry) : undefined}
    style="--fd-handle-fill: var(--fd-port-skin-color, {getPortColorToken(
      checker,
      port
    )}); --fd-handle-border-color: var(--fd-handle-border); top: {h.y}px; transform: translateY(-50%); z-index: 30;"
    id={`${props.id}-input-${port.id}`}
    class={wired.has(`${props.id}-input-${port.id}`) ? undefined : 'fd-handle--open'}
  />
{/each}

<!-- Square Node: outer is a transparent bounding box (height grows with ports so
     handles anchor in-bounds); the visible square inside stays a fixed 80×80. -->
<!-- Presentational: focus, keyboard and selection live on xyflow's node wrapper
     (see UniversalNode, which maps Enter/Space to opening config). click/
     double-click are mouse conveniences. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
  class="flowdrop-square-node"
  class:flowdrop-square-node--selected={props.selected}
  class:flowdrop-square-node--processing={props.isProcessing}
  class:flowdrop-square-node--error={props.isError}
  style="width: {geometry.width}px; height: {geometry.height}px"
  onclick={handleClick}
  ondblclick={handleDoubleClick}
>
  <!-- The visible, themed square — fixed 80×80, vertically centered in the slot -->
  <div class="flowdrop-square-node__square" style="--_cat: {squareColor};">
    <!-- Square Layout: Always compact with centered icon in squircle wrapper -->
    <div class="flowdrop-square-node__compact-content">
      <!-- Squircle icon — visibility controlled by --fd-node-icon-display -->
      <div
        class="flowdrop-square-node__icon-wrapper"
        style="--_icon-color: {squareColor}"
        data-fd-glyph
      >
        <Icon replaceable icon={squareIcon} class="flowdrop-square-node__icon" />
      </div>
      <!-- Circle dot — visibility controlled by --fd-node-circle-display -->
      <span
        class="flowdrop-square-node__color-dot"
        style="background: {getCategoryColorToken(fd.categories, props.data.metadata?.category)}"
      ></span>
    </div>

    <!-- The Doctor's mark: a badge on the tile's bottom-right, clear of the ports, the gear and the top edge. -->
    <NodeProblemMark />

    <!-- Processing indicator -->
    {#if props.isProcessing}
      <div class="flowdrop-square-node__processing">
        <div class="flowdrop-square-node__spinner"></div>
      </div>
    {/if}

    <!-- Error indicator -->
    {#if props.isError}
      <div class="flowdrop-square-node__error">
        <AlertCircleIcon />
      </div>
    {/if}

    <!-- Config button -->
    <!-- Above the square, as on TerminalNode: the corners carry the ports. -->
    <NodeConfigButton
      onclick={openConfigSidebar}
      title={words.configure({ data: props.data })}
      placement="top-center"
    />
  </div>
</div>

<!-- Output Handles: 1 port centered at 40px; N ports at 20px start, 40px gap -->
{#each outputHandles as h (h.portId)}
  {@const port = h.port}
  {@const boundEntry = boundHandles.get(buildHandleId(props.id, 'output', port.id))}
  <Handle
    type="source"
    position={Position.Right}
    title={fd.workflowInterface ? interfaceBoundTooltip(boundEntry) : undefined}
    style="--fd-handle-fill: var(--fd-port-skin-color, {getPortColorToken(
      checker,
      port
    )}); --fd-handle-border-color: var(--fd-handle-border); top: {h.y}px; transform: translateY(-50%); z-index: 30;"
    id={`${props.id}-output-${port.id}`}
    class={wired.has(`${props.id}-output-${port.id}`) ? undefined : 'fd-handle--open'}
  />
{/each}

<style>
  /* Transparent slot: defines the node's bounding box so handles anchor
     consistently (height grows with port count), while the square sits fixed
     and vertically centered inside. */
  .flowdrop-square-node {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    z-index: 10;
    color: var(--fd-foreground);
  }

  /* The visible, themed square — fixed 80×80, never expands. */
  .flowdrop-square-node__square {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 80px;
    height: 80px;
    background-color: var(--fd-node-bg);
    backdrop-filter: var(--fd-node-backdrop-filter);
    border-radius: var(--fd-node-radius);
    box-shadow: var(--fd-node-shadow);
    transition: all var(--fd-transition-fast);
    color: var(--fd-foreground);
    --_border: var(--fd-node-border);
  }

  /* The border is drawn inside the box, so it never adds to the 80px. */
  .flowdrop-square-node__square::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 var(--fd-node-border-width) var(--_border);
    pointer-events: none;
  }

  .flowdrop-square-node:hover .flowdrop-square-node__square {
    box-shadow: var(--fd-node-shadow-hover);
    --_border: var(--fd-node-border-hover);
  }

  .flowdrop-square-node--selected .flowdrop-square-node__square {
    box-shadow:
      0 0 0 var(--fd-node-selected-edge) var(--fd-node-selected-border),
      0 0 0 calc(var(--fd-node-selected-edge) + var(--fd-node-selected-ring-width))
        var(--fd-node-selected-ring),
      var(--fd-node-shadow-hover);
    --_border: var(--fd-node-selected-border);
  }

  .flowdrop-square-node--selected:hover .flowdrop-square-node__square {
    box-shadow:
      0 0 0 var(--fd-node-selected-edge) var(--fd-node-selected-border),
      0 0 0 calc(var(--fd-node-selected-edge) + var(--fd-node-selected-ring-width))
        var(--fd-node-selected-ring),
      var(--fd-node-shadow-hover);
    --_border: var(--fd-node-selected-border);
  }

  /* Focus ring is centralized in base.css (drawn on the .svelte-flow__node
     wrapper, which is the focusable element). */

  .flowdrop-square-node--processing {
    opacity: 0.7;
  }

  .flowdrop-square-node--error .flowdrop-square-node__square {
    --_border: var(--fd-error);
    background-color: var(--fd-error-muted) !important;
  }

  /* The Doctor's mark, centred at the top of the square just below the gear that
     floats above it (as on TerminalNode): in the middle of the band between the
     square's edge and the 48px icon tile. A disc in the card colour keeps it
     legible where it meets the border. */
  .flowdrop-square-node__square :global(.fd-node-problem) {
    position: absolute;
    top: calc((16px - var(--fd-node-problem-size)) / 2);
    left: 50%;
    right: auto;
    translate: -50% 0;
    transform-origin: top center;
    z-index: 2;
    border-radius: var(--fd-radius-full);
    background: var(--fd-node-bg);
    outline: 1px solid var(--fd-node-bg);
  }

  /* Compact layout styles */
  .flowdrop-square-node__compact-content {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
  }

  /* Squircle icon wrapper - px (not rem) so the icon stays grid-locked
     regardless of root font-size */
  .flowdrop-square-node__icon-wrapper {
    display: var(--fd-node-icon-display, flex);
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--_icon-color) var(--fd-node-icon-bg-opacity), transparent);
    flex-shrink: 0;
    transition: all var(--fd-transition-normal);
  }

  .flowdrop-square-node:hover .flowdrop-square-node__icon-wrapper {
    background: color-mix(
      in srgb,
      var(--_icon-color) var(--fd-node-icon-bg-opacity-hover),
      transparent
    );
    transform: scale(1.05);
  }

  .flowdrop-square-node__icon-wrapper :global(.flowdrop-square-node__icon) {
    width: 28px;
    height: 28px;
    color: var(--fd-node-icon);
  }

  /* Circle dot icon — shown in minimal skin via --fd-node-circle-display */
  .flowdrop-square-node__color-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
    display: var(--fd-node-circle-display, none);
  }

  .flowdrop-square-node__processing {
    position: absolute;
    top: 4px;
    right: 4px;
  }

  .flowdrop-square-node__spinner {
    width: 12px;
    height: 12px;
    border: 1px solid color-mix(in srgb, var(--fd-foreground) 30%, transparent);
    border-top: 1px solid var(--fd-foreground);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  .flowdrop-square-node__error {
    position: absolute;
    top: 4px;
    right: 4px;
    color: var(--fd-error);
  }

  .flowdrop-square-node__error :global(svg) {
    width: 12px;
    height: 12px;
  }

  /* ----- Zoom tiers (editor.zoomTiers): see NodeCard. The 80px square has no
     title or ports to draw, so outline keeps the full square; glyph shows the
     solid tile on the card; map fills the square with its category and a white
     glyph. Fixed flow px. ----- */
  :global([data-fd-zoom='outline']) .flowdrop-square-node :global(.flowdrop-node-config-btn),
  :global([data-fd-zoom='glyph']) .flowdrop-square-node :global(.flowdrop-node-config-btn),
  :global([data-fd-zoom='map']) .flowdrop-square-node :global(.flowdrop-node-config-btn) {
    visibility: hidden;
  }

  :global([data-fd-zoom='glyph']) .flowdrop-square-node__icon-wrapper,
  :global([data-fd-zoom='map']) .flowdrop-square-node__icon-wrapper {
    display: flex;
    width: var(--fd-node-zoom-tile-size);
    height: var(--fd-node-zoom-tile-size);
    border-radius: var(--fd-node-zoom-tile-radius);
    background: var(--_cat);
    transform: none;
  }

  :global([data-fd-zoom='glyph'])
    .flowdrop-square-node__icon-wrapper
    :global(.flowdrop-square-node__icon),
  :global([data-fd-zoom='map'])
    .flowdrop-square-node__icon-wrapper
    :global(.flowdrop-square-node__icon) {
    width: var(--fd-node-zoom-tile-glyph);
    height: var(--fd-node-zoom-tile-glyph);
    color: var(--fd-node-tile-fg);
  }

  :global([data-fd-zoom='glyph']) .flowdrop-square-node__color-dot,
  :global([data-fd-zoom='map']) .flowdrop-square-node__color-dot {
    display: none;
  }

  :global([data-fd-zoom='map'])
    .flowdrop-square-node:not(.flowdrop-square-node--selected)
    .flowdrop-square-node__square {
    box-shadow: var(--fd-node-zoom-map-shadow);
  }

  :global([data-fd-zoom='map']) .flowdrop-square-node__square {
    background-color: color-mix(
      in srgb,
      var(--_cat) var(--fd-node-zoom-map-mix),
      var(--fd-node-bg)
    );
  }

  :global([data-fd-zoom='map']) .flowdrop-square-node--error .flowdrop-square-node__square {
    --_cat: var(--fd-error);
  }

  :global([data-fd-zoom='map']) .flowdrop-square-node__icon-wrapper {
    width: var(--fd-node-zoom-map-tile-size);
    height: var(--fd-node-zoom-map-tile-size);
    border-radius: var(--fd-node-zoom-map-tile-radius);
    background: color-mix(in srgb, var(--_cat) var(--fd-node-zoom-map-tile-mix), transparent);
  }

  :global([data-fd-zoom='map'])
    .flowdrop-square-node__icon-wrapper
    :global(.flowdrop-square-node__icon) {
    width: var(--fd-node-zoom-map-glyph);
    height: var(--fd-node-zoom-map-glyph);
  }

  /* Reveal the NodeConfigButton (gear) when the node is hovered. */
  .flowdrop-square-node:hover {
    --fd-config-btn-opacity: 1;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* Handle: 20px/12px from base.css; position offsets for 20px handle */
  :global(.svelte-flow__node-square .svelte-flow__handle) {
    z-index: 20 !important;
    pointer-events: auto !important;
  }

  :global(.svelte-flow__node-square .svelte-flow__handle:hover) {
    transform: translateY(-50%) scale(1.2) !important;
  }
</style>
