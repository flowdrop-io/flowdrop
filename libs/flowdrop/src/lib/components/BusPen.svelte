<!--
  @component
  Drawing a new bus, while the Bus tool is picked: press, drag and let go, or
  click corner by corner and click the last point again (or press Enter). Esc
  cancels. It covers the canvas, so nothing under it reacts to a press; the
  wheel and pinching still zoom. Render it inside `<SvelteFlow>`.

  **Use it for** making a bus on an editable canvas.
  **Not for** drawing the buses a workflow has; that is `BusLayer`.
-->

<script lang="ts">
  import { useStore, useSvelteFlow, ViewportPortal } from '@xyflow/svelte';
  import { m } from '../messages/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { showInfo } from '../services/toastService.js';
  import type { BusPoint } from '../types/index.js';
  import { drawBus, EMPTY_DRAWING, finishDrawing, type BusDrawing } from '../utils/bus/drawing.js';
  import { busLabel } from '../utils/bus/names.js';
  import { readBuses } from '../utils/bus/read.js';
  import NodeTip from './nodes/NodeTip.svelte';

  interface Props {
    /** A bus was added, or the person left the tool. */
    ondone: () => void;
  }

  const { ondone }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const { screenToFlowPosition, flowToScreenPosition } = useSvelteFlow();
  const msg = $derived(m().bus);

  /** Screen px: further than this a press is a drag, nearer than this is on the last point. */
  const DRAG_FROM = 6;
  const ON_POINT = 18;

  let pen = $state.raw<BusDrawing>(EMPTY_DRAWING);
  /** The pointer that is down. `before` is the drawing to go back to if the press is called off. */
  let press = $state.raw<{
    id: number;
    x: number;
    y: number;
    before: BusDrawing;
    moved: boolean;
    finishes: boolean;
  } | null>(null);
  /** Where the pointer is over the canvas, for the hint. */
  let pointer = $state.raw<{ x: number; y: number } | null>(null);

  const last = $derived(pen.points.at(-1));

  function at(event: PointerEvent): BusPoint {
    const { x, y } = screenToFlowPosition(
      { x: event.clientX, y: event.clientY },
      { snapToGrid: false }
    );
    return [x, y];
  }

  function onLastPoint(event: PointerEvent): boolean {
    if (!last || pen.points.length < 2) return false;
    const spot = flowToScreenPosition({ x: last[0], y: last[1] });
    return Math.hypot(event.clientX - spot.x, event.clientY - spot.y) < ON_POINT;
  }

  function onpointerdown(event: PointerEvent): void {
    // A second finger calls the press off: two fingers zoom.
    if (press) return callOff();
    if (!event.isPrimary || event.button !== 0) return;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    press = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      before: pen,
      moved: false,
      finishes: onLastPoint(event)
    };
    pen = drawBus(pen, { type: 'press', at: at(event) });
  }

  function onpointermove(event: PointerEvent): void {
    pointer = { x: event.clientX, y: event.clientY };
    if (!press) {
      if (last) pen = drawBus(pen, { type: 'hover', at: at(event) });
      return;
    }
    if (event.pointerId !== press.id) return;
    if (!press.moved) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= DRAG_FROM) return;
      press = { ...press, moved: true };
    }
    pen = drawBus(pen, { type: 'drag', at: at(event) });
  }

  function onpointerup(event: PointerEvent): void {
    if (!press || event.pointerId !== press.id) return;
    const { moved, finishes, before } = press;
    press = null;
    if (moved) {
      pen = drawBus(pen, { type: 'release' });
      // A drag is the whole bus: too short, and it starts over.
      if (!finish()) pen = EMPTY_DRAWING;
    } else if (finishes) {
      finish();
    } else if (before.points.length > 0) {
      pen = drawBus(pen, { type: 'click', at: at(event) });
    }
  }

  function callOff(): void {
    if (!press) return;
    pen = press.before;
    press = null;
  }

  /** Add the bus that is drawn. False, and said, when it is too short. */
  function finish(): boolean {
    const workflow = fd.workflow.current;
    const path = finishDrawing(pen.points);
    if (!workflow || !path) {
      showInfo({ title: msg.tooShort, body: msg.tooShortBody });
      return false;
    }
    const labels = [...readBuses(workflow).values()].map((bus) => bus.label);
    fd.workflow.addBus({ label: busLabel(msg.unnamed, labels), path });
    ondone();
    return true;
  }

  /** Captured before the canvas's own shortcuts, which would act on Esc and undo. */
  function onkeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest?.('input, textarea, select, [contenteditable], [role="menu"]')) return;
    const drawing = pen.points.length > 0;
    const undo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key === 'z';
    if (event.key === 'Escape' || (undo && drawing)) {
      press = null;
      if (drawing) pen = EMPTY_DRAWING;
      else ondone();
    } else if (
      event.key === 'Enter' &&
      drawing &&
      // Enter on another button is that button's.
      !target.closest?.('button:not([data-canvas-tool]), a')
    ) {
      press = null;
      finish();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * The cover goes inside xyflow's zoom element: beside the pane, so no press
   * reaches the pane or a card, and inside what listens for wheel and pinch.
   */
  function cover(element: HTMLDivElement): () => void {
    element.closest('.svelte-flow')?.querySelector('.svelte-flow__zoom')?.append(element);
    // One finger must not move the view; two go through, to zoom.
    const keep = (event: TouchEvent) => {
      if (event.touches.length === 1) event.stopPropagation();
    };
    element.addEventListener('touchmove', keep);
    return () => {
      element.removeEventListener('touchmove', keep);
      element.remove();
    };
  }

  const points = $derived(pen.cursor ? [...pen.points, pen.cursor] : pen.points);
  const d = $derived(`M ${points.map((point) => point.join()).join(' L ')}`);
  /** Between clicks, the last point is the place to click to finish. */
  const closable = $derived(!press && pen.points.length >= 2 ? last : undefined);

  const hint = $derived.by(() => {
    if (closable) {
      void flow.viewport;
      const { x, y } = flowToScreenPosition({ x: closable[0], y: closable[1] });
      return { x, y, text: msg.drawFinish };
    }
    if (!pointer || (press && !press.moved)) return null;
    const text = press ? msg.drawRelease : pen.points.length ? msg.drawNext : msg.drawStart;
    return { ...pointer, text };
  });
</script>

<svelte:window onkeydowncapture={onkeydown} onblur={callOff} />

<div hidden>
  <!-- A drawing surface; the keys that end a drawing are on the window. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fd-bus-pen"
    data-testid="bus-pen"
    {onpointerdown}
    {onpointermove}
    {onpointerup}
    onpointercancel={callOff}
    onlostpointercapture={callOff}
    onpointerleave={() => (pointer = null)}
    oncontextmenu={(event) => {
      event.preventDefault();
      callOff();
    }}
    {@attach cover}
  ></div>
</div>

{#if last}
  <ViewportPortal target="front">
    <svg class="fd-bus-preview" aria-hidden="true" data-testid="bus-preview">
      {#if points.length > 1}
        <path class="fd-bus-preview__band" {d} data-testid="bus-preview-path" />
        <path class="fd-bus-preview__core" {d} />
      {/if}
      {#if closable}
        <circle class="fd-bus-preview__ring" cx={closable[0]} cy={closable[1]} r="13" />
      {/if}
      <circle
        class="fd-bus-preview__dot"
        cx={(closable ?? pen.points[0])[0]}
        cy={(closable ?? pen.points[0])[1]}
        r="6"
      />
    </svg>
  </ViewportPortal>
{/if}

{#if hint}
  <NodeTip anchor={new DOMRect(hint.x + 14, hint.y + 6, 0, 0)} title={hint.text} />
{/if}

<style>
  .fd-bus-pen {
    position: absolute;
    inset: 0;
    z-index: 2; /* over the pane and its cards */
    cursor: crosshair;
    touch-action: none;
    user-select: none;
  }

  /* As `BusDrawing`, only lighter. */
  .fd-bus-preview {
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

  .fd-bus-preview__band {
    stroke: var(--fd-edge-data);
    stroke-width: 14px;
    opacity: 0.55;
  }

  .fd-bus-preview__core {
    stroke: var(--fd-canvas-bg);
    stroke-width: 2px;
    stroke-dasharray: 2 7;
  }

  .fd-bus-preview__ring {
    fill: var(--fd-card);
    stroke: var(--fd-primary);
    stroke-width: 3px;
  }

  .fd-bus-preview__dot {
    fill: var(--fd-primary);
  }
</style>
