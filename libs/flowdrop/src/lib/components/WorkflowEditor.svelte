<!--
  Workflow Editor Component
  Main workflow editor with sidebar and flow canvas
  Styled with BEM syntax
-->

<script lang="ts">
  import {
    SvelteFlow,
    ConnectionLineType,
    Background,
    BackgroundVariant,
    MiniMap,
    type ColorMode,
    type OnConnectStart
  } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/style.css';
  import {
    getResolvedTheme,
    getEditorSettings,
    getBehaviorSettings
  } from '../stores/settingsStore.svelte.js';
  import type { WorkflowNode as WorkflowNodeType, Workflow, WorkflowEdge } from '../types/index.js';
  import CanvasBanner from './CanvasBanner.svelte';
  import LockBanner from './LockBanner.svelte';
  import CanvasToolbar from './CanvasToolbar.svelte';
  import CanvasController from './CanvasController.svelte';
  import StraightGuides from './StraightGuides.svelte';
  import { snapToStraight, type StraightGuide } from '../utils/straightWires.js';
  import { createStoreCommandContext } from '../commands/storeIntegration.svelte.js';
  import { executeCommand } from '../commands/executor.js';
  import type { CommandResult, LayoutResultData } from '../commands/types.js';
  import { describeTidy, tweenPositions, TIDY_ANIMATION_MS } from '../editor/tidy.js';
  import CanvasZoomControls from './CanvasZoomControls.svelte';
  import CanvasContextMenu from './CanvasContextMenu.svelte';
  import {
    resolveContextMenuEntries,
    runContextMenuEntry,
    type ContextMenuActions,
    type ContextMenuContext,
    type ContextMenuEntry,
    type ContextMenuOptions,
    type ContextMenuTarget
  } from '../editor/contextMenu.js';
  import type { NodeMetadata } from '../types/index.js';
  import { extractConfigDefaults } from '../utils/nodeIds.js';
  import { duplicateNodeData, duplicatePosition } from '../utils/duplicateNode.js';
  import { resolveComponentName } from '../utils/nodeTypes.js';
  import { keepUnchangedEdges, keepUnchangedNodes } from '../utils/unchangedNodes.js';
  import { withoutEdgeDrawing } from '../utils/edgeDrawing.js';
  import { nodeCanvasLabel } from '../utils/workflowInterface.js';
  import { getNodeWords } from '../utils/nodeWords.js';
  import { nodeAriaLabel } from '../utils/nodeAriaLabel.js';
  import {
    canvasTexts,
    createWireNamer,
    roleAttributes,
    withoutRole
  } from '../utils/canvasNames.js';
  import { decideInlineCommit } from '../utils/captionText.js';
  import FlowDropZone from './FlowDropZone.svelte';
  import EdgeRefresher from './EdgeRefresher.svelte';
  import { tick, untrack, onMount, onDestroy } from 'svelte';
  import type { EndpointConfig } from '../config/endpoints.js';
  import type { AuthProvider } from '../types/auth.js';
  import ConnectionLine from './ConnectionLine.svelte';
  import FlowDropEdge from './FlowDropEdge.svelte';
  import LoopbackLanes from './LoopbackLanes.svelte';
  import { getMessages, hasMessages } from '$lib/messages/index.js';
  import { provideInstance } from '../stores/getInstance.svelte.js';
  import type { FlowDropInstance } from '../stores/instanceContainer.svelte.js';
  import type { FlowDropGridVariant } from '../types/theme.js';
  import UniversalNode from './UniversalNode.svelte';
  import {
    EdgeStylingHelper,
    NodeOperationsHelper,
    WorkflowOperationsHelper,
    ConfigurationHelper,
    placementForNewNode
  } from '../helpers/workflowEditorHelper.js';
  import { Toaster } from 'svelte-5-french-toast';
  import {
    flowdropToastOptions,
    FLOWDROP_TOASTER_CLASS,
    apiToasts,
    showError,
    showInfo,
    showSuccess
  } from '../services/toastService.js';
  import {
    ProximityConnectHelper,
    type ProximityEdgeCandidate
  } from '../helpers/proximityConnect.js';
  import PortCoordinateTracker from './PortCoordinateTracker.svelte';
  import { interfaceTagReserve } from '../utils/interfaceTags.js';
  import ZoomTier from './ZoomTier.svelte';
  import InterfaceTagLayer, { type InterfaceTagEdit } from './InterfaceTagLayer.svelte';
  import BusLayer from './BusLayer.svelte';
  import LineFollower from './LineFollower.svelte';
  import { LineFollow } from '../stores/lineFollow.svelte.js';
  import SwimlaneLayer from './SwimlaneLayer.svelte';
  import SwimlaneDrop from './SwimlaneDrop.svelte';
  import { readSwimlanes } from '../utils/swimlanes/read.js';
  import { swimlanesBox } from '../utils/swimlanes/geometry.js';
  import { laneName } from '../utils/swimlanes/names.js';
  import { dropCards } from '../utils/swimlanes/cards.js';
  import { arrowMoves } from '../utils/swimlanes/arrows.js';
  import type { SizeOf } from '../utils/swimlanes/draft.js';
  import { dropHint, type DropHint } from '../utils/swimlanes/hint.js';
  import { canvasCardSizes } from '../helpers/laneSizes.js';
  import { buildLaneEntries, type LaneMenuActions } from '../editor/laneMenu.js';
  import { arrowStep } from '../utils/bus/keyboard.js';
  import type { Box } from '../layout/arrange.js';
  import BusPen from './BusPen.svelte';
  import LanePen from './LanePen.svelte';
  import type { LaneRef } from '../utils/swimlanes/geometry.js';
  import CanvasToolbox, { type CanvasTool } from './CanvasToolbox.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { hideBusEdges, unhideBusEdges } from '../utils/bus/canvas.js';
  import { readBuses } from '../utils/bus/read.js';
  import { buildNodeBusEntries, buildPortBusEntries } from '../editor/busMenu.js';
  import type { InterfaceMenuActions, PortTarget } from '../editor/interfaceMenu.js';
  import { buildPortMenuEntries, type PortMenuActions } from '../editor/portMenu.js';
  import {
    buildConnectEdge,
    connectPickerGroups,
    listConnectCandidates,
    type ConnectCandidate
  } from '../editor/connectCandidates.js';
  import ConnectPortPicker from './ConnectPortPicker.svelte';
  import {
    applyPortExposure,
    exposureCandidates,
    withPorts,
    type PortExposureMode
  } from '../utils/portExposure.js';
  import {
    entryAtPort,
    exposePortAsEntry,
    removeInterfaceEntry,
    renameInterfaceEntry,
    seedInterfaceId
  } from '../utils/interfaceTags.js';
  import { extractDirection, extractPortId } from '../utils/handleIds.js';
  import { logger } from '../utils/logger.js';
  import { validateWorkflowData } from '../utils/validation.js';
  import { suppressPortDragSelection } from '../utils/canvasSelection.js';
  import {
    MINIMAP_WIDTH,
    MINIMAP_HEIGHT,
    MINIMAP_BORDER,
    shouldShowMinimap
  } from '../utils/minimapVisibility.js';
  import { createEditorStateMachine } from '../stores/editorStateMachine.svelte.js';
  import { DEV } from 'esm-env';
  import { CANVAS_FIT_PADDING } from '../utils/canvasFit.js';
  import { isEventInputConnection } from '../utils/reservedPorts.js';
  import { pageFont } from '../utils/pageFont.js';

  interface Props {
    endpointConfig?: EndpointConfig;
    /** Auth provider applied to this instance's API requests. */
    authProvider?: AuthProvider;
    openConfigSidebar?: (node: WorkflowNodeType) => void;
    /** Start the node-swap flow for a node. Omit to leave "Swap node" out of the context menu. */
    onSwapNode?: (nodeId: string) => void;
    /** A node was clicked (not dragged). Test mode opens its inspector sheet from here. */
    onNodeClick?: (node: WorkflowNodeType) => void;
    /**
     * Editor interaction mode. `'edit'` allows node drag/connect/select and
     * proximity-connect; `'readonly'` and `'locked'` disable all canvas
     * editing (they behave identically today — see App's `mode` prop for the
     * full matrix). Replaces the former `readOnly` + `lockWorkflow` booleans.
     * @default 'edit'
     */
    mode?: 'edit' | 'readonly' | 'locked';
    // Pipeline ID for fetching node execution info from jobs
    pipelineId?: string;
    /**
     * Increments to force a re-fetch of node execution info from the server.
     * Used by parents (e.g. PipelineStatus) to push poll ticks / chat-message
     * arrivals down to the canvas without owning a separate status channel.
     */
    refreshTrigger?: number;
    /**
     * @deprecated No effect. The console is a bottom strip driven by the `ui.consoleOpen`
     * setting; the toolbar toggle these three props fed is gone. Accepted so 2.11.0 hosts
     * keep compiling. Removed in 3.0; use `updateSettings({ ui: { consoleOpen } })`.
     */
    consoleOpen?: boolean;
    /** @deprecated No effect (see `consoleOpen`). Removed in 3.0. */
    onToggleConsole?: () => void;
    /** @deprecated No effect (see `consoleOpen`). Removed in 3.0. */
    consoleToggleLabel?: string;
    /** Take a failed run on the run pill to the Assistant. */
    onAskAssistant?: (runId: string) => void;
    /** Offer the Runs list in Test mode (the canvas toolbar's "Runs"). @default false */
    showRuns?: boolean;
    /** Host URL templates for the Runs list's admin links (`features.adminLinks`). */
    adminLinks?: { runs?: string; run?: string };
    /** Per-instance state container (created by mount functions). Defaults to the page-default instance. */
    instance?: FlowDropInstance;
    /**
     * Canvas background grid pattern. Supplied by App from the active theme's
     * `config.canvas.grid` default; any theme can opt into 'lines' / 'cross'.
     * Color is driven separately by the `--fd-grid-pattern-color` token.
     * @default 'dots'
     */
    gridVariant?: FlowDropGridVariant;
    /**
     * Register the built-in heavy form editors (markdown / code / template)
     * on this instance's field registry. Batteries-included by default — node
     * config fields with `format: 'markdown' | 'code' | 'template'` render real
     * CodeMirror editors. The chunks are code-split (loaded lazily here), so
     * the `/editor` static bundle stays light. Set `false` to keep the textarea
     * fallback or register your own field components. See `features.builtinEditors`.
     * @default true
     */
    builtinEditors?: boolean;
    /**
     * Customise the canvas context menu (right-click, Shift+F10, Menu key).
     * `items` receives the built-in entries and returns the final list.
     * The menu only opens in `'edit'` mode.
     */
    contextMenu?: ContextMenuOptions;
    /**
     * Show the run pill in the canvas toolbar while a run exists (a Console
     * `session run`, an Assistant run). It appears only for an editable
     * canvas and never at rest. In Test mode it shows only while the run is
     * live. Hosts that show runs another way set `false`.
     * @default true
     */
    showRunBar?: boolean;
    /**
     * Show the toolbox on the left edge of the canvas (Move view, Select area,
     * Bus, Lanes). It appears only for an editable canvas, and not in Test mode.
     * @default true
     */
    showToolbox?: boolean;
    /**
     * Take the person to the run in Test mode: the run pill's Open button, shown
     * while a run waits for them. Without it the button is not shown.
     */
    onOpenTest?: () => void;
    /** Start the workflow: the canvas toolbar's Run button (Edit mode). Without it the button is not shown. */
    onRun?: () => void;
    /** A run is being started: the Run button spins. */
    runBusy?: boolean;
    /** Current editor mode, shown in the canvas toolbar's Edit | Test switch. @default 'edit' */
    editorMode?: 'edit' | 'test';
    /** Switch the editor mode. The toolbar's Edit | Test switch is shown only when this is set. */
    onEditorModeChange?: (mode: 'edit' | 'test') => void;
    /** Why the Edit | Test switch does not offer Edit, when it does not. */
    editDisabledReason?: string;
    /**
     * Keep the canvas toolbar (the Edit | Test switch, the run pill, Runs) when
     * `mode` is `'readonly'` or `'locked'`. `App` passes its own `testWhenLocked`.
     * @default false
     */
    testWhenLocked?: boolean;
    /**
     * How much of the canvas's right side an open sheet covers, in px, read when
     * the view is fitted so the graph lands in the visible part. @default 0
     */
    fitInset?: () => number;
  }

  // eslint-disable-next-line svelte/no-unused-props -- `consoleOpen`, `onToggleConsole` and `consoleToggleLabel` are deprecated no-ops kept for hosts
  let props: Props = $props();

  // Resolve (and provide to children) the per-instance state container.
  // Must run during component init — provideInstance reads/sets Svelte context.
  // The instance never changes for a mounted component, so capturing it once is correct.
  // svelte-ignore state_referenced_locally
  const fd = provideInstance(props.instance);

  // Messages getter captured at init: `m()` reads Svelte context, which is only
  // available during component initialisation, not inside event handlers.
  const getMsgs = getMessages();
  // Code outside the component tree (saving, approval) reads the same texts from the instance.
  if (hasMessages()) onDestroy(fd.provideMessages(getMsgs, 'fallback'));
  const words = getNodeWords(fd, getMsgs);

  // Batteries-included: register the built-in heavy form editors (markdown /
  // code / template) on this instance's field registry so node config fields
  // render real editors out of the box. Dynamic import is deliberate — the
  // bundle guard only inspects *static* imports, and `form/markdown`/`form/code`
  // statically re-export their CodeMirror components, so a static import here
  // would leak CodeMirror into the light `/editor` entry. Importing lazily on
  // mount keeps the static graph clean while the chunks load on demand.
  // register*Field is idempotent per registry, so re-mounts are safe.
  onMount(() => {
    if (props.builtinEditors === false) return;
    void (async () => {
      const [code, markdown] = await Promise.all([
        import('../form/code.js'),
        import('../form/markdown.js')
      ]);
      code.registerCodeEditorField(fd.fields);
      code.registerTemplateEditorField(fd.fields);
      markdown.registerMarkdownEditorField(fd.fields);
    })();
  });

  // `mode` is the public API; the canvas only needs to know whether editing is
  // enabled. 'readonly' and 'locked' both disable interaction identically, and
  // so does a lock on the instance (`fd.lock`), even when this editor is mounted
  // on its own without App.
  const hostEditable = $derived((props.mode ?? 'edit') === 'edit');
  // The agent surfaces (WebMCP, the AI Assistant) refuse edits while the mode is
  // not 'edit', also when this editor is mounted without App.
  onDestroy(fd.provideReadOnly(() => !hostEditable));
  const canvasEditable = $derived(hostEditable && !fd.lock.isLocked);
  // Double-click zoom follows canvasEditable. xyflow shields only draggable
  // nodes (class `nopan`) from it; on a node that is not draggable, d3-zoom
  // zooms and stops the event, so the node's double-click (open its config)
  // never runs. Read-only and locked canvases zoom with the controls instead.
  // For the same reason the corner control has no lock (`showLock`): it made
  // nodes undraggable behind our props.

  // The canvas tool. 'move' is the canvas as it is without a toolbox.
  let tool = $state<CanvasTool>('move');
  let toolboxRef: CanvasToolbox | undefined = $state();
  let toolbarRef: CanvasToolbar | undefined = $state();
  let busLayer: BusLayer | undefined = $state();
  let laneLayer: SwimlaneLayer | undefined = $state();
  /**
   * Whether buses are drawn, or the plain wires they stand for. How this canvas
   * is looked at, and never part of the workflow.
   */
  let busesShown = $state(true);
  const hasBuses = $derived(!!fd.workflow.current && readBuses(fd.workflow.current).size > 0);
  const busesDrawn = $derived(busesShown || !hasBuses);
  const swimlanes = $derived(
    fd.workflow.current ? [...readSwimlanes(fd.workflow.current).values()] : []
  );

  /** What a fit keeps in view beside the cards: the lanes, and the buses when drawn. */
  function drawingBounds(): Array<{ path: ReadonlyArray<[number, number]> }> {
    const workflow = fd.workflow.current;
    const buses = workflow && busesDrawn ? [...readBuses(workflow).values()] : [];
    const lanes = swimlanes.map((set) => {
      const { left, top, right, bottom } = swimlanesBox(set);
      return {
        path: [
          [left, top],
          [right, bottom]
        ] as Array<[number, number]>
      };
    });
    return [...buses, ...lanes];
  }

  function selectTool(next: CanvasTool): void {
    tool = next;
    // A bus is drawn among the others.
    if (next === 'bus') busesShown = true;
  }

  /** The Bus tool is done: back to Move view, and on to the new bus. */
  function finishBus(busId?: string): void {
    tool = 'move';
    // The drawing surface had the keyboard and is going away.
    if (!busId) {
      return void canvasEl?.querySelector<HTMLElement>('[data-canvas-tool="move"]')?.focus();
    }
    busLayer?.say(getMsgs().bus.saidAdded);
    void busLayer?.focusBus(busId);
  }

  /** The Lanes tool is done: back to Move view, and on to the new lane's name. */
  async function finishLanes(added?: LaneRef): Promise<void> {
    tool = 'move';
    // The drawing surface had the keyboard and is going away.
    if (!added) {
      return void canvasEl?.querySelector<HTMLElement>('[data-canvas-tool="move"]')?.focus();
    }
    showPositions(fd.workflow.current);
    laneLayer?.say(getMsgs().swimlanes.saidAdded);
    await tick();
    laneLayer?.rename(added.setId, added.laneId);
  }

  const toolboxShown = $derived(
    (props.showToolbox ?? true) &&
      canvasEditable &&
      props.editorMode !== 'test' &&
      !!fd.workflow.current
  );
  $effect(() => {
    if (!toolboxShown) tool = 'move';
  });
  // A finger cannot use the middle button, so on touch Select area has no panning at all.
  const coarsePointer = new MediaQuery('(pointer: coarse)');
  /** Which buttons pan: any (as ever), or only the middle one while the left draws or selects. */
  const panOnDrag = $derived(
    tool === 'move' ? true : tool === 'select' && coarsePointer.current ? false : [1]
  );

  // Canvas grid pattern, supplied by the active theme's config.canvas.grid
  // (App passes it down). BackgroundVariant's enum values are the same strings
  // ('dots' | 'lines' | 'cross'), so the theme config maps straight through.
  const gridVariant = $derived((props.gridVariant ?? 'dots') as BackgroundVariant);

  // ---------------------------------------------------------------------------
  // Editor State Machine
  // Centralizes reactive guards — replaces scattered boolean flags
  // (isDraggingNode, lastEditorStoreValue identity checks, etc.)
  // ---------------------------------------------------------------------------
  const machine = createEditorStateMachine();

  // Dev-mode transition logging
  if (DEV) {
    machine.onTransition((from, event, to) => {
      logger.debug(`[EditorFSM] ${from} --${event}--> ${to}`);
    });
  }

  // Proximity connect state
  let currentProximityCandidates = $state<ProximityEdgeCandidate[]>([]);

  // Port coordinate tracker state
  let portCoordNodeToUpdate = $state<WorkflowNodeType | null>(null);
  let portCoordRebuildTrigger = $state(0);

  // ---------------------------------------------------------------------------
  // Flow state — bound to SvelteFlow via bind:nodes / bind:edges
  // These are $state.raw to prevent deep proxy leaking (SvelteFlow mutates
  // node internals during drag which would cause infinite loops with $state).
  // ---------------------------------------------------------------------------
  let flowNodes = $state.raw<WorkflowNodeType[]>([]);
  let flowEdges = $state.raw<WorkflowEdge[]>([]);

  // Run status loading. The status itself lives in fd.playground.nodeStatuses
  // (never on the nodes); the editor only decides when to ask fd.runs to load it.
  /** Cancels the scheduled (not yet started) execution-info load, if any. */
  let cancelScheduledExecutionInfo: (() => void) | null = null;

  /**
   * Key for SvelteFlow component — changes when another workflow comes, not when
   * a first save gives this one its id.
   * Forces SvelteFlow to remount with fresh state, allowing fitView to work correctly.
   */
  let svelteFlowKey = $derived(fd.workflow.editingId ?? 'default');

  /**
   * Derive snap grid configuration from editor settings
   */
  let snapGrid = $derived(
    getEditorSettings().snapToGrid
      ? ([getEditorSettings().gridSize, getEditorSettings().gridSize] as [number, number])
      : undefined
  );

  /**
   * Derive initial viewport configuration from editor settings
   */
  let initialViewport = $derived({
    zoom: getEditorSettings().defaultZoom,
    x: 0,
    y: 0
  });

  /** The wires as the canvas gets them: named by the steps they join, not by their ids. */
  const wireNamer = createWireNamer();
  const namedEdges = $derived.by(() => {
    const byId = new Map(flowNodes.map((node) => [node.id, node]));
    return wireNamer.named(
      flowEdges,
      (id) => {
        const node = byId.get(id);
        return node ? nodeCanvasLabel(node) : id;
      },
      getMsgs()
    );
  });

  // ---------------------------------------------------------------------------
  // Helper: derive flowNodes/flowEdges from a Workflow object
  // ---------------------------------------------------------------------------
  /** Add the callbacks every node component can call: open config, commit an in-place edit. */
  function withNodeCallbacks(node: WorkflowNodeType) {
    // Accessible name for xyflow's focusable node wrapper (the inner node
    // components are role-less, so they cannot carry one).
    const title =
      (node.data.config?.instanceTitle as string) || node.data.label || node.data.metadata?.name;
    const componentName = node.data.metadata
      ? resolveComponentName(fd.nodes, node.data.metadata, node.data.config?.nodeType as string)
      : 'workflowNode';
    return {
      ...node,
      // Its own object: sharing the store's would hide a position a host writes in place.
      ...(node.position && { position: { ...node.position } }),
      ariaLabel: nodeAriaLabel(
        getMsgs().nodes.graph,
        componentName,
        title ?? node.id,
        words.kindOf(node),
        getMsgs().terms
      ),
      domAttributes: node.domAttributes ?? roleAttributes(words.termFor(node)),
      data: {
        ...node.data,
        onConfigOpen: props.openConfigSidebar,
        onInlineCommit: handleInlineCommit
      }
    };
  }

  function buildFlowNodesFromStore(workflow: Workflow): {
    nodes: WorkflowNodeType[];
    edges: WorkflowEdge[];
  } {
    const nodesWithCallbacks = workflow.nodes.map(withNodeCallbacks);
    const styledEdges = EdgeStylingHelper.updateEdgeStyles(workflow.edges, nodesWithCallbacks);
    return {
      nodes: nodesWithCallbacks,
      edges: deselectHidden(busesDrawn ? hideBusEdges(styledEdges, workflow) : styledEdges)
    };
  }

  /**
   * A wire that is not drawn (its bus draws it) is never selected: Backspace
   * would delete it unseen. Everything that writes the canvas's wires, xyflow
   * with its selection box included, goes through here.
   */
  function deselectHidden(edges: WorkflowEdge[]): WorkflowEdge[] {
    if (!edges.some((edge) => edge.hidden && edge.selected)) return edges;
    return edges.map((edge) =>
      edge.hidden && edge.selected ? { ...edge, selected: false } : edge
    );
  }

  /**
   * The canvas owns selection. The store only holds the flags of its last
   * structural sync, so rebuilding from it (any config edit, an undo) must not
   * bring a stale selection back: two nodes would show the ring while the
   * inspector names one, or Backspace would delete a wire nobody selected.
   * What the canvas has not seen yet keeps the store's flag, unless `unseen`
   * says otherwise: what an undo brings back is not selected beside what is now.
   */
  function keepSelection<T extends { id: string; selected?: boolean }>(
    derived: T[],
    canvas: readonly T[],
    unseen?: boolean
  ): T[] {
    const selection = new Map(canvas.map((item) => [item.id, !!item.selected]));
    return derived.map((item) => {
      const selected = selection.get(item.id) ?? unseen;
      return selected === undefined || selected === !!item.selected ? item : { ...item, selected };
    });
  }

  // ---------------------------------------------------------------------------
  // Helper: sync current flowNodes/flowEdges back to the global store
  // ---------------------------------------------------------------------------
  function syncFlowToStore(): void {
    finishTidyAnimation();
    const storeValue = untrack(() => fd.workflow.current);
    if (!storeValue) return;
    const updatedWorkflow = WorkflowOperationsHelper.updateWorkflow(
      storeValue,
      // A node that did not change stays the store's object, and so keeps its identity.
      keepUnchangedNodes(flowNodes.map(withoutRole), storeValue.nodes),
      // The canvas's wires are styled, the store's are not.
      keepUnchangedEdges(
        withoutEdgeDrawing(unhideBusEdges(flowEdges, storeValue.edges)),
        storeValue.edges
      )
    );
    fd.workflow.updateWorkflow(updatedWorkflow);
  }

  // ---------------------------------------------------------------------------
  // Single sync effect: workflowStore → flowNodes / flowEdges
  // Replaces the old Effect A (store→currentWorkflow) + Effect B (currentWorkflow→flow).
  // Suppressed during operations via state machine; handlers update flowNodes directly.
  // ---------------------------------------------------------------------------
  let previousSyncedWorkflowId: string | null = null;
  let previousSyncedLoad: number | null = null;

  $effect(() => {
    const storeValue = fd.workflow.current;
    const editingId = fd.workflow.editingId;

    // Before the suppression: a drag must not keep the old workflow drawn.
    if (storeValue) {
      const load = fd.workflow.loadGeneration;
      if (editingId !== previousSyncedWorkflowId || load !== previousSyncedLoad) {
        previousSyncedLoad = load;
        untrack(letGoOfGestures);
      }
    }

    // Suppressed during operations — handlers write to flowNodes directly
    if (untrack(() => machine.permissions.suppressEffect)) return;

    if (!storeValue) {
      if (flowNodes.length > 0 || flowEdges.length > 0) {
        flowNodes = [];
        flowEdges = [];
        previousSyncedWorkflowId = null;
        untrack(() => machine.send('WORKFLOW_CLEARED'));
      }
      return;
    }

    const isNewWorkflow = editingId !== previousSyncedWorkflowId;

    // A different workflow never inherits the previous one's run status.
    if (isNewWorkflow) untrack(() => fd.runs.clearNodeStatuses());

    if (isNewWorkflow) {
      untrack(() =>
        machine.send(previousSyncedWorkflowId ? 'WORKFLOW_SWITCHED' : 'WORKFLOW_LOADED')
      );
    }

    // Derive flowNodes/flowEdges from store
    const derived = buildFlowNodesFromStore(storeValue);
    flowNodes = isNewWorkflow
      ? derived.nodes
      : keepSelection(
          // Only the nodes that changed are drawn again.
          keepUnchangedNodes(
            derived.nodes,
            untrack(() => flowNodes)
          ),
          untrack(() => flowNodes)
        );
    flowEdges = isNewWorkflow
      ? derived.edges
      : keepUnchangedEdges(
          deselectHidden(
            keepSelection(
              derived.edges,
              untrack(() => flowEdges)
            )
          ),
          untrack(() => flowEdges)
        );
    previousSyncedWorkflowId = editingId;

    // Trigger port coordinate rebuild after workflow load. Untracked: the
    // setting must not re-run this effect, or any settings change (even the
    // theme) would rebuild flowNodes from the store.
    if (untrack(() => getEditorSettings().proximityConnect)) {
      portCoordRebuildTrigger = Date.now();
    }

    if (isNewWorkflow) {
      untrack(() => machine.send('LOAD_COMPLETE'));
    }
  });

  // ---------------------------------------------------------------------------
  // Execution info effect (separate — async, depends on workflow + pipeline ID)
  // ---------------------------------------------------------------------------
  /** Forget the loaded run status (and any load still in flight). */
  function resetExecutionInfo(): void {
    untrack(() => fd.runs.clearNodeStatuses());
  }

  let previousExecWorkflowId: string | null = null;
  let previousExecPipelineId: string | undefined = undefined;

  $effect(() => {
    const storeValue = fd.workflow.current;
    const pipelineId = props.pipelineId;

    if (!storeValue || !pipelineId) {
      // Nothing to show a run for: forget the previous run entirely.
      resetExecutionInfo();
      previousExecWorkflowId = null;
      previousExecPipelineId = undefined;
      return;
    }

    const workflowChanged = storeValue.id !== previousExecWorkflowId;
    const pipelineChanged = pipelineId !== previousExecPipelineId;

    if (!workflowChanged && !pipelineChanged) return;

    previousExecWorkflowId = storeValue.id;
    previousExecPipelineId = pipelineId;

    // Cancel any pending schedule and any in-flight fetch (it belongs to the
    // previous pipeline), and drop the previous run's status.
    cancelScheduledExecutionInfo?.();
    resetExecutionInfo();

    // Schedule loading with requestIdleCallback (falls back to setTimeout)
    if (typeof requestIdleCallback !== 'undefined') {
      const id = requestIdleCallback(() => loadNodeExecutionInfo(), { timeout: 500 });
      cancelScheduledExecutionInfo = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(() => loadNodeExecutionInfo(), 300);
      cancelScheduledExecutionInfo = () => clearTimeout(id);
    }
  });

  // On unmount: drop a scheduled load and discard an in-flight one, so
  // nothing writes the store after the editor is gone.
  $effect(() => () => {
    cancelScheduledExecutionInfo?.();
    fd.runs.clearNodeStatuses();
  });

  // Re-fetch node execution info when the parent bumps refreshTrigger
  // (poll ticks, chat-message arrivals, manual refresh). loadNodeExecutionInfo()
  // is the single loader of run status: fd.runs puts the result in
  // fd.playground.nodeStatuses, which the node overlay reads. Nothing is
  // written onto flowNodes, so a rebuild from the store (any edit, a settings
  // change) never drops the badges. No parallel channel.
  // svelte-ignore state_referenced_locally
  let _prevExecRefreshTrigger = props.refreshTrigger ?? 0;
  $effect(() => {
    const t = props.refreshTrigger ?? 0;
    if (t === 0 || t === _prevExecRefreshTrigger) return;
    _prevExecRefreshTrigger = t;
    loadNodeExecutionInfo();
  });

  // ---------------------------------------------------------------------------
  // History restore callback
  // ---------------------------------------------------------------------------
  $effect(() => {
    fd.historyBindings.setOnRestoreCallback((restoredWorkflow: Workflow) => {
      machine.send('START_RESTORE');
      // Update the store (effect is suppressed during 'restoring')
      fd.workflow.restoreFromHistory(restoredWorkflow);
      // Derive flowNodes/flowEdges directly for immediate visual update
      const derived = buildFlowNodesFromStore(restoredWorkflow);
      flowNodes = keepSelection(derived.nodes, flowNodes, false);
      flowEdges = deselectHidden(keepSelection(derived.edges, flowEdges, false));
      machine.send('RESTORE_COMPLETE');
      // After RESTORE_COMPLETE → idle, the sync effect runs but produces
      // the same data (no-op re-derive).
    });

    return () => {
      // Reinstate the container's default wiring rather than nulling it: the
      // default instance survives unmount, and a bare null would make legacy
      // historyActions.undo() silently restore nothing afterwards.
      fd.historyBindings.setOnRestoreCallback((restored: Workflow) =>
        fd.workflow.restoreFromHistory(restored)
      );
    };
  });

  /**
   * Ask the run controller to load node status for the shown pipeline.
   * A newer call (pipelineId change, refreshTrigger bump) supersedes an
   * in-flight one, so they can't race.
   */
  async function loadNodeExecutionInfo(): Promise<void> {
    const workflow = untrack(() => fd.workflow.current);
    if (!workflow?.nodes || !props.pipelineId) return;
    await fd.runs.loadNodeStatuses(props.pipelineId, workflow);
  }

  // The global store should be initialized by the parent App component

  // Sidebar is now always visible - removed toggle functionality

  // Node types for Svelte Flow - using UniversalNode for all node types
  // All nodes use 'universalNode' type, and UniversalNode handles internal switching
  const nodeTypes = {
    universalNode: UniversalNode
  };

  // Use custom edge that shortens the path so the stroke ends at the arrow base
  const edgeTypes = {
    default: FlowDropEdge
  };

  // Handle arrows in our custom connection handler
  const defaultEdgeOptions = {};

  /**
   * Handle node drag start
   *
   * Transitions the state machine to 'dragging', which suppresses
   * the sync effect to prevent reactive loops during high-frequency
   * position updates. SvelteFlow mutates flowNodes directly via bind:nodes.
   */
  function handleNodeDragStart({
    targetNode,
    nodes: draggedNodes,
    event
  }: {
    targetNode: WorkflowNodeType | null;
    nodes: WorkflowNodeType[];
    event: MouseEvent | TouchEvent;
  }): void {
    if (deafToDrags) return;
    finishTidyAnimation();
    dragRunning = true;
    startLaneDrag(targetNode, draggedNodes, event);
    machine.send('START_DRAG');
    lastMagnet = null;
    straightGuides = [];
    // Clear any leftover proximity previews
    currentProximityCandidates = [];
  }

  /** A card drag began and no drop was told yet. */
  let dragRunning = false;
  /**
   * Set when a workflow is loaded, until the next press: xyflow still tells of a
   * drag that began on the canvas the load replaced.
   */
  let deafToDrags = false;

  /** What the pointer or a key still holds belongs to the workflow that was here. */
  function letGoOfGestures(): void {
    deafToDrags = true;
    dragRunning = false;
    lastDragEvent = null;
    lastMagnet = null;
    straightGuides = [];
    portCoordNodeToUpdate = null;
    currentProximityCandidates = [];
    laneDrag = null;
    lanePreview = null;
    arrowMoved = false;
    if (machine.current === 'dragging') machine.send('STOP_DRAG');
    // A card still being placed must not hold the sync off for the new workflow.
    if (machine.current === 'dropping') machine.send('DROP_CANCELLED');
  }
  /** What xyflow last moved the cards by. */
  let lastDragEvent: MouseEvent | TouchEvent | null = null;

  /**
   * xyflow gives up a drag without saying so (a second finger, a dragged card
   * that is gone). Once the button or the last finger is up, a drag that had no
   * drop ends here: nothing moved, and the cards show where they are saved.
   */
  function releaseDrag(event: MouseEvent | TouchEvent): void {
    if (!dragRunning || ('touches' in event && event.touches.length > 0)) return;
    // After xyflow's own handlers, which tell of an ordinary drop.
    setTimeout(() => {
      if (dragRunning) giveUpDrag();
    });
  }

  /** End a drag with nothing saved: the cards show where they are. */
  function giveUpDrag(): void {
    dragRunning = false;
    portCoordNodeToUpdate = null;
    lastMagnet = null;
    straightGuides = [];
    laneDrag = null;
    if (currentProximityCandidates.length > 0) {
      flowEdges = ProximityConnectHelper.removePreviewEdges(flowEdges);
      currentProximityCandidates = [];
    }
    showPositions(fd.workflow.current);
    if (machine.current === 'dragging') machine.send('STOP_DRAG');
  }

  /** Guide lines along the wires a dragged node has snapped straight. */
  let straightGuides = $state.raw<StraightGuide[]>([]);
  /** The last magnetic shift of the running drag, re-applied at drag stop (xyflow rewrites the raw position then). */
  let lastMagnet: { dy: number; ids: Set<string> } | null = null;

  /** Move nodes vertically (flow units) in the canvas state. */
  function shiftNodes(ids: ReadonlySet<string>, dy: number): void {
    flowNodes = flowNodes.map((n) =>
      ids.has(n.id) ? { ...n, position: { x: n.position.x, y: n.position.y + dy } } : n
    );
  }

  /**
   * Magnetic alignment: when a wire from a dragged node is within 10px of
   * straight, shift the dragged node(s) so it is exactly straight and show a
   * guide along it. Alt switches it off. xyflow recomputes the position from
   * the pointer on every move, so the shift never accumulates.
   */
  function applyMagnet(
    dragged: WorkflowNodeType[],
    event: MouseEvent | TouchEvent | null | undefined
  ): void {
    const none = (): void => {
      lastMagnet = null;
      if (straightGuides.length > 0) straightGuides = [];
    };
    if (!canvasEditable || !canvasControllerRef || dragged.length === 0) return none();
    const moving = new Set(dragged.map((n) => n.id));
    // A wire that is not drawn (it runs through a bus) has nothing to straighten.
    const wires = canvasControllerRef.canvasWireEnds(
      ProximityConnectHelper.removePreviewEdges(flowEdges).filter((edge) => !edge.hidden)
    );
    const positions = new Map(flowNodes.map((n) => [n.id, n.position]));
    for (const n of dragged) positions.set(n.id, n.position);
    const settings = getEditorSettings();
    const { dy, guides } = snapToStraight(wires, positions, moving, {
      grid: settings.snapToGrid ? settings.gridSize : undefined,
      disabled: !!event && 'altKey' in event && event.altKey
    });
    if (dy === 0 && guides.length === 0) return none();
    lastMagnet = { dy, ids: moving };
    if (dy !== 0) shiftNodes(moving, dy);
    straightGuides = guides;
  }

  /**
   * Handle node drag - compute proximity connect preview edges
   * Called continuously during drag if proximity connect is enabled.
   * Uses port-to-port distance via the port coordinate store.
   */
  function handleNodeDrag(drag: {
    targetNode: WorkflowNodeType | null;
    nodes: WorkflowNodeType[];
    event: MouseEvent | TouchEvent;
  }): void {
    // What xyflow moved of the replaced canvas is put back.
    if (deafToDrags) return showPositions(fd.workflow.current);
    if (!dragRunning) {
      // A drag it gave up, xyflow goes on panning for, with the same event.
      if (drag.event === lastDragEvent) return showPositions(fd.workflow.current);
      // And it may not tell the start of the next one.
      handleNodeDragStart(drag);
    }
    lastDragEvent = drag.event;
    const { targetNode, nodes: draggedNodes, event } = drag;
    applyMagnet(draggedNodes, event);
    showLaneDrag(event);
    if (!getEditorSettings().proximityConnect || !targetNode || !canvasEditable) {
      if (currentProximityCandidates.length > 0) {
        flowEdges = ProximityConnectHelper.removePreviewEdges(flowEdges);
        currentProximityCandidates = [];
      }
      portCoordNodeToUpdate = null;
      return;
    }

    // Update the dragged node's port coordinates (position changed during drag)
    portCoordNodeToUpdate = targetNode;

    // Remove previous preview edges
    const baseEdges = ProximityConnectHelper.removePreviewEdges(flowEdges);

    // Find the best compatible edge using port-to-port distance
    const portCoordinates = fd.portCoordinates.coordinates;
    const candidates =
      portCoordinates.size > 0
        ? ProximityConnectHelper.findCompatibleEdgesByPortCoordinates(
            fd.portCompatibility,
            targetNode.id,
            portCoordinates,
            baseEdges,
            getEditorSettings().proximityConnectDistance
          )
        : ProximityConnectHelper.findCompatibleEdges(
            fd.portCompatibility,
            targetNode,
            flowNodes,
            baseEdges,
            getEditorSettings().proximityConnectDistance
          );

    // Create preview edges
    const previews = ProximityConnectHelper.createPreviewEdges(candidates);

    // Update state
    currentProximityCandidates = candidates;
    flowEdges = [...baseEdges, ...previews];
  }

  /**
   * Handle node drag stop
   *
   * Still in 'dragging' state — sync effect suppressed.
   * Syncs final positions to store, pushes history, then transitions to idle.
   */
  function handleNodeDragStop({
    targetNode,
    nodes: draggedNodes
  }: {
    targetNode: WorkflowNodeType | null;
    nodes: WorkflowNodeType[];
  }): void {
    if (deafToDrags) return showPositions(fd.workflow.current);
    // Locked while the card was held: the store refuses the move.
    if (fd.workflow.locked) return giveUpDrag();
    // A drag that was never told as started has no record of its cards.
    const unstarted = !dragRunning;
    dragRunning = false;
    portCoordNodeToUpdate = null;

    // xyflow wrote the raw pointer position back at drag end: put the snap back.
    if (lastMagnet && lastMagnet.dy !== 0) shiftNodes(lastMagnet.ids, lastMagnet.dy);
    lastMagnet = null;
    straightGuides = [];

    // Finalize proximity connect if there are candidates
    if (getEditorSettings().proximityConnect && currentProximityCandidates.length > 0) {
      const baseEdges = ProximityConnectHelper.removePreviewEdges(flowEdges);
      const permanentEdges = ProximityConnectHelper.createPermanentEdges(
        currentProximityCandidates
      );

      for (const edge of permanentEdges) {
        const sourceNode = flowNodes.find((n) => n.id === edge.source);
        const targetNode = flowNodes.find((n) => n.id === edge.target);
        if (sourceNode && targetNode) {
          EdgeStylingHelper.applyConnectionStyling(edge, sourceNode, targetNode);
        }
      }

      flowEdges = [...baseEdges, ...permanentEdges];
      currentProximityCandidates = [];
    }

    // Sync flowNodes/flowEdges → store
    syncFlowToStore();
    if (unstarted) settleDropped(targetNode, draggedNodes);
    else endLaneDrag();

    // Push history AFTER the drag completed
    const storeValue = fd.workflow.current;
    if (storeValue) {
      fd.workflow.pushHistory('Move node', storeValue);
    }

    // Transition to idle — sync effect is now unblocked
    machine.send('STOP_DRAG');
  }

  // ---------------------------------------------------------------------------
  // Cards and drawn lanes: every move of a card settles which lane it is in
  // ---------------------------------------------------------------------------

  /** A card drag on a canvas with lanes. */
  interface LaneDrag {
    ids: string[];
    leadId: string;
    /** Where the lead card was, as drawn. */
    from: Box;
    origin: Map<string, { x: number; y: number }>;
    sizeOf: SizeOf;
    hint: DropHint | null;
    pointer: { x: number; y: number };
  }

  let laneDrag = $state.raw<LaneDrag | null>(null);

  function laneSizes(): SizeOf {
    return canvasCardSizes(fd, fd.workflow.current?.nodes ?? []);
  }

  /** Put on the canvas the positions the store has. */
  function showPositions(workflow: Workflow | null): void {
    const at = new Map(workflow?.nodes.map((n) => [n.id, n.position]));
    flowNodes = flowNodes.map((n) => {
      const position = at.get(n.id);
      return position && (position.x !== n.position.x || position.y !== n.position.y)
        ? { ...n, position: { x: position.x, y: position.y } }
        : n;
    });
  }

  /** What a drag of the lanes shows before it is saved. */
  let lanePreview = $state.raw<Workflow | null>(null);

  /** The line followed on the canvas, by plain wires and buses alike. */
  const lineFollow = new LineFollow(() => ({
    workflow: lanePreview ?? fd.workflow.current,
    selected: soleWire(),
    enabled: tool === 'move'
  }));

  /** The wire that is all that is selected. */
  function soleWire(): string | null {
    const wires = flowEdges.filter((edge) => edge.selected && !edge.hidden);
    return wires.length === 1 && !flowNodes.some((node) => node.selected) ? wires[0].id : null;
  }

  function showLanes(workflow: Workflow): void {
    showPositions(workflow);
    lanePreview = workflow === fd.workflow.current ? null : workflow;
  }

  /** Settle cards just put somewhere, already in the store; the caller pushes the history. */
  function settleCards(ids: string[], leadId: string, sizeOf: SizeOf = laneSizes()): void {
    if (swimlanes.length === 0) return;
    if (fd.workflow.dropCards({ ids, leadId, sizeOf })) showPositions(fd.workflow.current);
  }

  function pointerOf(event: MouseEvent | TouchEvent): { x: number; y: number } {
    const point = 'touches' in event ? (event.touches[0] ?? event.changedTouches[0]) : event;
    return { x: point.clientX, y: point.clientY };
  }

  function startLaneDrag(
    target: WorkflowNodeType | null,
    dragged: WorkflowNodeType[],
    event: MouseEvent | TouchEvent
  ): void {
    laneDrag = null;
    const workflow = fd.workflow.current;
    if (!workflow || swimlanes.length === 0 || dragged.length === 0) return;
    const sizeOf = laneSizes();
    const origin = new Map(workflow.nodes.map((n) => [n.id, n.position]));
    const boxOf = (id: string): Box => {
      const { x, y } = origin.get(id)!;
      const { width, height } = sizeOf(id);
      return { left: x, top: y, right: x + width, bottom: y + height };
    };
    const pointer = pointerOf(event);
    const spot = canvasControllerRef?.canvasScreenToFlow(pointer);
    // A selection is dragged as one: the card under the pointer leads it.
    const lead =
      target?.id ??
      dragged.find((n) => {
        const box = boxOf(n.id);
        return spot && spot.x >= box.left && spot.x <= box.right
          ? spot.y >= box.top && spot.y <= box.bottom
          : false;
      })?.id ??
      dragged[0].id;
    const ids = dragged.map((n) => n.id);
    laneDrag = { ids, leadId: lead, from: boxOf(lead), origin, sizeOf, hint: null, pointer };
  }

  /** The dragged cards as the canvas has them now. */
  function draggedMoves(ids: readonly string[]): { id: string; at: { x: number; y: number } }[] {
    const dragged = new Set(ids);
    return flowNodes.filter((n) => dragged.has(n.id)).map((n) => ({ id: n.id, at: n.position }));
  }

  function showLaneDrag(event: MouseEvent | TouchEvent): void {
    const workflow = fd.workflow.current;
    if (!laneDrag || !workflow) return;
    const { ids, leadId, sizeOf } = laneDrag;
    // A dragged card that is gone, by an undo, ends what is shown about the drag.
    if (!ids.every((id) => workflow.nodes.some((n) => n.id === id))) {
      laneDrag = null;
      return;
    }
    const hint = dropHint(
      workflow,
      { moves: draggedMoves(ids), leadId, sizeOf },
      getMsgs().swimlanes
    );
    laneDrag = { ...laneDrag, hint, pointer: pointerOf(event) };
  }

  function endLaneDrag(): void {
    const drag = laneDrag;
    laneDrag = null;
    if (!drag) return;
    const moved = draggedMoves(drag.ids).some(({ id, at }) => {
      const was = drag.origin.get(id);
      return was?.x !== at.x || was.y !== at.y;
    });
    if (!moved) return;
    sayLanes(drag.ids, drag.leadId, () => settleCards(drag.ids, drag.leadId, drag.sizeOf));
  }

  /** Settle the cards of a drop there is no drag record for. */
  function settleDropped(target: WorkflowNodeType | null, dropped: WorkflowNodeType[]): void {
    const ids = dropped.map((n) => n.id);
    const leadId = target?.id ?? ids[0];
    if (leadId) sayLanes(ids, leadId, () => settleCards(ids, leadId));
  }

  /** The lane that lists a node, by name. */
  function laneNameOf(id: string): string {
    const msgs = getMsgs().swimlanes;
    for (const set of swimlanes) {
      const lane = set.lanes.find((candidate) => candidate.nodes.includes(id));
      if (lane) return laneName(set, lane, msgs);
    }
    return '';
  }

  /** Do something to cards, and say it when the lead one changed lanes. */
  function sayLanes(ids: readonly string[], leadId: string, change: () => void): void {
    const before = laneNameOf(leadId);
    change();
    const after = laneNameOf(leadId);
    const msgs = getMsgs().swimlanes;
    if (after !== before) {
      laneLayer?.say(after ? msgs.saidInto({ name: after }) : msgs.saidOut);
    }
  }

  const laneMenuActions: LaneMenuActions = {
    put(to, nodeIds) {
      syncMovedCards();
      sayLanes(nodeIds, nodeIds[0], () => {
        fd.workflow.putInLane({ nodeIds, ...to, sizeOf: laneSizes() });
      });
    },
    takeOut(nodeIds) {
      syncMovedCards();
      sayLanes(nodeIds, nodeIds[0], () => {
        fd.workflow.takeOutOfLanes({ nodeIds, sizeOf: laneSizes() });
      });
    }
  };

  /** A lane edit starts from the store: send it the cards the canvas has moved since. */
  function syncMovedCards(): void {
    const at = new Map(fd.workflow.current?.nodes.map((n) => [n.id, n.position]));
    const moved = flowNodes.some((n) => {
      const was = at.get(n.id);
      return was && (was.x !== n.position.x || was.y !== n.position.y);
    });
    if (moved) syncFlowToStore();
  }

  function laneEntries(nodes: readonly WorkflowNodeType[]) {
    const workflow = fd.workflow.current;
    if (!workflow || props.editorMode === 'test') return [];
    const ids = nodes.map((n) => n.id);
    return buildLaneEntries(workflow, ids, laneMenuActions, getMsgs().swimlanes);
  }

  /** Arrow keys moved cards and the undo step waits for the key to come up. */
  let arrowMoved = false;

  function endArrowMove(): void {
    if (!arrowMoved) return;
    arrowMoved = false;
    const storeValue = fd.workflow.current;
    if (storeValue) fd.workflow.pushHistory('Move node', storeValue);
  }

  // Undo and redo, from wherever they are asked, first give a held arrow's move
  // its step: without it they would go back one step too far.
  $effect(() => {
    fd.historyBindings.setBeforeNavigateCallback(() => {
      endArrowMove();
      fd.workflow.finalizeNodeConfig();
    });
    return () =>
      fd.historyBindings.setBeforeNavigateCallback(() => fd.workflow.finalizeNodeConfig());
  });

  // The Console undoes through the history itself, so the move also ends when
  // the keyboard or the pointer goes elsewhere.
  function endArrowMoveElsewhere(event: FocusEvent): void {
    const target = event.target as Element | null;
    if (!target?.closest?.('.svelte-flow__node, .svelte-flow__selection-wrapper')) endArrowMove();
  }

  /** Controls that have the arrow keys for themselves. */
  const ARROW_WIDGETS = [
    'slider',
    'spinbutton',
    'listbox',
    'option',
    'combobox',
    'menu',
    'menubar',
    'menuitem',
    'tablist',
    'tab',
    'radiogroup',
    'radio',
    'grid',
    'gridcell',
    'tree',
    'treeitem',
    'scrollbar',
    'textbox'
  ]
    .map((role) => `[role="${role}"]`)
    .join();

  /**
   * Keep xyflow from moving cards for this key, and leave the event as it is.
   * xyflow's card handler passes over a target that is marked as editable.
   */
  function hideFromXyflow(target: Element): void {
    if (target.hasAttribute('contenteditable')) return;
    target.setAttribute('contenteditable', 'false');
    // Not a microtask: one can run between the listeners of the same key press.
    setTimeout(() => target.removeAttribute('contenteditable'));
  }

  /**
   * The arrow keys on selected cards: moved here and not by xyflow, which tells
   * nobody, so that the move is saved, can be undone and settles in the lanes.
   * Captured before it.
   */
  function handleArrowKey(event: KeyboardEvent): void {
    const step = arrowStep(event.key, false);
    if (!step) return;
    const target = event.composedPath()[0] as Element;
    const wrapper = target.closest<HTMLElement>('.svelte-flow__node');
    if (!wrapper && !target.closest('.svelte-flow__selection-wrapper')) return;
    // With these the key is the browser's or the host's, and moves no card.
    if (event.ctrlKey || event.metaKey || event.altKey) {
      // The selection box's handler has no way round it but this.
      if (wrapper) hideFromXyflow(target);
      else event.stopPropagation();
      return;
    }
    // Typing, and a widget inside a card, have the key to themselves.
    const widget = wrapper && target !== wrapper ? target.closest(ARROW_WIDGETS) : null;
    if (
      target.closest('input, textarea, select, [contenteditable], .nokey') ||
      (widget && widget !== wrapper && wrapper!.contains(widget))
    ) {
      hideFromXyflow(target);
      return;
    }
    // As xyflow: anything else inside a card moves it.
    if (!canvasEditable) return;
    const selected = flowNodes.filter((n) => n.selected);
    const lead = wrapper ? selected.find((n) => n.id === wrapper.dataset.id) : selected[0];
    if (!lead) return;
    event.preventDefault();
    event.stopPropagation();
    // Test mode: the keys change nothing, not even on screen.
    if (props.editorMode === 'test') return;
    syncMovedCards();
    const workflow = fd.workflow.current;
    if (!workflow) return;
    // The step xyflow takes: a grid step, or 5 px, four times that with Shift.
    const size = (snapGrid?.[0] ?? 5) * (event.shiftKey ? 4 : 1);
    const ids = selected.map((n) => n.id);
    const sizeOf = laneSizes();
    const by = { x: step[0] * size, y: step[1] * size };
    let moves = arrowMoves(workflow, { ids, leadId: lead.id, by, sizeOf });
    // Without lanes a card lands on the grid, as when dragged; lanes place their own.
    if (snapGrid && swimlanes.length === 0) {
      const [gx, gy] = snapGrid;
      const snap = (value: number, grid: number) => Math.round(value / grid) * grid;
      moves = moves.map(({ id, at }) => ({ id, at: { x: snap(at.x, gx), y: snap(at.y, gy) } }));
    }
    // Against an edge nothing moves, and nothing is written.
    if (dropCards(workflow, { moves, leadId: lead.id, sizeOf }) === workflow) return;
    const at = new Map(moves.map((move) => [move.id, move.at]));
    flowNodes = flowNodes.map((n) => (at.has(n.id) ? { ...n, position: at.get(n.id)! } : n));
    sayLanes(ids, lead.id, () => {
      syncFlowToStore();
      settleCards(ids, lead.id, sizeOf);
    });
    const landed = fd.workflow.current?.nodes.find((n) => n.id === lead.id)?.position;
    const direction = event.key.replace('Arrow', '').toLowerCase();
    if (landed) canvasControllerRef?.announceMove(direction, landed);
    arrowMoved = true;
  }

  /**
   * A wire is dragged out of a port: record its type so every card can light
   * the ports that take it. NodeCard puts the port's data type on the handle.
   */
  const handleConnectStart: OnConnectStart = (event, { nodeId, handleId, handleType }) => {
    const handle =
      event.target instanceof Element ? event.target.closest('.svelte-flow__handle') : null;
    const dataType = handle instanceof HTMLElement ? handle.dataset.fdPortType : undefined;
    const portId = extractPortId(handleId ?? undefined);
    if (!nodeId || !portId || !handleType || !dataType) {
      fd.connectDrag.set(null);
      return;
    }
    fd.connectDrag.set({
      nodeId,
      direction: handleType === 'source' ? 'output' : 'input',
      portId,
      dataType
    });
  };

  /**
   * Handle new connections between nodes.
   * The connection details aren't needed — SvelteFlow auto-creates the edge
   * via bind:edges; this only drives the state machine and history snapshot.
   */
  async function handleConnect(): Promise<void> {
    machine.send('START_CONNECT');

    // SvelteFlow auto-creates the edge via bind:edges — wait for DOM update
    await tick();

    // Apply styling to all edges (including the new one)
    flowEdges = EdgeStylingHelper.updateEdgeStyles(flowEdges, flowNodes);

    // Sync to store
    syncFlowToStore();

    const storeValue = fd.workflow.current;
    if (storeValue) {
      fd.workflow.pushHistory('Add connection', storeValue);
    }

    machine.send('CONNECTION_MADE');
  }

  /**
   * Handle before delete - show confirmation dialog if enabled in settings
   *
   * This callback is called before nodes/edges are deleted.
   * Return true to proceed with deletion, false to cancel.
   *
   * @param params - Object containing nodes and edges to be deleted
   * @returns Promise resolving to true if deletion should proceed, false to cancel
   */
  async function handleBeforeDelete(params: {
    nodes: WorkflowNodeType[];
    edges: WorkflowEdge[];
  }): Promise<boolean> {
    // If confirmDelete setting is enabled, show confirmation dialog
    if (getBehaviorSettings().confirmDelete) {
      const message = getMsgs().deleteQuestion({
        what: words.count(params.nodes, params.edges.length)
      });

      // Show native confirmation dialog
      const confirmed = window.confirm(message);
      if (!confirmed) {
        return false;
      }
    }

    // Don't push to history here - we'll push AFTER deletion in handleNodesDelete
    // This ensures undo will restore the state before deletion
    return true;
  }

  /**
   * Handle node deletion - automatically remove connected edges and push to history
   */
  function handleNodesDelete(params: { nodes: WorkflowNodeType[]; edges: WorkflowEdge[] }): void {
    machine.send('START_DELETE');

    const deletedNodeIds = new Set(params.nodes.map((node) => node.id));

    // Filter out edges connected to deleted nodes
    flowEdges = flowEdges.filter(
      (edge) => !deletedNodeIds.has(edge.source) && !deletedNodeIds.has(edge.target)
    );

    // Sync to store
    syncFlowToStore();

    // Push to history AFTER the deletion so undo restores the previous state
    const nodeCount = params.nodes.length;
    const edgeCount = params.edges.length;
    let description = 'Delete';
    if (nodeCount > 0 && edgeCount > 0) {
      description = `Delete ${nodeCount} node${nodeCount > 1 ? 's' : ''} and ${edgeCount} connection${edgeCount > 1 ? 's' : ''}`;
    } else if (nodeCount > 0) {
      description = `Delete ${nodeCount} node${nodeCount > 1 ? 's' : ''}`;
    } else if (edgeCount > 0) {
      description = `Delete ${edgeCount} connection${edgeCount > 1 ? 's' : ''}`;
    }
    const storeValue = fd.workflow.current;
    if (storeValue) {
      fd.workflow.pushHistory(description, storeValue);
    }

    machine.send('DELETE_COMPLETE');
  }

  // Edge styling will be handled when edges are first created or manually updated

  // Configure endpoints when props change
  $effect(() => {
    if (props.endpointConfig) {
      ConfigurationHelper.configureEndpoints(fd.api, props.endpointConfig, props.authProvider);
    }
  });

  /**
   * Cached cycle check — skips DFS during drag/connect via FSM suppressEffect guard.
   * $derived deduplicates the boolean result so the template only re-renders on change.
   */
  let hasCycles = $derived.by(() => {
    if (machine.permissions.suppressEffect) return false;
    return WorkflowOperationsHelper.checkWorkflowCycles(flowNodes, flowEdges);
  });

  /**
   * Create a node from node-type JSON at a flow position, append it to the
   * canvas and the store, and record the "Add node" history entry. Shared by
   * the sidebar drop and the context menu's `addNode` action.
   *
   * The node is on the canvas (and in the store) synchronously; `done`
   * resolves once the history entry has been pushed.
   */
  function placeNode(
    nodeTypeData: string,
    position: { x: number; y: number },
    options: { history?: boolean; emptyLabel?: boolean } = {}
  ): { id: string | null; done: Promise<void> } {
    const { history = true, emptyLabel = false } = options;
    // The store refuses the node when locked; the canvas must not show it either.
    if (!canvasEditable) return { id: null, done: Promise.resolve() };
    // The machine's `dropping` state is what holds the store -> canvas sync
    // off while a node is added (see its permissions), so every placement
    // goes through it, not only a sidebar drop.
    machine.send('START_DROP');
    const load = fd.workflow.loadGeneration;

    const newNode = NodeOperationsHelper.createNodeFromDrop(nodeTypeData, position, flowNodes);

    if (!newNode) {
      logger.warn('Failed to create node from drop data');
      machine.send('DROP_COMPLETE');
      return { id: null, done: Promise.resolve() };
    }

    // Add the node callbacks and append to flowNodes for immediate visual feedback
    const nodeWithCallback = withNodeCallbacks(
      emptyLabel ? { ...newNode, data: { ...newNode.data, label: '' } } : newNode
    );
    flowNodes = [...flowNodes, nodeWithCallback];

    // Sync to store
    syncFlowToStore();

    const done = (async () => {
      await tick();
      // Another workflow was loaded meanwhile: this card and the `dropping`
      // state are gone with the old one.
      if (fd.workflow.loadGeneration !== load) return;
      // Before the wait for the card's size: an edit from elsewhere in that
      // time must reach the canvas, or the next edit here would undo it.
      machine.send('DROP_COMPLETE');
      if (!history) return;

      await settleNewCard(newNode.id);
      if (fd.workflow.loadGeneration !== load) return;
      const storeValue = fd.workflow.current;
      if (storeValue) fd.workflow.pushHistory('Add node', storeValue);
    })();

    return { id: newNode.id, done };
  }

  /** A new card joins the lane it landed on, once it is measured. */
  async function settleNewCard(id: string): Promise<void> {
    if (swimlanes.length === 0) return;
    const load = fd.workflow.loadGeneration;
    for (let frame = 0; frame < 10 && fd.measureNode && !fd.measureNode(id); frame++) {
      await new Promise(requestAnimationFrame);
    }
    // A workflow loaded meanwhile may have a card of the same id, which did not move.
    if (fd.workflow.loadGeneration === load) settleCards([id], id);
  }

  /**
   * Handle drop event and add new node to canvas
   */
  async function handleNodeDrop(
    nodeTypeData: string,
    position: { x: number; y: number }
  ): Promise<void> {
    await placeNode(nodeTypeData, position).done;
  }

  // ---------------------------------------------------------------------------
  // Canvas context menu
  // ---------------------------------------------------------------------------

  interface OpenContextMenu {
    ctx: ContextMenuContext;
    entries: ContextMenuEntry[];
    /** Viewport (client) position; the menu is in the top layer. */
    x: number;
    y: number;
  }

  let openMenu = $state.raw<OpenContextMenu | null>(null);
  let canvasEl: HTMLDivElement | undefined = $state();

  // Canvas width, tracked on the canvas element (not the window): the editor can
  // sit in a narrow column of a wider page. Drives the minimap's 800 px rule.
  let canvasWidth: number | undefined = $state();
  $effect(() => {
    if (!canvasEl) return;
    const el = canvasEl;
    canvasWidth = el.clientWidth;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) canvasWidth = entry.contentRect.width;
    });
    observer.observe(el);
    return () => observer.disconnect();
  });

  // A message link's node lights up here, and the node under the pointer
  // lights its messages (fd.highlight). A class on xyflow's own node wrapper,
  // so every node type gets it without knowing about it.
  const LINKED_CLASS = 'fd-node-linked';
  $effect(() => {
    const id = fd.highlight.canvasNodeId;
    // Re-run when nodes are (re)rendered so a node that mounts later is lit too.
    void flowNodes;
    if (!id || !canvasEl) return;
    const el = canvasEl.querySelector<HTMLElement>(
      `.svelte-flow__node[data-id="${CSS.escape(id)}"]`
    );
    el?.classList.add(LINKED_CLASS);
    return () => el?.classList.remove(LINKED_CLASS);
  });

  function nodeIdAt(target: EventTarget | null): string | null {
    const el = (target as Element | null)?.closest?.('.svelte-flow__node');
    return el?.getAttribute('data-id') ?? null;
  }
  function handleCanvasOver(event: MouseEvent): void {
    const id = nodeIdAt(event.target);
    if (id !== null) fd.highlight.hoverNode(id);
  }
  function handleCanvasOut(event: MouseEvent): void {
    const leaving = nodeIdAt(event.target);
    if (leaving !== null && nodeIdAt(event.relatedTarget) !== leaving) fd.highlight.hoverNode(null);
  }

  /** Whether a node's registered component edits its text in place (the caption). */
  function nodeEditsInPlace(node: WorkflowNodeType): boolean {
    return (
      !!node.data.metadata &&
      fd.nodes.editsInPlace(
        resolveComponentName(fd.nodes, node.data.metadata, node.data.config?.nodeType as string)
      )
    );
  }

  /**
   * Ids of in-place nodes that were just added and have no history entry yet.
   * Their first save pushes "Add caption"; cancelling or leaving them empty
   * removes them without a trace.
   */
  const pendingNewIds = new Set<string>();

  /** Remove a node and its edges from the canvas and the store, without a history entry. */
  function removeNode(id: string): void {
    flowNodes = flowNodes.filter((n) => n.id !== id);
    flowEdges = flowEdges.filter((e) => e.source !== id && e.target !== id);
    syncFlowToStore();
  }

  /**
   * An in-place edit ended (see CaptionNode): `text` is what was typed, or
   * null when the user cancelled. `decideInlineCommit` holds the rules and
   * cleans the text.
   */
  async function handleInlineCommit(id: string, text: string | null): Promise<void> {
    const node = flowNodes.find((n) => n.id === id);
    const isNew = pendingNewIds.delete(id);
    // Gone (undo, workflow switch).
    if (!node) return;
    // A locked store refuses every change, so the canvas must not make one
    // either: the node stays as it is. A read-only editor is not locked: the
    // edit that was in progress ends like any other.
    if (fd.workflow.locked) return;

    const { outcome, label } = decideInlineCommit(text, node.data.label ?? '', isNew);
    if (outcome === 'none') return;

    if (outcome === 'remove') {
      removeNode(id);
      return;
    }

    flowNodes = flowNodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, label } } : n));
    syncFlowToStore();
    if (outcome === 'add' && swimlanes.length > 0) {
      const load = fd.workflow.loadGeneration;
      await tick();
      await settleNewCard(id);
      if (fd.workflow.loadGeneration !== load) return;
    }
    const storeValue = fd.workflow.current;
    if (storeValue) {
      fd.workflow.pushHistory(outcome === 'add' ? 'Add caption' : 'Edit caption', storeValue);
    }
  }

  const contextMenuActions: ContextMenuActions = {
    addNode(metadata: NodeMetadata, position, options) {
      const editsHere =
        options?.edit === true && fd.nodes.editsInPlace(resolveComponentName(fd.nodes, metadata));
      if (!editsHere) return placeNode(JSON.stringify(metadata), position).id;

      // New in-place node: empty text, no history entry until the first save.
      const { id } = placeNode(JSON.stringify(metadata), position, {
        history: false,
        emptyLabel: true
      });
      if (id) {
        pendingNewIds.add(id);
        fd.inlineEdit.request(id);
      }
      return id;
    },
    async deleteNodes(ids) {
      if (ids.length === 0) return;
      // Through xyflow so confirm-delete, edge removal and history all apply.
      await canvasControllerRef?.canvasDeleteNodes(ids);
    },
    openConfig(id) {
      const node = flowNodes.find((n) => n.id === id);
      if (!node || !props.openConfigSidebar) return;
      // Same node shape UniversalNode's Enter key passes.
      props.openConfigSidebar({
        id,
        type: node.data.metadata?.type ?? 'default',
        data: node.data
      } as WorkflowNodeType);
    },
    editInPlace(id) {
      fd.inlineEdit.request(id);
    },
    duplicateNode(id) {
      const source = flowNodes.find((n) => n.id === id);
      const data = source && duplicateNodeData($state.snapshot(source));
      if (!source || !data) return;
      // The same path as a sidebar drop, so the id, history entry and sync all apply.
      placeNode(
        JSON.stringify({ type: 'node', nodeData: data }),
        duplicatePosition(source, getEditorSettings().gridSize)
      );
    },
    tidyLayout() {
      tidyLayout();
    },
    tidyNodes(ids) {
      tidyNodes(ids);
    },
    hideUnconnectedPorts(ids) {
      changePortExposure(ids, 'hide');
    },
    countUnconnectedPorts(ids) {
      return countExposureChanges(ids, 'hide');
    },
    showHiddenPorts(ids) {
      changePortExposure(ids, 'show');
    },
    countHiddenPorts(ids) {
      return countExposureChanges(ids, 'show');
    },
    get swapNode() {
      const swap = props.onSwapNode;
      return swap ? (id: string) => swap(id) : undefined;
    }
  };

  // ---------------------------------------------------------------------------
  // "Tidy up": the layout commands from the canvas button, the menus and the keys
  // ---------------------------------------------------------------------------

  /** A command context on this instance, for the layout commands. Null without a workflow. */
  function layoutContext() {
    return createStoreCommandContext(fd.nodeTypes.current ?? [], undefined, fd);
  }

  /** The layout counts of a layout command's result, if it has them. */
  function layoutData(result: CommandResult): LayoutResultData | undefined {
    return result.ok && result.data && 'changed' in result.data ? result.data : undefined;
  }

  /** The selected nodes when they are a group: what Tidy up then works on. */
  const tidyGroup = $derived.by(() => {
    const ids = flowNodes.filter((n) => n.selected).map((n) => n.id);
    return ids.length > 1 ? ids : [];
  });
  const tidyMembers = $derived.by(() => {
    if (tidyGroup.length === 0) return [];
    const ids = new Set(tidyGroup);
    return flowNodes.filter((node) => ids.has(node.id));
  });

  /**
   * Tidy the whole graph, or these nodes only (`layout beautify`): one undo step, or "already
   * tidy" and nothing moves.
   */
  function tidyLayout(
    nodeIds: readonly string[] = tidyGroup,
    lanes?: { setId: string; laneId?: string }
  ): void {
    if (!canvasEditable) return;
    const context = layoutContext();
    if (!context || flowNodes.length === 0) return;
    const msgs = getMsgs().tidy;
    const from = positionsOf(flowNodes);
    const result = executeCommand(
      {
        type: 'beautify_layout',
        ...(nodeIds.length ? { nodeIds: [...nodeIds] } : {}),
        ...(lanes && { lanes })
      },
      context
    );
    // A refusal (too many nodes) is not "already tidy": say what it is.
    if (!result.ok) {
      showError({
        title: result.code === 'TOO_LARGE' ? msgs.tooLarge : msgs.button,
        body: result.error
      });
      return;
    }
    announceTidy(
      layoutData(result),
      from,
      nodeIds.length ? msgs.nodesAlreadyTidy : msgs.alreadyTidy
    );
  }

  /** Place every card and bus anew (`layout auto`): one undo step, and the view fits the result. */
  async function autoLayout(): Promise<void> {
    if (!canvasEditable) return;
    const context = layoutContext();
    if (!context || flowNodes.length === 0) return;
    const msgs = getMsgs().tidy;
    const result = executeCommand({ type: 'auto_layout' }, context);
    if (!result.ok) {
      showError({ title: msgs.auto, body: result.error });
      return;
    }
    showSuccess({
      title: msgs.autoDone,
      action: { label: msgs.undo, onClick: () => fd.historyBindings.undo() }
    });
    // No slide: the cards can land far away, so the view goes there with them.
    await tick();
    canvasControllerRef?.canvasFitWhenMeasured();
  }

  /** Tidy these nodes: one by itself (`layout node beautify`), several as a group. */
  function tidyNodes(ids: readonly string[]): void {
    if (!canvasEditable || ids.length === 0) return;
    if (ids.length > 1) {
      tidyLayout(ids);
      return;
    }
    const context = layoutContext();
    if (!context) return;
    const from = positionsOf(flowNodes);
    // A beautify that changes nothing writes nothing, so it leaves no undo entry.
    const result = executeCommand({ type: 'beautify_node', nodeId: ids[0] }, context);
    const node = flowNodes.find((n) => n.id === ids[0]);
    const other = node && words.kindOf(node) !== 'step' ? words.termFor(node) : null;
    const { nodeAlreadyTidy, otherAlreadyTidy } = getMsgs().tidy;
    announceTidy(
      layoutData(result),
      from,
      other ? otherAlreadyTidy({ kind: other }) : nodeAlreadyTidy
    );
  }

  function positionsOf(nodes: readonly WorkflowNodeType[]): Map<string, { x: number; y: number }> {
    return new Map(nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y }]));
  }

  /** The toast after a tidy, and the cards sliding from where they were. */
  function announceTidy(
    data: LayoutResultData | undefined,
    from: Map<string, { x: number; y: number }>,
    alreadyTidy: string
  ): void {
    const msgs = getMsgs().tidy;
    if (!data?.changed) {
      showInfo({ title: alreadyTidy, body: msgs.alreadyTidyBody });
      return;
    }
    const parts = describeTidy(data, msgs);
    showSuccess({
      title: msgs.done,
      ...(parts.length ? { body: parts.join(' · ') } : {}),
      action: { label: msgs.undo, onClick: () => fd.historyBindings.undo() }
    });
    void animateFrom(from);
  }

  /**
   * Slide the cards from `from` to where the store now has them. Only the canvas moves: the
   * store and the history already hold the end state. Stops when the workflow changes again
   * (an undo, an edit) and skips the slide under reduced motion.
   */
  async function animateFrom(from: Map<string, { x: number; y: number }>): Promise<void> {
    if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    await tick();
    const target = fd.workflow.current;
    const to = positionsOf(flowNodes);
    if (tweenPositions(from, to, 0).size === 0) return;
    const tween = { target, to };
    tidyTween = tween;
    const start = performance.now();
    const frame = (now: number) => {
      if (tidyTween !== tween) return;
      if (fd.workflow.current !== target) {
        tidyTween = null;
        return;
      }
      const t = (now - start) / TIDY_ANIMATION_MS;
      const at = t >= 1 ? to : tweenPositions(from, to, t);
      flowNodes = flowNodes.map((n) => {
        const position = at.get(n.id);
        return position ? { ...n, position } : n;
      });
      if (t < 1) requestAnimationFrame(frame);
      else tidyTween = null;
    };
    requestAnimationFrame(frame);
  }

  /** The running tidy slide, if any: the workflow it belongs to and where the cards end up. */
  let tidyTween: {
    target: unknown;
    to: Map<string, { x: number; y: number }>;
  } | null = null;

  /**
   * Stop a running tidy slide and put the cards at its end positions, so a sync to the store
   * never commits a half-moved card.
   */
  function finishTidyAnimation(): void {
    const tween = tidyTween;
    if (!tween) return;
    tidyTween = null;
    if (fd.workflow.current !== tween.target) return;
    flowNodes = flowNodes.map((n) => {
      const position = tween.to.get(n.id);
      return position ? { ...n, position } : n;
    });
  }

  /** How many ports a bulk exposure change would touch on these nodes. */
  function countExposureChanges(ids: readonly string[], mode: PortExposureMode): number {
    const workflow = fd.workflow.current;
    if (!workflow) return 0;
    return workflow.nodes
      .filter((n) => ids.includes(n.id))
      .reduce((sum, n) => sum + exposureCandidates(n, workflow, mode).length, 0);
  }

  /**
   * "Hide unconnected ports" / "Show hidden ports": a real exposure edit of
   * each node's `config.ports` (the same one the Ports form's eye makes), as
   * one undo step. Hidden ports leave the canvas and stop being wireable.
   */
  function changePortExposure(ids: readonly string[], mode: PortExposureMode): void {
    const workflow = fd.workflow.current;
    if (!canvasEditable || !workflow) return;
    const changes = new Map<string, ReturnType<typeof applyPortExposure>>();
    for (const node of workflow.nodes) {
      if (!ids.includes(node.id)) continue;
      if (exposureCandidates(node, workflow, mode).length === 0) continue;
      changes.set(node.id, applyPortExposure(node, workflow, mode));
    }
    if (changes.size === 0) return;
    flowNodes = flowNodes.map((n) => {
      if (!changes.has(n.id)) return n;
      return { ...n, data: { ...n.data, config: withPorts(n.data.config, changes.get(n.id)) } };
    });
    syncFlowToStore();
    const storeValue = fd.workflow.current;
    if (storeValue) {
      fd.workflow.pushHistory(
        mode === 'hide' ? 'Hide unconnected ports' : 'Show hidden ports',
        storeValue
      );
    }
  }

  /**
   * Snap a flow position to the grid cell it falls in (floor, not round), so
   * a node added from the menu has its top-left on the cell that was clicked.
   */
  function snapPosition(position: { x: number; y: number }): { x: number; y: number } {
    const settings = getEditorSettings();
    if (!settings.snapToGrid) return position;
    const grid = settings.gridSize;
    return { x: Math.floor(position.x / grid) * grid, y: Math.floor(position.y / grid) * grid };
  }

  function closeContextMenu(): void {
    openMenu = null;
  }

  /** Run a menu entry. The menu closes first: running may open another one. */
  function selectContextMenuEntry(entry: ContextMenuEntry): void {
    const menu = openMenu;
    if (!menu) return;
    openMenu = null;
    runContextMenuEntry(entry, menu.ctx);
  }

  /**
   * Open the menu for a target at a viewport (client) point. Returns false
   * when there is nothing to show, so the caller leaves the browser's own
   * menu alone.
   */
  function showContextMenu(
    target: ContextMenuTarget,
    nodes: WorkflowNodeType[],
    clientX: number,
    clientY: number
  ): boolean {
    if (!canvasEditable || !canvasControllerRef) return false;

    const ctx: ContextMenuContext = {
      target,
      nodes,
      position: snapPosition(canvasControllerRef.canvasScreenToFlow({ x: clientX, y: clientY })),
      nodeTypes: fd.nodeTypes.current,
      actions: contextMenuActions
    };
    const entries = resolveContextMenuEntries(ctx, props.contextMenu, getMsgs().contextMenu, {
      editsInPlace: nodeEditsInPlace,
      words,
      nodeEntries: (node) => [...busEntries(node.id, clientX, clientY), ...laneEntries([node])],
      selectionEntries: laneEntries
    });
    if (entries.length === 0) {
      openMenu = null;
      return false;
    }

    openMenu = { ctx, entries, x: clientX, y: clientY };
    return true;
  }

  /** A bus is connected only on a canvas that can be edited, outside Test mode. */
  function busEntries(nodeId: string, x: number, y: number) {
    const workflow = fd.workflow.current;
    if (!workflow || !busesDrawn || props.editorMode === 'test') return [];
    return buildNodeBusEntries(
      workflow,
      nodeId,
      {
        plug: (busId, id) => busLayer?.plug(busId, id),
        lines: (busId, id) => busLayer?.openLines(busId, id, x, y)
      },
      getMsgs().bus
    );
  }

  /** Right-click or keyboard on a node: select it alone first, unless it is part of a multi-selection. */
  function openNodeMenu(nodeId: string, clientX: number, clientY: number): void {
    const node = flowNodes.find((n) => n.id === nodeId);
    if (!node) return;

    const selected = flowNodes.filter((n) => n.selected);
    if (node.selected && selected.length > 1) {
      showContextMenu('selection', selected, clientX, clientY);
      return;
    }

    if (!node.selected || selected.length > 1) {
      flowNodes = flowNodes.map((n) =>
        n.selected === (n.id === nodeId) ? n : { ...n, selected: n.id === nodeId }
      );
    }
    showContextMenu('node', [flowNodes.find((n) => n.id === nodeId) ?? node], clientX, clientY);
  }

  /**
   * The menu of a wire, which has one only while there is a bus to put it on.
   * False leaves the press to do what it does without it. A selected wire
   * stands for every selected wire, unless cards are selected with them.
   */
  function openWireMenu(edgeId: string, clientX: number, clientY: number): boolean {
    const wire = flowEdges.find((edge) => edge.id === edgeId);
    if (!canvasEditable || !wire || (wire.selected && flowNodes.some((n) => n.selected))) {
      return false;
    }
    const ids = wire.selected
      ? flowEdges.filter((edge) => edge.selected && !edge.hidden).map((edge) => edge.id)
      : [edgeId];
    if (!busLayer?.openWireMenu(ids, clientX, clientY)) return false;
    openMenu = null;
    return true;
  }

  function handleNodeContextMenu({
    event,
    node
  }: {
    event: MouseEvent;
    node: WorkflowNodeType;
  }): void {
    if (!canvasEditable) return;
    // A port has its own menu (publish it in the workflow interface).
    const handle =
      event.target instanceof Element ? event.target.closest('.svelte-flow__handle') : null;
    if (handle && showPortMenu(handle as HTMLElement, event.clientX, event.clientY)) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    openNodeMenu(node.id, event.clientX, event.clientY);
  }

  // ---------------------------------------------------------------------------
  // Workflow interface: the tags beside published ports
  // ---------------------------------------------------------------------------

  /** The name being typed beside a port (a new entry, or a rename). */
  let tagEdit = $state.raw<InterfaceTagEdit | null>(null);

  /** Write an interface edit through the store: one undo step, marks the workflow dirty. */
  function applyInterfaceEdit(
    result: ReturnType<typeof exposePortAsEntry> | ReturnType<typeof renameInterfaceEntry>
  ): void {
    if (!result) return;
    fd.workflow.editInterface(result.interface, result.edit);
  }

  const interfaceMenuActions: InterfaceMenuActions = {
    expose(target: PortTarget) {
      // The port id, folded to the id alphabet, is the starting name; the person
      // edits it in the ghost tag.
      const wf = fd.workflow.current?.interface;
      const taken = (target.direction === 'input' ? wf?.inputs : wf?.outputs) ?? [];
      tagEdit = {
        mode: 'expose',
        ...target,
        value: seedInterfaceId(
          target.portId,
          target.direction,
          taken.map((e) => e.id)
        )
      };
    },
    rename(target: PortTarget) {
      const workflow = fd.workflow.current;
      const entry =
        workflow && entryAtPort(workflow, target.nodeId, target.direction, target.portId);
      if (entry) tagEdit = { mode: 'rename', ...target, entryId: entry.id, value: entry.id };
    },
    remove(target: PortTarget) {
      const workflow = fd.workflow.current;
      const entry =
        workflow && entryAtPort(workflow, target.nodeId, target.direction, target.portId);
      if (workflow && entry)
        applyInterfaceEdit(removeInterfaceEntry(workflow, target.direction, entry.id));
    }
  };

  function commitTagEdit(): void {
    const edit = tagEdit;
    const workflow = fd.workflow.current;
    tagEdit = null;
    if (!edit || !workflow) return;
    applyInterfaceEdit(
      edit.mode === 'expose'
        ? exposePortAsEntry(workflow, edit, edit.value)
        : renameInterfaceEntry(workflow, edit.direction, edit.entryId ?? '', edit.value)
    );
  }

  const portMenuActions: PortMenuActions = {
    ...interfaceMenuActions,
    connectTo(target: PortTarget) {
      openConnectPicker(target);
    }
  };

  /** The "Connect to…" picker, while open. */
  interface OpenConnectPicker {
    target: PortTarget;
    portName: string;
    candidates: ReturnType<typeof listConnectCandidates>;
    /** Viewport (client) position; the picker is in the top layer. */
    x: number;
    y: number;
  }

  let connectPicker = $state.raw<OpenConnectPicker | null>(null);
  /** Where the port menu was opened, which is where its picker opens. */
  let portMenuAt: { x: number; y: number } | null = null;

  function openConnectPicker(target: PortTarget): void {
    const workflow = fd.workflow.current;
    const at = portMenuAt;
    if (!workflow || !at) return;
    const node = flowNodes.find((n) => n.id === target.nodeId);
    const port = node
      ? ProximityConnectHelper.getAllPorts(node, target.direction).find(
          (p) => p.id === target.portId
        )
      : undefined;
    connectPicker = {
      target,
      portName: port?.name ?? target.portId,
      candidates: listConnectCandidates(workflow, fd.portCompatibility, target),
      x: at.x,
      y: at.y
    };
  }

  /** A port was picked in "Connect to…": the same edge a drag-connect makes. */
  function connectToCandidate(candidate: ConnectCandidate): void {
    const picker = connectPicker;
    connectPicker = null;
    if (!picker || !canvasEditable || candidate.connected) return;
    const edge = buildConnectEdge(picker.target, candidate);
    const sourceNode = flowNodes.find((n) => n.id === edge.source);
    const targetNode = flowNodes.find((n) => n.id === edge.target);
    if (!sourceNode || !targetNode) return;
    EdgeStylingHelper.applyConnectionStyling(edge, sourceNode, targetNode);
    flowEdges = [...flowEdges, edge];
    syncFlowToStore();
    const storeValue = fd.workflow.current;
    if (storeValue) fd.workflow.pushHistory('Add connection', storeValue);
  }

  /** Open the menu of a port (a handle element). False when it has nothing to offer. */
  function showPortMenu(handle: HTMLElement, clientX: number, clientY: number): boolean {
    const workflow = fd.workflow.current;
    const handleId = handle.dataset.handleid;
    const nodeId = handle.dataset.nodeid;
    const direction = extractDirection(handleId);
    const portId = extractPortId(handleId);
    if (!workflow || !nodeId || !direction || !portId || !canvasControllerRef) return false;
    return openPortMenuAt({ nodeId, direction, portId }, clientX, clientY);
  }

  function openPortMenuAt(target: PortTarget, clientX: number, clientY: number): boolean {
    const workflow = fd.workflow.current;
    const node = flowNodes.find((n) => n.id === target.nodeId);
    if (!workflow || !node || !canvasControllerRef) return false;
    const entries = buildPortMenuEntries(workflow, target, portMenuActions, getMsgs().contextMenu, {
      workflowInterface: fd.workflowInterface
    });
    if (busesDrawn && props.editorMode !== 'test') {
      const onBus = buildPortBusEntries(
        workflow,
        target,
        {
          put: (busId, { nodeId, portId }) => busLayer?.put(busId, nodeId, 'source', portId),
          take: (busId, { nodeId, portId }) => busLayer?.put(busId, nodeId, 'target', portId)
        },
        getMsgs().bus
      );
      if (onBus.length > 0 && entries.length > 0) {
        entries.push({ id: 'separator-bus', separator: true });
      }
      entries.push(...onBus);
    }
    if (entries.length === 0) return false;
    portMenuAt = { x: clientX, y: clientY };
    openMenu = {
      ctx: {
        target: 'node',
        nodes: [node],
        position: canvasControllerRef.canvasScreenToFlow({ x: clientX, y: clientY }),
        nodeTypes: fd.nodeTypes.current,
        actions: contextMenuActions
      },
      entries,
      x: clientX,
      y: clientY
    };
    return true;
  }

  // A name being typed beside a port is saved when the lock arrives, while the
  // store still accepts it. (A node's own label is saved by the caption's blur,
  // which the lock store triggers right after.)
  $effect(() => fd.lock.onBeforeLock(() => tagEdit && commitTagEdit()));
  // So does a held arrow's move get its step, which a locked store would refuse.
  $effect(() => fd.lock.onBeforeLock(endArrowMove));

  // A name being typed never outlives edit mode, its workflow, or its port (undo).
  $effect(() => {
    if (!canvasEditable) tagEdit = null;
  });
  $effect(() => {
    void svelteFlowKey;
    tagEdit = null;
  });

  function handleSelectionContextMenu({
    event,
    nodes
  }: {
    event: MouseEvent;
    nodes: WorkflowNodeType[];
  }): void {
    if (!canvasEditable) return;
    event.preventDefault();
    showContextMenu(
      nodes.length > 1 ? 'selection' : 'node',
      nodes.map((n) => flowNodes.find((f) => f.id === n.id) ?? n),
      event.clientX,
      event.clientY
    );
  }

  function handlePaneContextMenu({ event }: { event: MouseEvent }): void {
    if (!canvasEditable) return;
    // Only take over the right-click when the pane menu has entries.
    if (showContextMenu('pane', [], event.clientX, event.clientY)) event.preventDefault();
  }

  /**
   * A key press belongs to the canvas when it comes from inside it, or from the canvas region
   * around it: a click on the empty canvas and the "Skip to the canvas" link both focus that region.
   */
  function onCanvas(target: HTMLElement): boolean {
    if (target.closest('.flowdrop-canvas')) return true;
    return target.getAttribute('role') === 'region' && !!canvasEl && target.contains(canvasEl);
  }

  /**
   * Shift+F10 / the Menu key: on a focused node wrapper open that node's menu
   * anchored at the node; elsewhere in the canvas open the pane menu at the
   * viewport centre. Returns true when the key was handled.
   */
  function handleMenuKey(event: KeyboardEvent, target: HTMLElement): boolean {
    const isMenuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
    if (!isMenuKey || !canvasEditable) return false;
    if (!onCanvas(target) || target.closest('.canvas-context-menu')) return false;

    event.preventDefault();

    const wireId = target.classList.contains('svelte-flow__edge') ? target.dataset.id : undefined;
    if (wireId) {
      const rect = target.getBoundingClientRect();
      if (openWireMenu(wireId, rect.left + rect.width / 2, rect.top + rect.height / 2)) return true;
    }

    const wrapper = target.classList.contains('svelte-flow__node') ? target : null;
    const nodeId = wrapper?.dataset.id;
    if (wrapper && nodeId) {
      const rect = wrapper.getBoundingClientRect();
      openNodeMenu(nodeId, rect.left + rect.width / 2, rect.top + rect.height / 2);
      return true;
    }

    const flowEl = canvasEl?.querySelector('.svelte-flow') ?? canvasEl;
    if (flowEl) {
      const rect = flowEl.getBoundingClientRect();
      showContextMenu('pane', [], rect.left + rect.width / 2, rect.top + rect.height / 2);
    }
    return true;
  }

  // Menus never outlive edit mode or the workflow they were opened on.
  $effect(() => {
    if (!canvasEditable) {
      openMenu = null;
      connectPicker = null;
    }
  });
  $effect(() => {
    void svelteFlowKey;
    tool = 'move';
    openMenu = null;
    connectPicker = null;
    pendingNewIds.clear();
    fd.inlineEdit.clear();
  });

  // In-place editing follows edit mode.
  $effect(() => {
    fd.inlineEdit.setEditable(canvasEditable);
  });

  /**
   * Handle a workflow JSON file dropped directly onto the canvas.
   *
   * Validates the JSON against the minimum required Workflow fields and, if valid,
   * loads it into the workflow store. Shows a toast on validation failure or read error.
   */
  function handleWorkflowFileDrop(file: File): void {
    // `initialize` ignores the lock on purpose, so a drop must check it itself:
    // now, and again when the file has been read (a lock may arrive meanwhile).
    if (!canvasEditable) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (!canvasEditable) return;
      try {
        const text = event.target?.result;
        if (typeof text !== 'string') {
          throw new Error('Could not read file contents.');
        }
        const data = JSON.parse(text);
        const validation = validateWorkflowData(data);
        if (!validation.valid) {
          apiToasts.error('Import workflow', validation.error ?? 'Invalid workflow JSON');
          logger.warn('Workflow file drop validation failed:', validation.error);
          return;
        }
        fd.workflow.initialize(data as Workflow);
      } catch (error) {
        const errorObj = error instanceof Error ? error : new Error('Unknown error occurred');
        logger.error('Workflow file drop import failed:', errorObj);
        apiToasts.error('Import workflow', errorObj);
      }
    };
    reader.onerror = () => {
      const message = 'Failed to read the dropped file.';
      logger.error(message);
      apiToasts.error('Import workflow', message);
    };
    reader.readAsText(file);
  }

  /**
   * Node ID that needs edge refresh - used to trigger EdgeRefresher component
   */
  let nodeIdToRefresh = $state<string | null>(null);

  // Canvas viewport controller ref. Rendered inside <SvelteFlow>, so it is
  // remounted with the canvas and always talks to the live instance's store.
  let canvasControllerRef: CanvasController | undefined = $state();

  // Let node layout commands (console, assistant, WebMCP) read the canvas's
  // measurement while the canvas is mounted.
  $effect(() => {
    const controller = canvasControllerRef;
    if (!controller) return;
    const measure = (nodeId: string) => controller.canvasMeasureNode(nodeId);
    fd.measureNode = measure;
    return () => {
      if (fd.measureNode === measure) fd.measureNode = null;
    };
  });

  /**
   * Update a node's data in the local editor state.
   * Called by App.svelte AFTER it has already updated the global store via
   * fd.workflow.updateNode(). We only need to update flowNodes for
   * immediate visual feedback — no store sync needed.
   *
   * @param nodeId - The ID of the node to update
   * @param dataUpdates - Partial data updates to merge into the node's data
   */
  export function updateNodeData(
    nodeId: string,
    dataUpdates: Partial<WorkflowNodeType['data']>
  ): void {
    machine.send('START_NODE_UPDATE');

    flowNodes = flowNodes.map((node) => {
      if (node.id === nodeId) {
        return {
          ...node,
          data: {
            ...node.data,
            ...dataUpdates
          }
        };
      }
      return node;
    });

    machine.send('UPDATE_COMPLETE');
  }

  /**
   * Force edge position recalculation after node config changes
   * This should be called after saving gateway/switch node configs where branches are reordered
   * Svelte Flow doesn't automatically recalculate edge paths when handle positions change
   * @param nodeId - The ID of the node whose handles have changed position
   */
  export async function refreshEdgePositions(nodeId: string): Promise<void> {
    // Wait for DOM to update with new handle positions
    await tick();

    // Trigger the EdgeRefresher component to call updateNodeInternals
    nodeIdToRefresh = nodeId;
  }

  /**
   * Add a node from a palette click or Enter: right of the selected node,
   * else the middle of the view. Goes through placeNode like a drop.
   */
  export function addNodeFromPalette(metadata: NodeMetadata): void {
    if (!canvasEditable || !canvasControllerRef) return;
    const grid = getEditorSettings().gridSize;
    const selected = flowNodes.find((n) => n.selected);
    const flowEl = canvasEl?.querySelector('.svelte-flow') ?? canvasEl;
    const rect = flowEl?.getBoundingClientRect();
    const centre = rect
      ? canvasControllerRef.canvasScreenToFlow({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2
        })
      : { x: 0, y: 0 };
    const position = snapPosition(
      placementForNewNode(
        selected
          ? {
              x: selected.position.x,
              y: selected.position.y,
              width: selected.measured?.width ?? selected.width ?? grid * 10
            }
          : null,
        centre,
        grid * 2
      )
    );
    const { id } = placeNode(
      JSON.stringify({
        type: 'node',
        nodeType: metadata.node_type_id,
        nodeData: {
          label: metadata.name,
          config: extractConfigDefaults(metadata.configSchema),
          metadata
        }
      }),
      position
    );
    if (!id) return;
    flowNodes = flowNodes.map((n) =>
      n.selected === (n.id === id) ? n : { ...n, selected: n.id === id }
    );
  }

  // Canvas viewport methods (forwarded to CanvasController inside <SvelteFlow>)

  export function canvasFitView(): void {
    canvasControllerRef?.canvasFitView();
  }

  export function canvasFocusNode(nodeId: string): void {
    canvasControllerRef?.canvasFocusNode(nodeId);
  }

  export function canvasZoomIn(): void {
    canvasControllerRef?.canvasZoomIn();
  }

  export function canvasZoomOut(): void {
    canvasControllerRef?.canvasZoomOut();
  }

  export function canvasZoomTo(level: number): void {
    canvasControllerRef?.canvasZoomTo(level);
  }

  export function canvasPanTo(x: number, y: number): void {
    canvasControllerRef?.canvasPanTo(x, y);
  }

  export function canvasResetView(): void {
    canvasControllerRef?.canvasResetView();
  }

  /**
   * Callback when edge refresh is complete
   */
  function handleEdgeRefreshComplete(): void {
    nodeIdToRefresh = null;
  }

  /**
   * Handle keyboard shortcuts for undo/redo
   *
   * - Ctrl+Z (or Cmd+Z on Mac): Undo
   * - Ctrl+Shift+Z (or Cmd+Shift+Z): Redo
   * - Ctrl+Y (or Cmd+Y): Redo (Windows convention)
   *
   * Also suppresses WebKit's legacy default action for Backspace outside
   * editable content — history back-navigation. SvelteFlow's KeyHandler
   * deletes the selected elements on Backspace but never preventDefaults,
   * so in embedded WebKit the page navigates away mid-delete. Scoped to
   * keydowns originating inside the flow canvas so host-page behavior
   * outside the editor is untouched.
   */
  function handleKeydown(event: KeyboardEvent): void {
    // Don't handle shortcuts if user is typing in an input, textarea, or contenteditable
    const target = event.target as HTMLElement;

    // A focused port pin: Enter, Space, Menu or Shift+F10 opens its port menu.
    const pin = target.closest?.('.svelte-flow__handle');
    if (
      pin instanceof HTMLElement &&
      canvasEl?.contains(pin) &&
      canvasEditable &&
      (event.key === 'Enter' ||
        event.key === ' ' ||
        event.key === 'ContextMenu' ||
        (event.key === 'F10' && event.shiftKey))
    ) {
      event.preventDefault();
      const rect = pin.getBoundingClientRect();
      showPortMenu(pin, rect.left + rect.width / 2, rect.top + rect.height / 2);
      return;
    }

    const isInputElement =
      target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

    if (isInputElement) {
      return;
    }

    // Shift+F10 / Menu key: open the canvas context menu.
    if (handleMenuKey(event, target)) {
      return;
    }

    // Backspace/Delete on a canvas element: let SvelteFlow handle the
    // deletion, but block the browser default (WebKit navigates back).
    if ((event.key === 'Backspace' || event.key === 'Delete') && target.closest('.svelte-flow')) {
      event.preventDefault();
      return;
    }

    // Shift+S on the canvas: tidy the selected nodes.
    if (
      event.key.toLowerCase() === 's' &&
      event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      canvasEditable &&
      onCanvas(target)
    ) {
      const ids = flowNodes.filter((n) => n.selected).map((n) => n.id);
      if (ids.length > 0) {
        event.preventDefault();
        tidyNodes(ids);
      }
      return;
    }

    // Shift+Alt+T on the canvas, or with nothing focused: tidy up the whole graph.
    // By code: Alt changes the key on a Mac.
    if (
      event.code === 'KeyT' &&
      event.shiftKey &&
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      canvasEditable &&
      (target === document.body || onCanvas(target))
    ) {
      event.preventDefault();
      tidyLayout();
      return;
    }

    // Check for Ctrl (Windows/Linux) or Cmd (Mac)
    const isModifierPressed = event.ctrlKey || event.metaKey;

    if (!isModifierPressed) {
      return;
    }

    // A locked or read-only canvas has nothing to undo or redo.
    if (!canvasEditable) return;

    // Undo: Ctrl+Z (without Shift)
    if (event.key === 'z' && !event.shiftKey) {
      event.preventDefault();
      fd.historyBindings.undo();
      return;
    }

    // Redo: Ctrl+Shift+Z or Ctrl+Y
    if ((event.key === 'z' && event.shiftKey) || event.key === 'y') {
      event.preventDefault();
      fd.historyBindings.redo();
      return;
    }
  }
</script>

<svelte:window
  onkeydown={handleKeydown}
  onkeyup={endArrowMove}
  onblur={endArrowMove}
  onfocusincapture={endArrowMoveElsewhere}
  onpointerdowncapture={() => {
    deafToDrags = false;
    endArrowMove();
  }}
  onmousedowncapture={() => (deafToDrags = false)}
  onmouseupcapture={releaseDrag}
  ontouchendcapture={releaseDrag}
  ontouchcancelcapture={releaseDrag}
/>

<div class="flowdrop-scope flowdrop-workflow-editor" use:pageFont>
  <!-- Main Editor Area -->
  <div class="flowdrop-workflow-editor__main">
    <LockBanner />
    <!-- Flow Canvas.
           Capture-phase mousedown so dragging from a port never turns into a
           WebKit text-selection drag — see suppressPortDragSelection. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="flowdrop-canvas"
      bind:this={canvasEl}
      onmousedowncapture={suppressPortDragSelection}
      onpointerover={handleCanvasOver}
      onpointerout={handleCanvasOut}
      onkeydowncapture={handleArrowKey}
    >
      <FlowDropZone
        ondrop={handleNodeDrop}
        onfiledrop={handleWorkflowFileDrop}
        editable={canvasEditable}
        toFlowPosition={(point) => canvasControllerRef?.canvasScreenToFlow(point) ?? null}
      >
        {#key svelteFlowKey}
          <SvelteFlow
            id={fd.id}
            bind:nodes={flowNodes}
            bind:edges={
              () => namedEdges, (edges) => (flowEdges = deselectHidden(wireNamer.unnamed(edges)))
            }
            ariaLabelConfig={canvasTexts(getMsgs())}
            {nodeTypes}
            {edgeTypes}
            {defaultEdgeOptions}
            onconnect={() => void handleConnect()}
            onconnectstart={handleConnectStart}
            onconnectend={(event, state) => {
              fd.connectDrag.set(null);
              busLayer?.connectEnd(event, state);
            }}
            isValidConnection={(connection) => !isEventInputConnection(connection, flowNodes)}
            onbeforedelete={handleBeforeDelete}
            ondelete={handleNodesDelete}
            onnodeclick={({ node }) => {
              if (!props.onNodeClick) return;
              const flowNode = {
                id: node.id,
                type: node.data.metadata?.type ?? 'default',
                data: node.data
              } as WorkflowNodeType;
              if (!nodeEditsInPlace(flowNode)) props.onNodeClick(flowNode);
            }}
            onnodedragstart={handleNodeDragStart}
            onnodedrag={handleNodeDrag}
            onnodedragstop={handleNodeDragStop}
            onnodecontextmenu={handleNodeContextMenu}
            onselectioncontextmenu={handleSelectionContextMenu}
            onpanecontextmenu={handlePaneContextMenu}
            onedgepointerenter={({ event, edge }) => {
              // Not in the middle of a drag.
              if (!event.buttons) lineFollow.peek({ edgeId: edge.id });
            }}
            onedgepointerleave={() => lineFollow.peek(null)}
            onedgeclick={({ edge }) => {
              // A selected wire is followed by itself; one that cannot be is kept.
              const selectable = canvasEditable || fd.lock.isLocked;
              lineFollow.keep(selectable ? null : { edgeId: edge.id });
            }}
            onedgecontextmenu={({ event, edge }) => {
              if (openWireMenu(edge.id, event.clientX, event.clientY)) event.preventDefault();
            }}
            minZoom={0.2}
            maxZoom={3}
            clickConnect={true}
            elevateEdgesOnSelect={true}
            connectionLineType={ConnectionLineType.Bezier}
            connectionLineComponent={ConnectionLine}
            {snapGrid}
            {initialViewport}
            colorMode={getResolvedTheme() as ColorMode}
            fitViewOptions={{ padding: CANVAS_FIT_PADDING }}
            nodesDraggable={canvasEditable}
            zoomOnDoubleClick={canvasEditable && tool !== 'bus' && tool !== 'lanes'}
            {panOnDrag}
            selectionOnDrag={tool === 'select' ? true : undefined}
            nodesConnectable={canvasEditable}
            elementsSelectable={canvasEditable || fd.lock.isLocked}
            deleteKey={canvasEditable ? undefined : null}
          >
            <!-- Renderless helpers. They live inside <SvelteFlow>, not beside it
                   under a provider: @xyflow/svelte >= 1.6.6 replaces the provider's
                   store with an empty one when a SvelteFlow is destroyed, so after
                   the {#key} remount a helper outside would act on that empty
                   store (context-menu Delete silently did nothing). -->
            <LoopbackLanes nodes={flowNodes} edges={flowEdges} />
            <CanvasController
              bind:this={canvasControllerRef}
              fitOnLoad={getEditorSettings().fitViewOnLoad}
              fitInset={props.fitInset}
              leftInset={() => toolboxRef?.clearance() ?? 0}
              tagReserve={() =>
                fd.workflow.current && fd.workflowInterface
                  ? interfaceTagReserve(fd.workflow.current)
                  : new Map<string, { left: number; right: number }>()}
              extraBounds={drawingBounds}
            />
            <ZoomTier />
            <StraightGuides guides={straightGuides} />
            <EdgeRefresher {nodeIdToRefresh} onRefreshComplete={handleEdgeRefreshComplete} />
            <PortCoordinateTracker
              nodeToUpdate={portCoordNodeToUpdate}
              rebuildTrigger={portCoordRebuildTrigger}
              nodes={flowNodes}
            />
            {#if fd.workflow.current}
              <SwimlaneLayer
                bind:this={laneLayer}
                workflow={fd.workflow.current}
                leftInset={() => (toolboxShown ? (toolboxRef?.clearance() ?? 0) : 0)}
                toolbar={() => toolbarRef?.reach()}
                editable={canvasEditable &&
                  props.editorMode !== 'test' &&
                  tool !== 'bus' &&
                  tool !== 'lanes'}
                grips={tool === 'move'}
                onshow={showLanes}
                ontidy={(lanes) => tidyLayout([], lanes)}
              />
              {#if laneDrag}
                <SwimlaneDrop
                  from={laneDrag.from}
                  hint={laneDrag.hint}
                  pointer={laneDrag.pointer}
                />
              {/if}
              <LineFollower follow={lineFollow} escTaken={() => busLayer?.busy() ?? false} />
              {#if busesDrawn}
                <BusLayer
                  bind:this={busLayer}
                  workflow={lanePreview ?? fd.workflow.current}
                  editable={canvasEditable &&
                    props.editorMode !== 'test' &&
                    tool !== 'bus' &&
                    tool !== 'lanes'}
                  grips={tool === 'move'}
                  connectable={canvasEditable && props.editorMode !== 'test'}
                  follow={lineFollow}
                />
              {/if}
              {#if toolboxShown && tool === 'bus'}
                <BusPen ondone={finishBus} say={(text) => busLayer?.say(text)} />
              {/if}
              {#if toolboxShown && tool === 'lanes'}
                <LanePen ondone={finishLanes} say={(text) => laneLayer?.say(text)} />
              {/if}
              {#if fd.workflowInterface}
                <InterfaceTagLayer
                  workflow={fd.workflow.current}
                  editable={canvasEditable}
                  edit={tagEdit}
                  onedit={(value) => tagEdit && (tagEdit = { ...tagEdit, value })}
                  onsubmit={commitTagEdit}
                  oncancel={() => (tagEdit = null)}
                  onrename={(tag) =>
                    interfaceMenuActions.rename({
                      nodeId: tag.nodeId,
                      direction: tag.direction,
                      portId: tag.portId
                    })}
                  onmenu={(tag, event) =>
                    openPortMenuAt(
                      { nodeId: tag.nodeId, direction: tag.direction, portId: tag.portId },
                      event.clientX,
                      event.clientY
                    )}
                />
              {/if}
            {/if}
            <CanvasZoomControls
              nodeCount={words.stepsIn(flowNodes)}
              edgeCount={flowEdges.length}
              {hasCycles}
              onfit={() => canvasControllerRef?.canvasFitView()}
              ontidy={canvasEditable ? () => tidyLayout() : undefined}
              tidyCount={tidyGroup.length}
              tidyWhat={words.count(tidyMembers)}
              onautolayout={canvasEditable ? autoLayout : undefined}
              {busesShown}
              onbuses={hasBuses ? () => (busesShown = !busesShown) : undefined}
            />
            <!-- Always render Background for consistent bg color in dark/light mode -->
            <Background
              gap={getEditorSettings().gridSize}
              bgColor="var(--fd-canvas-bg)"
              variant={gridVariant}
              lineWidth={1}
              patternColor={getEditorSettings().showGrid
                ? 'var(--fd-grid-pattern-color)'
                : 'transparent'}
            />
            {#if shouldShowMinimap(getEditorSettings().showMinimap, canvasWidth)}
              <MiniMap
                width={MINIMAP_WIDTH - 2 * MINIMAP_BORDER}
                height={MINIMAP_HEIGHT - 2 * MINIMAP_BORDER}
              />
            {/if}
          </SvelteFlow>
        {/key}
        <!-- Drop Zone Indicator -->
        {#if flowNodes.length === 0}
          <CanvasBanner
            title="Drag components here to start building"
            description="Use the sidebar to add components to your workflow"
          >
            {#snippet icon()}
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="1em"
                height="1em"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
            {/snippet}
          </CanvasBanner>
        {/if}
      </FlowDropZone>

      <!-- Edit | Test, Run and the run bar change nothing in the workflow: a lock keeps them,
           and `testWhenLocked` keeps them on a read-only canvas. -->
      {#if hostEditable || props.testWhenLocked}
        <CanvasToolbar
          bind:this={toolbarRef}
          editorMode={props.editorMode}
          onEditorModeChange={props.onEditorModeChange}
          editDisabledReason={props.editDisabledReason}
          onOpenTest={props.onOpenTest}
          onRun={props.onRun}
          runBusy={props.runBusy}
          onAskAssistant={props.onAskAssistant}
          showRun={props.showRunBar ?? true}
          showRuns={props.showRuns}
          adminLinks={props.adminLinks}
        />
      {/if}

      {#if toolboxShown}
        <CanvasToolbox bind:this={toolboxRef} {tool} onselect={selectTool} />
      {/if}

      {#if openMenu}
        <CanvasContextMenu
          entries={openMenu.entries}
          x={openMenu.x}
          y={openMenu.y}
          onselect={selectContextMenuEntry}
          onclose={closeContextMenu}
        />
      {/if}

      {#if connectPicker}
        <ConnectPortPicker
          portName={connectPicker.portName}
          fromInput={connectPicker.target.direction === 'input'}
          groups={connectPickerGroups(connectPicker.candidates, getMsgs().connectTo)}
          checker={fd.portCompatibility}
          x={connectPicker.x}
          y={connectPicker.y}
          onselect={connectToCandidate}
          onclose={() => (connectPicker = null)}
        />
      {/if}
    </div>
  </div>
</div>

<!-- Toast notifications container -->
<!-- aria-live="polite" ensures screen readers announce toast messages without interrupting -->
<div class="flowdrop-scope" aria-live="polite" aria-atomic="true">
  <Toaster
    position="top-center"
    containerClassName={FLOWDROP_TOASTER_CLASS}
    toastOptions={flowdropToastOptions}
  />
</div>

<style>
  .flowdrop-workflow-editor {
    display: flex;
    flex-direction: row; /* Side by side layout */
    height: 100%;
    position: relative;
  }

  .flowdrop-workflow-editor__main {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    transition: margin-left 0.3s ease-in-out;
  }

  .flowdrop-canvas {
    flex: 1;
    min-height: 0;
    position: relative;
    background: transparent;
  }

  :global(.flowdrop-workflow-editor .svelte-flow__node:hover) {
    transform: translateY(-2px);
  }

  :global(.flowdrop-workflow-editor .svelte-flow__edge) {
    stroke-width: 2 !important;
    cursor: pointer;
    pointer-events: all;
  }

  /* The invisible hit path keeps its interactionWidth (stroke-width attribute). */
  :global(.flowdrop-workflow-editor .svelte-flow__edge path:not(.svelte-flow__edge-interaction)) {
    stroke-width: 2 !important;
  }

  :global(.flowdrop-workflow-editor .svelte-flow__edge:hover) {
    stroke: var(--fd-edge-data-selected) !important;
    stroke-width: 3 !important;
  }

  :global(
    .flowdrop-workflow-editor .svelte-flow__edge:hover path:not(.svelte-flow__edge-interaction)
  ) {
    stroke-width: 3 !important;
  }

  :global(.flowdrop-workflow-editor .svelte-flow__node.fd-node-linked) {
    border-radius: var(--fd-radius-lg);
    outline: 2px solid var(--fd-primary);
    outline-offset: 3px;
    box-shadow: 0 0 0 6px color-mix(in srgb, var(--fd-primary) 18%, transparent);
  }

  :global(.flowdrop-workflow-editor .svelte-flow__edge.selected) {
    stroke: var(--fd-primary) !important;
    stroke-width: 3 !important;
    filter: drop-shadow(0 0 4px color-mix(in srgb, var(--fd-primary) 50%, transparent));
  }

  :global(
    .flowdrop-workflow-editor .svelte-flow__edge.selected path:not(.svelte-flow__edge-interaction)
  ) {
    stroke-width: 3 !important;
  }

  /* Ensure edge paths are clickable */
  :global(.flowdrop-workflow-editor .svelte-flow__edge path) {
    pointer-events: all;
    cursor: pointer;
  }

  /* Handle size/position only; colors come from inline --fd-handle-fill and base.css ::before */
  :global(.flowdrop-workflow-editor .svelte-flow__handle) {
    width: var(--fd-handle-size);
    height: var(--fd-handle-size);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
    z-index: 20;
  }

  /* Ensure our custom handles are clickable */
  :global(.flowdrop-workflow-editor .svelte-flow__handle) {
    pointer-events: all;
    cursor: crosshair;
    background-color: var(--fd-handle-fill);
    border-color: var(--fd-handle-border-color);
  }

  /**
	 * Edge Styling Based on Source Port Data Type
	 * Uses CSS tokens from base.css for consistent theming
	 * - Trigger edges: solid dark line (control flow)
	 * - Tool edges: dashed amber line (tool connections)
	 * - Data edges: normal gray line (data flow)
	 */

  /* Trigger Edge: Solid dark line for control flow */
  :global(.flowdrop--edge--trigger path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-trigger);
    stroke-width: var(--fd-edge-trigger-width);
  }

  :global(.flowdrop--edge--trigger:hover path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-trigger-hover);
    stroke-width: var(--fd-edge-trigger-width-hover);
  }

  :global(.flowdrop--edge--trigger.selected path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-trigger-selected);
    stroke-width: var(--fd-edge-trigger-width-hover);
  }

  /* Tool Edge: Dashed amber line for tool connections */
  :global(.flowdrop--edge--tool path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-tool);
    stroke-dasharray: 5 3;
  }

  :global(.flowdrop--edge--tool:hover path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-tool-hover);
    stroke-width: 2;
  }

  :global(.flowdrop--edge--tool.selected path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-tool-selected);
    stroke-dasharray: 5 3;
    stroke-width: 2;
  }

  /* Data Edge: Normal gray line for data flow (default) */
  :global(.flowdrop--edge--data path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-data);
  }

  :global(.flowdrop--edge--data:hover path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-data-hover);
    stroke-width: 2;
  }

  :global(.flowdrop--edge--data.selected path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-data-selected);
    stroke-width: 2;
  }

  /* Following a line: its wires stay and the rest fades. `LineFollower` marks
     the canvas after a short wait; a CSS delay instead would start one pending
     transition a wire at once, which big workflows feel. */
  :global(.svelte-flow[data-fd-follow] .svelte-flow__edge:not([data-fd-lit])) {
    opacity: 0.2;
    transition: opacity 120ms ease;
  }

  /* Lit as the wires of a bus are; a wire a run passed keeps its colour. */
  :global(.svelte-flow__edge[data-fd-lit] path.svelte-flow__edge-path) {
    stroke-width: 3px !important;
    opacity: 1 !important;
  }

  :global(
    .svelte-flow__edge[data-fd-lit] path.svelte-flow__edge-path:where(:not(.flowdrop-edge--hot))
  ) {
    stroke: var(--fd-edge-data-selected) !important;
  }

  :global(
    .svelte-flow__edge[data-fd-lit]
      path.svelte-flow__edge-path:where(:not(.flowdrop-edge--hot))
      ~ .flowdrop-edge-arrow
  ) {
    fill: var(--fd-edge-data-selected);
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.svelte-flow[data-fd-follow] .svelte-flow__edge:not([data-fd-lit])) {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    :global(.svelte-flow__edge[data-fd-lit] path.svelte-flow__edge-path) {
      stroke: Highlight !important;
    }

    :global(.svelte-flow__edge[data-fd-lit] .flowdrop-edge-arrow) {
      fill: Highlight;
    }
  }

  /* Zoom tiers: wires get thicker as the canvas zooms out, so the topology still
     reads. Fixed flow px; the canvas scales them. */
  :global([data-fd-zoom='glyph'] .svelte-flow__edge path.svelte-flow__edge-path) {
    stroke-width: var(--fd-node-zoom-edge-width-glyph) !important;
  }

  :global([data-fd-zoom='map'] .svelte-flow__edge path.svelte-flow__edge-path) {
    stroke-width: var(--fd-node-zoom-edge-width-map) !important;
  }

  :global([data-fd-zoom='map'] .svelte-flow__edge:not(.selected) path.svelte-flow__edge-path) {
    stroke: var(--fd-node-zoom-edge-map);
  }

  /* Loopback Edge: Dashed gray line for loop iteration connections */
  :global(.flowdrop--edge--loopback path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-loopback);
    stroke-width: var(--fd-edge-loopback-width);
    stroke-dasharray: var(--fd-edge-loopback-dasharray);
    opacity: var(--fd-edge-loopback-opacity);
  }

  :global(.flowdrop--edge--loopback:hover path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-loopback-hover);
    stroke-width: var(--fd-edge-loopback-width-hover);
    opacity: 1;
  }

  :global(.flowdrop--edge--loopback.selected path.svelte-flow__edge-path) {
    stroke: var(--fd-edge-loopback-selected);
    stroke-width: var(--fd-edge-loopback-width-hover);
    stroke-dasharray: var(--fd-edge-loopback-dasharray);
    filter: drop-shadow(0 0 3px rgba(139, 92, 246, 0.4));
    opacity: 1;
  }

  /* Proximity Connect Preview Edge: animated dashed line */
  :global(.flowdrop--edge--proximity-preview path.svelte-flow__edge-path) {
    stroke: var(--fd-primary);
    stroke-width: 2;
    stroke-dasharray: 5 5;
    opacity: 0.6;
    animation: flowdrop-proximity-dash 0.5s linear infinite;
  }

  @keyframes flowdrop-proximity-dash {
    to {
      stroke-dashoffset: -10;
    }
  }
</style>
