<!--
  @component
  The one node type the canvas registers. It picks the card for a node and adds what every
  card shares.

  It resolves the card from the node type registry: `config.nodeType` first, then
  `metadata.type`, then the standard card. It then adds the run status (pill, and in Test mode
  the status border, a dim for nodes the run did not reach, and the `edited` mark), the
  Doctor's finding, and Enter/Space to open the config.

  The status comes from the instance's playground store (`nodeStatusFor`), keyed by node id.
  `data.executionInfo` is a deprecated fallback.

  **Use it for** `nodeTypes.universalNode` in a canvas.
  **Not for** a card of your own; register it with the node type registry instead.
-->

<script lang="ts">
  import type { WorkflowNode } from '../types/index.js';
  import { resolveBuiltinAlias } from '../registry/builtinNodes.js';
  import NodeStatusOverlay from './NodeStatusOverlay.svelte';
  import NodeProblemMark from './nodes/NodeProblemMark.svelte';
  import { provideNodeProblem, type NodeProblem } from '../utils/nodeProblem.js';
  import { shouldShowNodeStatus } from '../utils/nodeWrapper.js';
  import { toPillStatus } from '../utils/nodeStatus.js';
  import { resolveComponentName } from '../utils/nodeTypes.js';
  import { nodeKind } from '../utils/nodeKind.js';
  import { provideNodeGear } from '../utils/nodeGear.js';
  import { currentType, hidesPanel } from '../utils/nodeOffer.js';
  import { m } from '../messages/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';

  const fd = getInstance();

  // Element ref used only to reach xyflow's node wrapper (our ancestor).
  let universalNodeEl: HTMLDivElement;

  let {
    id,
    data,
    selected = false
  }: {
    id: string;
    data: WorkflowNode['data'] & {
      onConfigOpen?: (node: { id: string; type: string; data: WorkflowNode['data'] }) => void;
    };
    selected?: boolean;
  } = $props();

  provideNodeGear(() => hidesPanel({ data }, fd.nodeTypes.current));

  /**
   * Determine which node component to render based on node type.
   * Priority: config.nodeType > metadata.type
   * Explicitly track config.nodeType to ensure reactivity.
   */
  let configNodeType = $derived(data.config?.nodeType as string | undefined);

  /**
   * Resolve the component name from metadata and config.
   * This handles the logic of choosing between config.nodeType and metadata.type.
   */
  let resolvedComponentName = $derived(
    data.metadata ? resolveComponentName(fd.nodes, data.metadata, configNodeType) : 'workflowNode'
  );

  /**
   * Get the node component from the registry.
   */
  let nodeComponent = $derived(getNodeComponent(resolvedComponentName));

  /**
   * Run status for the overlay: from the instance's store, keyed by node id.
   * `data.executionInfo` is a deprecated fallback for hosts that still write it.
   */
  let executionInfo = $derived(fd.playground.nodeStatusFor(id) ?? data.executionInfo);

  /**
   * The `edited` mark: Test mode only, only on a node that has a last run
   * (a node that never ran has no result to be stale), and only when its
   * configuration changed since the shown run started.
   */
  let showEdited = $derived(
    fd.editedNodes.visible &&
      !!executionInfo &&
      executionInfo.status !== 'idle' &&
      fd.editedNodes.isEdited(id)
  );

  /**
   * Determine if status overlay should be shown.
   * Hide for note and caption nodes as they have their own styling.
   */
  let shouldShowStatus = $derived(
    shouldShowNodeStatus(executionInfo) &&
      resolvedComponentName !== 'note' &&
      resolvedComponentName !== 'caption'
  );

  /**
   * Test mode with a run on screen: a step that has no status in that run is
   * dimmed (by `--fd-node-dim-opacity`, 1 unless a theme sets it); hover and
   * selection bring it back. What cannot run is never dimmed for not running.
   */
  let canRun = $derived(
    nodeKind(data.metadata, {
      look: resolvedComponentName,
      type: currentType(data.metadata, fd.nodeTypes.current)
    }) === 'step'
  );
  let dimmed = $derived(
    fd.editedNodes.visible &&
      Object.keys(fd.playground.nodeStatuses).length > 0 &&
      !shouldShowStatus &&
      canRun
  );

  /**
   * The Doctor's findings on this node: the worst severity and how many. A
   * quiet badge and outline, only while the backend offers a Doctor.
   */
  let problemSeverity = $derived(fd.doctor.supported ? fd.doctor.severityOf(id) : null);
  let problems = $derived(problemSeverity ? fd.doctor.forNode(id) : []);
  let problemLabel = $derived(
    problemSeverity
      ? m().doctor.badge({
          severity: m().doctor.severity[problemSeverity],
          count: problems.length
        })
      : ''
  );
  let problemClaimed = $state(false);
  const problem: NodeProblem = {
    get severity() {
      return problemSeverity;
    },
    get label() {
      return problemLabel;
    },
    get tooltip() {
      return [problemLabel, ...problems.map((p) => p.message)].join('\n');
    },
    get claimed() {
      return problemClaimed;
    },
    set claimed(value: boolean) {
      problemClaimed = value;
    }
  };
  provideNodeProblem(problem);

  /**
   * Test mode: the node border takes the status colour (nodes draw their
   * border from `--fd-node-border`, which is inherited from here). In Edit
   * mode with a live run the pill shows but the border stays.
   */
  let borderStatus = $derived(
    shouldShowStatus && fd.editedNodes.visible && executionInfo
      ? toPillStatus(executionInfo.status)
      : null
  );

  // Keyboard activation lives on xyflow's node wrapper — the single focusable,
  // arrow-movable element SvelteFlow manages. Because the wrapper is our
  // ancestor, its keydown events never bubble down into our markup, so we bind
  // directly to it. Enter/Space opens the node's config, mirroring the
  // double-click (and single-click for square/atom) mouse paths. Node selection
  // and arrow-key movement remain SvelteFlow's job.
  $effect(() => {
    const wrapper = universalNodeEl?.closest<HTMLElement>('.svelte-flow__node');
    if (!wrapper) return;

    function onWrapperKeydown(event: KeyboardEvent): void {
      // Only when the node itself is focused — not an inner field (e.g. an
      // editable note) — so we don't hijack typing.
      if (event.target !== wrapper) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        // Nodes that edit their text in place (caption) start typing instead.
        if (fd.nodes.editsInPlace(resolvedComponentName)) {
          fd.inlineEdit.request(id);
          return;
        }
        data.onConfigOpen?.({
          id,
          type: resolvedComponentName,
          data
        });
      }
    }

    wrapper.addEventListener('keydown', onWrapperKeydown);
    return () => wrapper.removeEventListener('keydown', onWrapperKeydown);
  });

  /**
   * Get the node component for the given type from the registry.
   *
   * @param nodeType - The node type identifier
   * @returns The Svelte component to render
   */
  function getNodeComponent(nodeType: string) {
    // Resolve any aliases (e.g., "default" -> "workflowNode")
    const resolvedType = resolveBuiltinAlias(nodeType);

    // Get component from registry (defaults to workflowNode if not found)
    const component = fd.nodes.getComponent(resolvedType);
    if (component) {
      return component;
    }

    // Return the default component from registry
    return fd.nodes.getComponent('workflowNode');
  }
</script>

<div
  class="universal-node"
  class:universal-node--status-border={borderStatus}
  class:universal-node--dim={dimmed}
  class:universal-node--terminal={resolvedComponentName === 'terminal'}
  class:universal-node--selected={selected}
  class:universal-node--problem={problemSeverity !== null}
  style={borderStatus
    ? `--fd-node-border: var(--fd-status-${borderStatus}); --fd-node-border-hover: var(--fd-status-${borderStatus}); --fd-node-terminal-border-color: var(--fd-status-${borderStatus});`
    : undefined}
  bind:this={universalNodeEl}
>
  <!-- Render the node component dynamically (Svelte 5 dynamic component syntax) -->
  {#if nodeComponent}
    <!-- Svelte 5 dynamic component limitation; reactivity maintained via $derived -->
    {@const NodeComponent = nodeComponent}
    <NodeComponent {id} {data} {selected} />
  {/if}

  <!-- The Doctor's finding: drawn in the card header by the node itself; a node type
       that draws no header gets the mark in its corner. -->
  {#if problemSeverity && !problem.claimed}
    <NodeProblemMark {problem} />
  {/if}

  {#if showEdited && shouldShowStatus}
    <span
      class="universal-node__edited"
      data-testid="node-edited"
      title={m().status.overlay.editedTooltip}>{m().status.overlay.edited}</span
    >
  {/if}

  <!-- Status overlay - only show if there's meaningful status information -->
  {#if shouldShowStatus}
    <NodeStatusOverlay nodeId={id} {executionInfo} />
  {/if}
</div>

<style>
  .universal-node {
    position: relative;
    /* Block, not inline-block: an inline box leaves a descender gap under the
       card, which made the node 3px taller than its 20px-grid geometry. */
    display: block;
  }

  /* Test mode: the border takes the status colour; a theme may thicken it
     (--fd-node-status-edge) and add a soft halo while a node waits. */
  .universal-node--status-border :global(.node-status-overlay__frame) {
    box-shadow: var(--_frame);
  }

  /* The circle of a terminal node carries the status frame, not the whole box. */
  .universal-node--terminal :global(.node-status-overlay__frame) {
    inset: 0 auto auto 50%;
    width: var(--fd-node-terminal-size);
    height: var(--fd-node-terminal-size);
    translate: -50% 0;
    border-radius: var(--fd-radius-full);
  }

  .universal-node--dim {
    opacity: var(--fd-node-dim-opacity);
    transition: opacity var(--fd-transition-fast);
  }
  .universal-node--dim:hover,
  .universal-node--dim.universal-node--selected {
    opacity: 1;
  }

  .universal-node__edited {
    position: absolute;
    top: -9px;
    left: 8px;
    z-index: 1000;
    padding: 1px 5px;
    border-radius: 3px;
    background:
      linear-gradient(var(--fd-warning-muted), var(--fd-warning-muted)), var(--fd-background);
    color: var(--fd-foreground);
    border: 1px solid var(--fd-warning);
    font-size: 9px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: 0.02em;
    pointer-events: none;
  }
</style>
