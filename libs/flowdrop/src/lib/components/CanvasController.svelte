<!--
  CanvasController Component
  Provides viewport control methods (fitView, zoom, pan) via useSvelteFlow().
  Must be rendered inside <SvelteFlow> (not beside it under a provider).
-->

<script lang="ts">
  import { onDestroy } from 'svelte';
  import { useSvelteFlow, useStore } from '@xyflow/svelte';
  import { useNodesInitialized } from '@xyflow/svelte';
  import { boundsWithTags, fitPadding, motionDuration, type FitBox } from '../utils/canvasFit.js';
  import { getEditorSettings } from '../stores/settingsStore.svelte.js';
  import { extractPortId } from '../utils/handleIds.js';
  import type { StraightWire } from '../utils/straightWires.js';
  import type { MeasuredCard } from '../layout/fromWorkflow.js';

  interface Props {
    /** Room each node's interface tags need beside it (flow px), read at fit time. */
    tagReserve?: () => ReadonlyMap<string, { left: number; right: number }>;
    /** How much of the canvas's right side an open sheet covers (px), read at fit time. */
    fitInset?: () => number;
    /** How far the toolbox reaches in from the canvas's left edge (px), read at fit time. */
    leftInset?: () => number;
    /** Drawings a fit keeps in view beside the nodes: the bus paths, read at fit time. */
    extraBounds?: () => ReadonlyArray<{ path: ReadonlyArray<[number, number]> }>;
    /** Fit once when the nodes are first measured (the `fitViewOnLoad` setting). */
    fitOnLoad?: boolean;
  }

  let { tagReserve, fitInset, leftInset, extraBounds, fitOnLoad = false }: Props = $props();

  const nodesInitialized = useNodesInitialized();
  const flowStore = useStore();

  const {
    fitView,
    fitBounds,
    getNodes,
    getInternalNode,
    zoomIn,
    zoomOut,
    setZoom,
    setCenter,
    setViewport,
    getViewport,
    screenToFlowPosition,
    deleteElements
  } = useSvelteFlow();

  // The zoom a running viewport animation is heading to (`target`; `null` when a fit or focus ends
  // at an unknown zoom), valid until `until`. Expires by time, not by the xyflow promise: that one
  // resolves only when the transition ends, never when the person interrupts it.
  let pendingView: { target: number | null; until: number } | undefined;
  let panTimer: ReturnType<typeof setTimeout> | undefined;

  const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function pending(): { target: number | null; until: number } | undefined {
    if (pendingView && now() >= pendingView.until) pendingView = undefined;
    return pendingView;
  }

  /** Remember where a viewport call is heading while its animation (`duration` ms) runs. */
  function trackView(target: number | null, duration: number): void {
    pendingView = duration > 0 ? { target, until: now() + duration } : undefined;
  }

  onDestroy(() => clearTimeout(panTimer));

  /** A zoom within the limits xyflow's viewport setters do not enforce themselves. */
  function clampZoom(zoom: number): number {
    const { minZoom, maxZoom } = flowStore as { minZoom?: number; maxZoom?: number };
    return Math.min(maxZoom ?? Infinity, Math.max(minZoom ?? 0, zoom));
  }

  /** The zoom after a step of `factor`, from where a running zoom is heading, within the limits. */
  function steppedZoom(factor: number): number | null {
    const running = pending();
    const base = running ? running.target : getViewport().zoom;
    return base == null ? null : clampZoom(base * factor);
  }

  /**
   * Zoom one step. xyflow's zoomIn/zoomOut scale from the live zoom at transition start, which
   * lands where the recorded target says only when no zoom is running. While one is, step from its
   * target with setZoom so xyflow and the record agree.
   */
  function zoomStep(factor: number, step: typeof zoomIn): void {
    const running = pending();
    const target = steppedZoom(factor);
    const ms = motionDuration(300);
    trackView(target, ms);
    if (running && target !== null) void setZoom(target, { duration: ms });
    else void step({ duration: ms });
  }

  /**
   * Fit the graph and its interface tags into the part of the canvas an open
   * sheet leaves free. Own bounds + `fitBounds`, because `fitView` knows only
   * node boxes and would clip the tags.
   */
  export function canvasFitView(duration = 300): void {
    const boxes: Array<FitBox & { id: string }> = [];
    for (const node of getNodes()) {
      if (node.hidden) continue;
      const internal = getInternalNode(node.id);
      const width = internal?.measured.width ?? node.width;
      const height = internal?.measured.height ?? node.height;
      if (!internal || !width || !height) continue;
      boxes.push({
        id: node.id,
        x: internal.internals.positionAbsolute.x,
        y: internal.internals.positionAbsolute.y,
        width,
        height
      });
    }
    for (const { path } of extraBounds?.() ?? []) {
      const xs = path.map(([x]) => x);
      const ys = path.map(([, y]) => y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      boxes.push({ id: '', x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y });
    }
    const bounds = boundsWithTags(boxes, tagReserve?.());
    if (!bounds) return;
    // xyflow types `fitBounds` padding as a number, but it parses the same
    // padding object `fitView` takes (px, % and per-side values).
    const padding = fitPadding(
      fitInset?.() ?? 0,
      leftInset?.() ?? 0,
      (flowStore as { width?: number }).width
    ) as unknown as number;
    // A call that sets the position replaces a pan still waiting for an earlier fit or focus.
    clearTimeout(panTimer);
    panTimer = undefined;
    const ms = motionDuration(duration);
    trackView(null, ms);
    void fitBounds(bounds, { padding, duration: ms });
  }

  // The initial fit, once per mount (the editor remounts this on a workflow swap).
  let didInitialFit = false;
  $effect(() => {
    if (!fitOnLoad || didInitialFit || !nodesInitialized.current) return;
    didInitialFit = true;
    canvasFitView(0);
  });

  // Cards that were just placed anew are measured again first; until then they have no size to fit.
  let fitWanted = $state(false);
  $effect(() => {
    if (!fitWanted || !nodesInitialized.current) return;
    fitWanted = false;
    canvasFitView();
  });

  /** Fit the graph as soon as every card has its size. */
  export function canvasFitWhenMeasured(): void {
    fitWanted = true;
  }

  /**
   * Bring one node into view. Keeps the current zoom unless the node would be
   * tiny or cut off; asked for by a person (a message link), never by a run.
   */
  export function canvasFocusNode(nodeId: string): void {
    // A call that sets the position replaces a pan still waiting for an earlier fit or focus.
    clearTimeout(panTimer);
    panTimer = undefined;
    const ms = motionDuration(300);
    trackView(null, ms);
    void fitView({ nodes: [{ id: nodeId }], padding: 0.6, maxZoom: 1.25, duration: ms });
  }

  export function canvasZoomIn(): void {
    zoomStep(1.2, zoomIn);
  }

  export function canvasZoomOut(): void {
    zoomStep(1 / 1.2, zoomOut);
  }

  export function canvasZoomTo(level: number): void {
    const ms = motionDuration(300);
    trackView(clampZoom(level), ms);
    void setZoom(level, { duration: ms });
  }

  export function canvasPanTo(x: number, y: number): void {
    // Panning keeps the zoom: xyflow's setCenter without a zoom jumps to maxZoom. While a zoom
    // animation runs the live zoom is only halfway, so pan to the zoom it is heading to; after a
    // fit or focus (end zoom unknown) wait for it to land.
    const running = pending();
    if (running && running.target === null) {
      // A fit or focus ends at a zoom we cannot know yet: pan once it has landed.
      clearTimeout(panTimer);
      panTimer = setTimeout(
        () => {
          panTimer = undefined;
          canvasPanTo(x, y);
        },
        Math.max(0, running.until - now()) + 16
      );
      return;
    }
    clearTimeout(panTimer);
    panTimer = undefined;
    const zoom = clampZoom(running?.target ?? getViewport().zoom);
    const ms = motionDuration(300);
    trackView(zoom, ms);
    void setCenter(x, y, { zoom, duration: ms });
  }

  export function canvasResetView(): void {
    // A call that sets the position replaces a pan still waiting for an earlier fit or focus.
    clearTimeout(panTimer);
    panTimer = undefined;
    const defaultZoom = clampZoom(getEditorSettings().defaultZoom);
    const ms = motionDuration(300);
    trackView(defaultZoom, ms);
    void setViewport({ x: 0, y: 0, zoom: defaultZoom }, { duration: ms });
  }

  /** Convert a viewport (client) point to flow coordinates. */
  /**
   * Say that the selected cards moved, in xyflow's words and live region: a move
   * made here and not by xyflow would else be silent to a screen reader.
   */
  export function announceMove(direction: string, { x, y }: { x: number; y: number }): void {
    flowStore.ariaLiveMessage = flowStore.ariaLabelConfig['node.a11yDescription.ariaLiveMessage']({
      direction,
      x: ~~x,
      y: ~~y
    });
  }

  export function canvasScreenToFlow(point: { x: number; y: number }): { x: number; y: number } {
    return screenToFlowPosition(point);
  }

  /**
   * Where each edge's two handles are, measured by xyflow from the rendered
   * handles (so it holds for every node type). `dx`/`dy` are the handle
   * centres from their node's top-left corner. Edges whose nodes or handles
   * are not measured yet are left out.
   */
  export function canvasWireEnds(
    edges: ReadonlyArray<{
      id: string;
      source: string;
      target: string;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    }>
  ): StraightWire[] {
    const wires: StraightWire[] = [];
    for (const edge of edges) {
      if (edge.source === edge.target) continue;
      const from = getInternalNode(edge.source)?.internals.handleBounds?.source;
      const to = getInternalNode(edge.target)?.internals.handleBounds?.target;
      const s = from?.find((h) => (edge.sourceHandle ? h.id === edge.sourceHandle : true));
      const t = to?.find((h) => (edge.targetHandle ? h.id === edge.targetHandle : true));
      if (!s || !t) continue;
      wires.push({
        id: edge.id,
        sourceId: edge.source,
        targetId: edge.target,
        sourceDx: Math.round(s.x + s.width / 2),
        sourceDy: Math.round(s.y + s.height / 2),
        targetDx: Math.round(t.x + t.width / 2),
        targetDy: Math.round(t.y + t.height / 2),
        exec: extractPortId(edge.targetHandle ?? undefined) === 'trigger'
      });
    }
    return wires;
  }

  /** Card elements found before: a search of the canvas passes over every card. */
  const cardElements = new Map<string, HTMLElement>();

  function cardElement(nodeId: string): HTMLElement | undefined {
    const canvas = flowStore.domNode;
    const known = cardElements.get(nodeId);
    if (known && known.dataset.id === nodeId && canvas?.contains(known)) return known;
    // One pass finds them all: the next card asked for is usually another one.
    cardElements.clear();
    for (const card of canvas?.querySelectorAll<HTMLElement>('.svelte-flow__node') ?? []) {
      const id = card.dataset.id;
      // The first one: a card may hold a canvas of its own with the same ids.
      if (id !== undefined && !cardElements.has(id)) cardElements.set(id, card);
    }
    return cardElements.get(nodeId);
  }

  /**
   * A node as xyflow measured it: its size and its handle centres from its
   * top-left corner, split into inputs and outputs. `undefined` until the node
   * is measured. Node layout works from this, so it holds for every node type.
   */
  export function canvasMeasureNode(nodeId: string): MeasuredCard | undefined {
    const internal = getInternalNode(nodeId);
    // The rendered card, not `measured`: a node written back by a command carries the size saved
    // with the workflow (possibly from an older card design), xyflow adopts it, and nothing
    // remeasures while the DOM size stays the same.
    const element = cardElement(nodeId);
    // The DOM size is a whole number; the `measured` fallback is rounded, or a 280px card measured
    // at some zoom as 280.00002 reads as too close at gap x.
    const measuredWidth = internal?.measured.width;
    const measuredHeight = internal?.measured.height;
    const width = element?.offsetWidth || (measuredWidth ? Math.round(measuredWidth) : undefined);
    const height =
      element?.offsetHeight || (measuredHeight ? Math.round(measuredHeight) : undefined);
    const bounds = internal?.internals.handleBounds;
    if (!width || !height || !bounds) return undefined;
    const centres = (handles: typeof bounds.source) =>
      (handles ?? []).flatMap((h) => {
        const portId = extractPortId(h.id ?? undefined);
        return portId
          ? [
              {
                portId,
                dx: Math.round(h.x + h.width / 2),
                dy: Math.round(h.y + h.height / 2)
              }
            ]
          : [];
      });
    return {
      width,
      height,
      inputs: centres(bounds.target),
      outputs: centres(bounds.source)
    };
  }

  /**
   * Delete nodes through xyflow so `onbeforedelete` (confirm setting) and
   * `ondelete` (edge removal + history entry) run exactly as for the Delete key.
   */
  export async function canvasDeleteNodes(ids: string[]): Promise<void> {
    await deleteElements({ nodes: ids.map((id) => ({ id })) });
  }
</script>
