<!--
  @component
  Drawing a new bus, while the Bus tool is picked: press, drag and let go, or
  click corner by corner and click the last point again (or press Enter). Esc
  cancels.

  From the keyboard it takes the focus with a cursor in the middle of the
  canvas: arrows move it, Enter or Space places the start, then arrows draw and
  turn (Shift takes bigger steps), Enter finishes. The view follows.

  It covers the canvas, so nothing under it reacts to a press; the
  wheel and pinching still zoom. Render it inside `<SvelteFlow>`.

  **Use it for** making a bus on an editable canvas.
  **Not for** drawing the buses a workflow has; that is `BusLayer`.
-->

<script lang="ts">
  import { useStore, useSvelteFlow, ViewportPortal } from '@xyflow/svelte';
  import { untrack } from 'svelte';
  import { m } from '../messages/index.js';
  import { coverCanvas, isCanvasKey, keepInView } from '../helpers/busDom.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { showInfo } from '../services/toastService.js';
  import type { BusPoint } from '../types/index.js';
  import { arrowStep } from '../utils/bus/keyboard.js';
  import { drawBus, EMPTY_DRAWING, finishDrawing, type BusDrawing } from '../utils/bus/drawing.js';
  import { busLabel } from '../utils/bus/names.js';
  import { BUS_GRID, pathLength, snapPoint } from '../utils/bus/path.js';
  import { readBuses, unreadableBuses } from '../utils/bus/read.js';
  import NodeTip from './nodes/NodeTip.svelte';

  interface Props {
    /** A bus was added (its id), or the person left the tool. */
    ondone: (busId?: string) => void;
    /** Say something to a screen reader. */
    say: (text: string) => void;
  }

  const { ondone, say }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const { screenToFlowPosition, flowToScreenPosition, setViewport } = useSvelteFlow();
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

  /** Where the keyboard's cursor is before the start is placed; null while the pointer leads. */
  let cursor = $state.raw<BusPoint | null>(null);
  let surface: HTMLDivElement | undefined;

  const last = $derived(pen.points.at(-1));
  /** Where the keyboard is: the loose end once started. */
  const caret = $derived(cursor && (last ?? cursor));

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

  /** The grid point in the middle of what the canvas shows. */
  function middle(): BusPoint {
    const box = flow.domNode!.getBoundingClientRect();
    const { x, y } = screenToFlowPosition(
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      { snapToGrid: false }
    );
    return snapPoint([x, y]);
  }

  function show(spot: BusPoint): void {
    keepInView(flow.domNode, flow.viewport, setViewport, spot);
  }

  /** An arrow moves the cursor, or draws once the start is placed. */
  function step(dx: number, dy: number): void {
    const moved = { dx: dx * BUS_GRID, dy: dy * BUS_GRID };
    if (last) {
      cursor = last;
      pen = drawBus(pen, { type: 'step', dx, dy });
      show(pen.points[pen.points.length - 1]);
      return say(msg.saidStep({ ...moved, length: pathLength(pen.points) }));
    }
    // The first arrow only shows the cursor, in the middle.
    if (cursor) say(msg.saidStep(moved));
    cursor = cursor ? [cursor[0] + moved.dx, cursor[1] + moved.dy] : middle();
    show(cursor);
  }

  function onpointerdown(event: PointerEvent): void {
    cursor = null;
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
    cursor = null;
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

  // What is drawn belongs to the workflow it was begun on: a load starts over.
  let load = fd.workflow.loadGeneration;
  $effect(() => {
    // A new load shows as a new object; the count itself is not reactive.
    void fd.workflow.current;
    untrack(() => {
      if (load === fd.workflow.loadGeneration) return;
      load = fd.workflow.loadGeneration;
      press = null;
      pen = EMPTY_DRAWING;
    });
  });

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
    if (unreadableBuses(workflow)) {
      showInfo({ title: msg.unreadable, body: msg.unreadableBody });
      ondone();
      return false;
    }
    const labels = [...readBuses(workflow).values()].map((bus) => bus.label);
    const id = fd.workflow.addBus({ label: busLabel(msg.unnamed, labels), path });
    ondone(id ?? undefined);
    return true;
  }

  /** Captured before the canvas's own shortcuts, which would act on Esc and undo. */
  function onkeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (!isCanvasKey(target, flow.domNode)) return;
    const drawing = pen.points.length > 0;
    const undo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key === 'z';
    // Arrows and Space belong to the drawing surface; elsewhere they are a button's.
    const here = target === surface || target === document.body;
    const arrow = here && !event.ctrlKey && !event.metaKey && !event.altKey;
    const move = arrow ? arrowStep(event.key, event.shiftKey) : null;
    const held = event.repeat && (event.key === 'Enter' || event.key === ' ');
    if (held && (here || drawing)) {
      // One press: a held key must not place the start and finish at once.
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      // Not through: it would delete the card selected under the cover.
    } else if (move) {
      step(...move);
    } else if (here && !drawing && cursor && (event.key === 'Enter' || event.key === ' ')) {
      pen = drawBus(pen, { type: 'click', at: cursor });
      say(msg.penDrawing);
    } else if (here && event.key === ' ') {
      // Nothing to do, and the page must not scroll.
    } else if (event.key === 'Escape' || (undo && drawing)) {
      press = null;
      if (drawing) {
        pen = EMPTY_DRAWING;
        say(msg.saidDropped);
      } else ondone();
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

  function cover(element: HTMLDivElement): () => void {
    surface = element;
    const undo = coverCanvas(element);
    // Focus that came from the keyboard shows the cursor at once.
    if (element.matches(':focus-visible')) cursor = middle();
    return undo;
  }

  const points = $derived(pen.cursor ? [...pen.points, pen.cursor] : pen.points);
  const keys = $derived(last ? msg.penDrawing : msg.penKeys);
  const d = $derived(`M ${points.map((point) => point.join()).join(' L ')}`);
  /** Between clicks, the last point is the place to click to finish. */
  const closable = $derived(!press && pen.points.length >= 2 ? last : undefined);

  const hint = $derived.by(() => {
    if (caret) {
      void flow.viewport;
      return { ...flowToScreenPosition({ x: caret[0], y: caret[1] }), text: keys };
    }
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
  <!-- A drawing surface that takes the keys itself; they are read on the window. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="fd-bus-pen"
    data-testid="bus-pen"
    role="application"
    tabindex="0"
    aria-label={msg.penLabel}
    aria-describedby="fd-bus-pen-{fd.id}"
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

<span id="fd-bus-pen-{fd.id}" hidden>{keys}</span>

{#if caret}
  <ViewportPortal target="front">
    <svg class="fd-bus-preview" aria-hidden="true">
      <path
        class="fd-bus-preview__cursor"
        d="M {caret[0] - 16},{caret[1]} h 32 M {caret[0]},{caret[1] - 16} v 32"
      />
      <circle
        class="fd-bus-preview__cursor"
        cx={caret[0]}
        cy={caret[1]}
        r="9"
        data-testid="bus-cursor"
        data-x={caret[0]}
        data-y={caret[1]}
      />
    </svg>
  </ViewportPortal>
{/if}

{#if last}
  <ViewportPortal target="front">
    <svg
      class="fd-bus-preview"
      style:--fd-bus-px="{1 / flow.viewport.zoom}px"
      aria-hidden="true"
      data-testid="bus-preview"
    >
      {#if points.length > 1}
        <g class="fd-bus-preview__track">
          <path class="fd-bus-preview__band" {d} data-testid="bus-preview-path" />
          <path class="fd-bus-preview__deck" {d} />
        </g>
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
  <NodeTip anchor={new DOMRect(hint.x + 14, hint.y + 6, 0, 0)} variant="hint" title={hint.text} />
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

  .fd-bus-pen:focus-visible {
    outline: 3px solid var(--fd-ring);
    outline-offset: -3px;
  }

  .fd-bus-preview__cursor {
    stroke: var(--fd-ring);
    stroke-width: 3px;
    fill: none;
  }

  @media (forced-colors: active) {
    .fd-bus-preview__band,
    .fd-bus-preview__deck,
    .fd-bus-preview__ring {
      stroke: CanvasText;
    }

    .fd-bus-preview__dot {
      fill: CanvasText;
    }

    .fd-bus-preview__cursor {
      stroke: Highlight;
    }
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

  .fd-bus-preview__track {
    opacity: var(--fd-bus-preview-opacity);
  }

  .fd-bus-preview__band {
    stroke: var(--fd-bus-outline);
    stroke-width: var(--fd-bus-width);
  }

  .fd-bus-preview__deck {
    stroke: var(--fd-bus-band);
    stroke-width: calc(
      var(--fd-bus-width) - 2 * max(var(--fd-bus-outline-width), var(--fd-bus-px))
    );
  }

  .fd-bus-preview__core {
    stroke: var(--fd-bus-core);
    stroke-width: var(--fd-bus-core-width);
    stroke-dasharray: 2 7;
  }

  .fd-bus-preview__ring {
    fill: var(--fd-card);
    stroke: var(--fd-bus-mark);
    stroke-width: 3px;
  }

  .fd-bus-preview__dot {
    fill: var(--fd-bus-mark);
  }
</style>
