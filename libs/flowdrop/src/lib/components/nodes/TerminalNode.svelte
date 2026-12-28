<!--
  @component
  A circle for a workflow's start, end or exit.

  The variant comes from `config.variant`, then from the node type's tags, then from its
  id or name:
  - start: green with a play icon, output only.
  - end: grey with a stop icon, input only.
  - exit: red with a cross, input only. For an early stop, for example on an error.

  **Use it for** a node type that declares `type: "terminal"`.
  **Not for** a step in the middle of a flow; use `WorkflowNode`.
-->

<script lang="ts">
  import { getNodeWords } from '$lib/utils/nodeWords.js';
  import { Position, Handle } from '@xyflow/svelte';
  import type {
    ConfigValues,
    NodeMetadata,
    NodeExtensions,
    NodePort,
    PortsConfig
  } from '../../types/index.js';
  import Icon from '../../icons/Icon.svelte';
  import NodeConfigButton from './NodeConfigButton.svelte';
  import NodeProblemMark from './NodeProblemMark.svelte';
  import { getPortColorToken, getCategoryColorToken } from '$lib/utils/colors.js';
  import { getNodeIcon } from '../../utils/icons.js';
  import { computeShapeGeometry } from '../../utils/nodeGeometry.js';
  import { orderPortsFor, isPortVisible } from '../../utils/portUtils.js';
  import { buildHandleId } from '$lib/utils/handleIds.js';
  import { interfaceBoundTooltip } from '$lib/utils/workflowInterface.js';
  import { getInstance } from '../../stores/getInstance.svelte.js';

  /**
   * Terminal node variant types
   */
  type TerminalVariant = 'start' | 'end' | 'exit';

  /**
   * Configuration for each terminal variant
   */
  interface VariantConfig {
    /** Default icon for this variant */
    icon: string;
    /** Default color for this variant */
    color: string;
    /** Default label for this variant */
    label: string;
    /** Whether this variant has input handles */
    hasInputs: boolean;
    /** Whether this variant has output handles */
    hasOutputs: boolean;
  }

  /**
   * Variant configurations mapping
   */
  const VARIANT_CONFIGS: Record<TerminalVariant, VariantConfig> = {
    start: {
      icon: 'mdi:play-circle',
      color: 'var(--fd-node-emerald)',
      label: 'Start',
      hasInputs: false,
      hasOutputs: true
    },
    end: {
      icon: 'mdi:stop-circle',
      color: 'var(--fd-node-slate)',
      label: 'End',
      hasInputs: true,
      hasOutputs: false
    },
    exit: {
      icon: 'mdi:close-circle',
      color: 'var(--fd-node-red)',
      label: 'Exit',
      hasInputs: true,
      hasOutputs: false
    }
  };

  interface Props {
    /** The node's id on the canvas. */
    id: string;
    /** The node: label, config (`variant`) and node type. */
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
   * Determine terminal variant from config or metadata
   * Priority: config.variant > metadata tag detection > default to "start"
   */
  function getVariant(): TerminalVariant {
    // Check config first
    const configVariant = props.data.config?.variant as string | undefined;
    if (configVariant && configVariant in VARIANT_CONFIGS) {
      return configVariant as TerminalVariant;
    }

    // Check metadata tags for variant hints
    const tags = props.data.metadata?.tags || [];
    if (tags.includes('start') || tags.includes('entry')) {
      return 'start';
    }
    if (tags.includes('exit') || tags.includes('abort') || tags.includes('error')) {
      return 'exit';
    }
    if (tags.includes('end') || tags.includes('finish') || tags.includes('complete')) {
      return 'end';
    }

    // Check metadata id/name for hints
    const idLower = (props.data.metadata?.node_type_id || '').toLowerCase();
    const nameLower = (props.data.metadata?.name || '').toLowerCase();
    if (idLower.includes('start') || nameLower.includes('start')) {
      return 'start';
    }
    if (
      idLower.includes('exit') ||
      idLower.includes('abort') ||
      nameLower.includes('exit') ||
      nameLower.includes('abort')
    ) {
      return 'exit';
    }
    if (idLower.includes('end') || nameLower.includes('end')) {
      return 'end';
    }

    // Default to start
    return 'start';
  }

  let variant = $derived(getVariant());

  /**
   * Get current variant configuration
   */
  let variantConfig = $derived(VARIANT_CONFIGS[variant]);

  /**
   * Per-instance port order + exposure, in config. Order overrides the metadata
   * default; exposure is semantic (a not-exposed port is hidden, not wireable,
   * not runtime-overridable).
   */
  const portsConfig = $derived((props.data.config?.ports as PortsConfig | undefined) ?? {});

  /**
   * Get icon using the same resolution as WorkflowNode
   * Uses getNodeIcon utility with category fallback, or variant default
   */
  let terminalIcon = $derived(
    props.data.metadata?.icon
      ? getNodeIcon(fd.categories, props.data.metadata.icon, props.data.metadata?.category)
      : variantConfig.icon
  );

  /**
   * Get color using category-based color tokens for consistency
   * Falls back to variant default color if category not available
   */
  let terminalColor = $derived(
    props.data.metadata?.category
      ? getCategoryColorToken(fd.categories, props.data.metadata.category)
      : variantConfig.color
  );

  /**
   * Instance-specific title override from config.
   * Falls back to the original label if not set.
   * This allows users to customize the node title per-instance via config.
   */
  const displayTitle = $derived(
    (props.data.config?.instanceTitle as string) ||
      props.data.label ||
      props.data.metadata?.name ||
      variantConfig.label
  );

  /**
   * Instance-specific description override from config.
   * Falls back to the metadata description if not set.
   * This allows users to customize the node description per-instance via config.
   */
  const displayDescription = $derived(
    (props.data.config?.instanceDescription as string) || props.data.metadata?.description || ''
  );

  /**
   * Check if metadata explicitly defines inputs (including empty array)
   * This allows API to control ports:
   * - undefined: use variant default
   * - []: explicitly no inputs
   * - [{...}]: use these inputs
   */
  let hasExplicitInputs = $derived(Array.isArray(props.data.metadata?.inputs));

  /**
   * Check if metadata explicitly defines outputs (including empty array)
   */
  let hasExplicitOutputs = $derived(Array.isArray(props.data.metadata?.outputs));

  /**
   * Default trigger input port for end/exit nodes
   */
  const DEFAULT_INPUT_PORT = {
    id: 'trigger',
    name: 'Trigger',
    type: 'input' as const,
    dataType: 'trigger',
    description: 'Workflow trigger input'
  };

  /**
   * Default trigger output port for start nodes
   */
  const DEFAULT_OUTPUT_PORT = {
    id: 'trigger',
    name: 'Trigger',
    type: 'output' as const,
    dataType: 'trigger',
    description: 'Workflow trigger output'
  };

  /**
   * Get input ports from metadata or create default trigger input
   * Priority:
   * 1. If metadata.inputs is defined (even empty array), use it exactly
   * 2. Otherwise, use variant default (trigger port for end/exit)
   */
  let inputPorts = $derived(
    hasExplicitInputs
      ? props.data.metadata.inputs
      : variantConfig.hasInputs
        ? [DEFAULT_INPUT_PORT]
        : []
  );

  /**
   * Get output ports from metadata or create default trigger output
   * Priority:
   * 1. If metadata.outputs is defined (even empty array), use it exactly
   * 2. Otherwise, use variant default (trigger port for start)
   */
  let outputPorts = $derived(
    hasExplicitOutputs
      ? props.data.metadata.outputs
      : variantConfig.hasOutputs
        ? [DEFAULT_OUTPUT_PORT]
        : []
  );

  /**
   * Exposed input ports, in effective order.
   */
  let visibleInputPorts = $derived(
    orderPortsFor(inputPorts, portsConfig.inputs).filter((port: NodePort) =>
      isPortVisible(port, 'input', portsConfig)
    )
  );

  /**
   * Exposed output ports, in effective order.
   */
  let visibleOutputPorts = $derived(
    orderPortsFor(outputPorts, portsConfig.outputs).filter((port: NodePort) =>
      isPortVisible(port, 'output', portsConfig)
    )
  );

  /**
   * The circle and its handles, from the shared geometry. The circle is as wide
   * as it is tall (80, or 40 per port beyond two), every handle centre is a
   * multiple of 20 from the top, and each handle sits on the circle's edge at
   * that height. Only the y is on the grid; the x follows the arc.
   */
  const geometry = $derived(
    computeShapeGeometry({ inputs: visibleInputPorts, outputs: visibleOutputPorts })
  );
  const diameter = $derived(geometry.height);
  /** Handle ids with an edge on them: the zoom tiers hide the open ones. */
  const wired = $derived(fd.workflow.wiredHandles(props.id));
  function arcX(y: number, direction: 'input' | 'output'): number {
    const r = diameter / 2;
    const inset = r - Math.sqrt(Math.max(r * r - (y - r) ** 2, 0));
    return direction === 'input' ? inset : diameter - inset;
  }
  const inputHandles = $derived(geometry.handles.filter((h) => h.direction === 'input'));
  const outputHandles = $derived(geometry.handles.filter((h) => h.direction === 'output'));

  /**
   * Handle configuration sidebar - using global ConfigSidebar
   */
  function openConfigSidebar(): void {
    if (props.data.onConfigOpen) {
      const nodeForConfig = {
        id: props.id,
        type: 'terminal',
        data: props.data
      };
      props.data.onConfigOpen(nodeForConfig);
    }
  }

  /**
   * Handle double-click to open config
   */
  function handleDoubleClick(): void {
    openConfigSidebar();
  }
</script>

<!-- Terminal Node -->
<!-- Presentational: focus, keyboard and selection live on xyflow's node
     wrapper (see UniversalNode). double-click is a mouse convenience. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="flowdrop-terminal-node"
  class:flowdrop-terminal-node--selected={props.selected}
  class:flowdrop-terminal-node--processing={props.isProcessing}
  class:flowdrop-terminal-node--error={props.isError}
  class:flowdrop-terminal-node--start={variant === 'start'}
  class:flowdrop-terminal-node--end={variant === 'end'}
  class:flowdrop-terminal-node--exit={variant === 'exit'}
  style="--terminal-color: {terminalColor}; --_cat: {terminalColor}; --_d: {diameter}px;"
  ondblclick={handleDoubleClick}
>
  <!-- Config button at top -->
  <NodeConfigButton
    onclick={openConfigSidebar}
    title={words.configure({ data: props.data })}
    placement="top-center"
  />

  <!-- Circle wrapper for proper handle positioning -->
  <div class="flowdrop-terminal-node__circle-wrapper">
    <!-- Input Handles (for end/exit variants) -->
    {#each inputHandles as h (h.portId)}
      {@const port = h.port}
      {@const boundEntry = boundHandles.get(buildHandleId(props.id, 'input', port.id))}
      <Handle
        type="target"
        position={Position.Left}
        title={fd.workflowInterface ? interfaceBoundTooltip(boundEntry) : undefined}
        style="--fd-handle-fill: {getPortColorToken(
          checker,
          port
        )}; --fd-handle-border-color: var(--fd-handle-border); left: {arcX(
          h.y,
          'input'
        )}px; top: {h.y}px; transform: translate(-50%, -50%); z-index: 30;"
        id={`${props.id}-input-${port.id}`}
        class={wired.has(`${props.id}-input-${port.id}`) ? undefined : 'fd-handle--open'}
      />
    {/each}

    <NodeProblemMark />

    <!-- Circular content with icon in squircle wrapper -->
    <div class="flowdrop-terminal-node__content">
      <div
        class="flowdrop-terminal-node__icon-wrapper"
        style="--_icon-color: {terminalColor}"
        data-fd-glyph
      >
        <Icon replaceable icon={terminalIcon} class="flowdrop-terminal-node__icon" />
      </div>
    </div>

    <!-- Output Handles (for start variant) -->
    {#each outputHandles as h (h.portId)}
      {@const port = h.port}
      {@const boundEntry = boundHandles.get(buildHandleId(props.id, 'output', port.id))}
      <Handle
        type="source"
        position={Position.Right}
        id={`${props.id}-output-${port.id}`}
        class={wired.has(`${props.id}-output-${port.id}`) ? undefined : 'fd-handle--open'}
        title={fd.workflowInterface ? interfaceBoundTooltip(boundEntry) : undefined}
        style="--fd-handle-fill: {getPortColorToken(
          checker,
          port
        )}; --fd-handle-border-color: var(--fd-handle-border); left: {arcX(
          h.y,
          'output'
        )}px; top: {h.y}px; transform: translate(-50%, -50%); z-index: 30;"
      />
    {/each}
  </div>

  <!-- Label and description below the circle -->
  <div class="flowdrop-terminal-node__label-container">
    <div class="flowdrop-terminal-node__label" data-fd-title>
      {displayTitle}
    </div>
    {#if displayDescription}
      <div class="flowdrop-terminal-node__description">
        {displayDescription}
      </div>
    {/if}
  </div>

  <!-- Processing indicator -->
  {#if props.isProcessing}
    <div class="flowdrop-terminal-node__processing">
      <div class="flowdrop-terminal-node__spinner"></div>
    </div>
  {/if}

  <!-- Error indicator -->
  {#if props.isError}
    <div class="flowdrop-terminal-node__error">
      <Icon icon="mdi:alert-circle" class="flowdrop-terminal-node__error-icon" />
    </div>
  {/if}
</div>

<style>
  /* The box is the circle plus a 40px label strip, so it is a multiple of 20
     both ways; the label hangs centred below the circle and may be wider than
     the box. */
  .flowdrop-terminal-node {
    position: relative;
    width: var(--_d);
    height: calc(var(--_d) + 40px);
    cursor: pointer;
    transition: all var(--fd-transition-normal);
    z-index: 10;
    color: var(--fd-foreground);
  }

  /* Wrapper for circle and handles - ensures handles are vertically centered to circle */
  .flowdrop-terminal-node__circle-wrapper {
    position: relative;
    width: var(--_d);
    height: var(--_d);
  }

  .flowdrop-terminal-node__content {
    box-sizing: border-box;
    width: var(--_d);
    height: var(--_d);
    background-color: var(--fd-node-terminal-bg);
    border: var(--fd-node-terminal-border-width) solid
      var(--fd-node-terminal-border-color, var(--terminal-color, var(--fd-muted-foreground)));
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: var(--fd-node-shadow);
    transition: all var(--fd-transition-normal);
  }

  .flowdrop-terminal-node:hover .flowdrop-terminal-node__content {
    box-shadow: var(--fd-node-shadow-hover);
    transform: scale(1.05);
  }

  .flowdrop-terminal-node--selected .flowdrop-terminal-node__content {
    box-shadow:
      var(--fd-node-shadow-hover),
      0 0 0 var(--fd-node-selected-edge) var(--fd-node-selected-border),
      0 0 0 calc(var(--fd-node-selected-edge) + var(--fd-node-terminal-ring-width))
        var(--fd-node-terminal-ring);
    border-color: var(--fd-node-selected-border);
  }

  .flowdrop-terminal-node--selected:hover .flowdrop-terminal-node__content {
    box-shadow:
      var(--fd-node-shadow-hover),
      0 0 0 var(--fd-node-selected-edge) var(--fd-node-selected-border),
      0 0 0 calc(var(--fd-node-selected-edge) + var(--fd-node-terminal-ring-width))
        var(--fd-node-terminal-ring);
    border-color: var(--fd-node-selected-border);
    transform: scale(1.05);
  }

  /* Focus ring is centralized in base.css (drawn on the .svelte-flow__node
     wrapper, which is the focusable element). */

  .flowdrop-terminal-node--processing .flowdrop-terminal-node__content {
    opacity: 0.7;
  }

  .flowdrop-terminal-node--error .flowdrop-terminal-node__content {
    border-color: var(--fd-error) !important;
    background-color: var(--fd-error-muted) !important;
  }

  /* Variant-specific glow effects */
  .flowdrop-terminal-node--start .flowdrop-terminal-node__content {
    box-shadow: var(
      --fd-node-terminal-shadow,
      0 4px 6px -1px color-mix(in srgb, var(--fd-success) 20%, transparent),
      0 2px 4px -1px color-mix(in srgb, var(--fd-success) 10%, transparent)
    );
  }

  .flowdrop-terminal-node--start:hover .flowdrop-terminal-node__content {
    box-shadow: var(
      --fd-node-terminal-shadow-hover,
      0 10px 15px -3px color-mix(in srgb, var(--fd-success) 30%, transparent),
      0 4px 6px -2px color-mix(in srgb, var(--fd-success) 15%, transparent)
    );
  }

  .flowdrop-terminal-node--start.flowdrop-terminal-node--selected:hover
    .flowdrop-terminal-node__content {
    box-shadow:
      var(
        --fd-node-terminal-shadow-hover,
        0 10px 15px -3px color-mix(in srgb, var(--fd-success) 30%, transparent),
        0 4px 6px -2px color-mix(in srgb, var(--fd-success) 15%, transparent)
      ),
      0 0 0 var(--fd-node-selected-edge) var(--fd-node-selected-border),
      0 0 0 calc(var(--fd-node-selected-edge) + var(--fd-node-terminal-ring-width))
        var(--fd-node-terminal-ring);
  }

  .flowdrop-terminal-node--exit .flowdrop-terminal-node__content {
    box-shadow: var(
      --fd-node-terminal-shadow,
      0 4px 6px -1px color-mix(in srgb, var(--fd-error) 20%, transparent),
      0 2px 4px -1px color-mix(in srgb, var(--fd-error) 10%, transparent)
    );
  }

  .flowdrop-terminal-node--exit:hover .flowdrop-terminal-node__content {
    box-shadow: var(
      --fd-node-terminal-shadow-hover,
      0 10px 15px -3px color-mix(in srgb, var(--fd-error) 30%, transparent),
      0 4px 6px -2px color-mix(in srgb, var(--fd-error) 15%, transparent)
    );
  }

  .flowdrop-terminal-node--exit.flowdrop-terminal-node--selected:hover
    .flowdrop-terminal-node__content {
    box-shadow:
      var(
        --fd-node-terminal-shadow-hover,
        0 10px 15px -3px color-mix(in srgb, var(--fd-error) 30%, transparent),
        0 4px 6px -2px color-mix(in srgb, var(--fd-error) 15%, transparent)
      ),
      0 0 0 var(--fd-node-selected-edge) var(--fd-node-selected-border),
      0 0 0 calc(var(--fd-node-selected-edge) + var(--fd-node-terminal-ring-width))
        var(--fd-node-terminal-ring);
  }

  /* Squircle icon wrapper - px (not rem) so the icon stays grid-locked
     regardless of root font-size */
  .flowdrop-terminal-node__icon-wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border-radius: 10px;
    background: var(
      --fd-node-terminal-icon-bg,
      color-mix(in srgb, var(--_icon-color) var(--fd-node-icon-bg-opacity), transparent)
    );
    flex-shrink: 0;
    transition: all var(--fd-transition-normal);
  }

  .flowdrop-terminal-node:hover .flowdrop-terminal-node__icon-wrapper {
    background: var(
      --fd-node-terminal-icon-bg,
      color-mix(in srgb, var(--_icon-color) var(--fd-node-icon-bg-opacity-hover), transparent)
    );
  }

  .flowdrop-terminal-node__icon-wrapper :global(.flowdrop-terminal-node__icon) {
    width: var(--fd-node-terminal-icon-size);
    height: var(--fd-node-terminal-icon-size);
    color: var(--fd-node-terminal-icon-color, var(--fd-node-icon));
  }

  /* The Doctor's glyph, centred at the top of the circle, just below the gear that
     floats above it: in the middle of the band between the circle's edge and the
     44px icon tile. */
  .flowdrop-terminal-node__circle-wrapper {
    --_pm-inset: calc(((var(--_d) - 44px) / 2 - var(--fd-node-problem-size)) / 2);
  }

  .flowdrop-terminal-node__circle-wrapper > :global(.fd-node-problem) {
    position: absolute;
    top: var(--_pm-inset);
    left: 50%;
    right: auto;
    translate: -50% 0;
    transform-origin: top center;
    z-index: 31;
  }

  /* ----- Zoom tiers (editor.zoomTiers): see NodeCard. The circle keeps its size;
     outline sets the label at the outline title size, glyph puts the solid tile
     in the circle with a larger label, map fills the circle with its category
     and a white glyph and drops the label. Fixed flow px. ----- */
  :global([data-fd-zoom='outline']) .flowdrop-terminal-node__label {
    font-size: var(--fd-node-zoom-outline-title-size);
    line-height: var(--fd-node-zoom-outline-title-line);
  }

  :global([data-fd-zoom='outline']) .flowdrop-terminal-node__description,
  :global([data-fd-zoom='glyph']) .flowdrop-terminal-node__description,
  :global([data-fd-zoom='map']) .flowdrop-terminal-node__description,
  :global([data-fd-zoom='map']) .flowdrop-terminal-node__label-container,
  :global([data-fd-zoom='outline']) .flowdrop-terminal-node :global(.flowdrop-node-config-btn),
  :global([data-fd-zoom='glyph']) .flowdrop-terminal-node :global(.flowdrop-node-config-btn),
  :global([data-fd-zoom='map']) .flowdrop-terminal-node :global(.flowdrop-node-config-btn) {
    visibility: hidden;
  }

  :global([data-fd-zoom='glyph']) .flowdrop-terminal-node__icon-wrapper,
  :global([data-fd-zoom='map']) .flowdrop-terminal-node__icon-wrapper {
    width: var(--fd-node-zoom-tile-size);
    height: var(--fd-node-zoom-tile-size);
    border-radius: var(--fd-node-zoom-tile-radius);
    background: var(--_cat);
  }

  :global([data-fd-zoom='glyph'])
    .flowdrop-terminal-node__icon-wrapper
    :global(.flowdrop-terminal-node__icon),
  :global([data-fd-zoom='map'])
    .flowdrop-terminal-node__icon-wrapper
    :global(.flowdrop-terminal-node__icon) {
    width: var(--fd-node-zoom-tile-glyph);
    height: var(--fd-node-zoom-tile-glyph);
    color: var(--fd-node-tile-fg);
  }

  :global([data-fd-zoom='glyph']) .flowdrop-terminal-node__label-container {
    max-width: calc(var(--_d) * 2);
  }

  :global([data-fd-zoom='glyph']) .flowdrop-terminal-node__label {
    font-size: var(--fd-node-zoom-title-size);
    line-height: var(--fd-node-zoom-title-leading);
    letter-spacing: var(--fd-node-zoom-title-tracking);
    white-space: normal;
    max-width: calc(var(--_d) * 2);
  }

  :global([data-fd-zoom='map']) .flowdrop-terminal-node__content {
    background-color: color-mix(
      in srgb,
      var(--_cat) var(--fd-node-zoom-map-mix),
      var(--fd-node-terminal-bg)
    );
    box-shadow: var(--fd-node-zoom-map-shadow);
  }

  :global([data-fd-zoom='map']) .flowdrop-terminal-node--error {
    --_cat: var(--fd-error);
  }

  :global([data-fd-zoom='map']) .flowdrop-terminal-node__icon-wrapper {
    width: min(var(--fd-node-zoom-map-tile-size), calc(var(--_d) * 0.7));
    height: min(var(--fd-node-zoom-map-tile-size), calc(var(--_d) * 0.7));
    border-radius: var(--fd-node-zoom-map-tile-radius);
    background: color-mix(in srgb, var(--_cat) var(--fd-node-zoom-map-tile-mix), transparent);
  }

  :global([data-fd-zoom='map'])
    .flowdrop-terminal-node__icon-wrapper
    :global(.flowdrop-terminal-node__icon) {
    width: min(var(--fd-node-zoom-map-glyph), calc(var(--_d) * 0.7));
    height: min(var(--fd-node-zoom-map-glyph), calc(var(--_d) * 0.7));
  }

  .flowdrop-terminal-node__label-container {
    position: absolute;
    top: calc(var(--_d) + 8px);
    left: 50%;
    translate: -50% 0;
    width: max-content;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    background-color: var(--fd-node-terminal-label-bg);
    padding: 4px 8px;
    border-radius: var(--fd-radius-sm);
    box-shadow: var(--fd-node-terminal-label-shadow);
    max-width: 140px;
  }

  .flowdrop-terminal-node__label {
    font-size: var(--fd-text-xs);
    font-weight: var(--fd-node-terminal-label-weight);
    color: var(--fd-foreground);
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }

  .flowdrop-terminal-node__description {
    font-size: 10px;
    color: var(--fd-muted-foreground);
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
    display: var(--fd-node-desc-block-display);
  }

  .flowdrop-terminal-node__processing {
    position: absolute;
    top: 24px;
    right: 0;
  }

  .flowdrop-terminal-node__spinner {
    width: 14px;
    height: 14px;
    border: 2px solid color-mix(in srgb, var(--fd-foreground) 30%, transparent);
    border-top: 2px solid var(--terminal-color, var(--fd-muted-foreground));
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  .flowdrop-terminal-node__error {
    position: absolute;
    top: 24px;
    right: 0;
    color: var(--fd-error);
  }

  :global(.flowdrop-terminal-node__error-icon) {
    width: 14px;
    height: 14px;
  }

  /* Reveal the NodeConfigButton (gear) when the node is hovered. */
  .flowdrop-terminal-node:hover {
    --fd-config-btn-opacity: 1;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* Handle styles - positioned along circle arc using cos/sin */
  :global(.flowdrop-terminal-node__circle-wrapper .svelte-flow__handle) {
    width: 16px !important;
    height: 16px !important;
    border-radius: 50% !important;
    border: none !important;
    transition: all var(--fd-transition-normal) !important;
    cursor: pointer !important;
    z-index: 20 !important;
    pointer-events: auto !important;
  }

  :global(.flowdrop-terminal-node__circle-wrapper .svelte-flow__handle:hover) {
    transform: translate(-50%, -50%) scale(1.2) !important;
  }

  /* Also keep node-level handle styles for fallback */
  :global(.svelte-flow__node-terminal .svelte-flow__handle) {
    z-index: 20 !important;
    pointer-events: auto !important;
  }

  :global(.svelte-flow__node-terminal .svelte-flow__handle:hover) {
    transform: translate(-50%, -50%) scale(1.2) !important;
  }
</style>
