<!--
  @component
  Drawing a new set of lanes, while the Lanes tool is picked: press, drag a box
  and let go, or click one corner and then the other. The box is on the grid, and
  the cards that would join are lit. A box over another set is refused; one too
  small starts over. Esc cancels.

  From the keyboard it takes the focus with a cursor in the middle of the
  canvas: arrows move it, Enter or Space places a corner, then arrows size the
  box (Shift takes bigger steps) and Enter finishes. The view follows.

  It covers the canvas, so nothing under it reacts to a press; the wheel and
  pinching still zoom. Render it inside `<SvelteFlow>`.

  **Use it for** making lanes on an editable canvas.
  **Not for** changing the lanes a workflow has; that is `SwimlaneLayer`.
-->

<script lang="ts">
  import { getNodeWords } from '$lib/utils/nodeWords.js';
  import { useStore, useSvelteFlow, ViewportPortal } from '@xyflow/svelte';
  import { untrack } from 'svelte';
  import { coverCanvas, isCanvasKey, keepInView } from '../helpers/busDom.js';
  import { canvasCardSizes } from '../helpers/laneSizes.js';
  import { m } from '../messages/index.js';
  import type { WorkflowNode } from '../types/index.js';
  import { showInfo } from '../services/toastService.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { arrowStep } from '../utils/bus/keyboard.js';
  import { busLabel } from '../utils/bus/names.js';
  import { gridRound, type LaneRef, type Point } from '../utils/swimlanes/geometry.js';
  import { penBox, penPreview, tooSmall, type PenBox } from '../utils/swimlanes/pen.js';
  import { readSwimlanes } from '../utils/swimlanes/read.js';
  import { LAYOUT_GRID } from '../layout/types.js';
  import NodeTip from './nodes/NodeTip.svelte';

  interface Props {
    /** A set was added (its lane), or the person left the tool. */
    ondone: (added?: LaneRef) => void;
    /** Say something to a screen reader. */
    say: (text: string) => void;
  }

  const { ondone, say }: Props = $props();

  const fd = getInstance();
  const words = getNodeWords(fd);
  const flow = useStore();
  const { screenToFlowPosition, flowToScreenPosition, setViewport } = useSvelteFlow();
  const msg = $derived(m().swimlanes);

  /** The first corner, once placed, and the other one. */
  let start = $state.raw<Point | null>(null);
  let end = $state.raw<Point | null>(null);
  /** The pointer that is down, and where on screen it went down. */
  let press: { id: number; x: number; y: number; dragged: boolean } | null = null;
  /** The first corner was placed by a click: the box follows the pointer. */
  let clicked = $state(false);
  /** Screen px a press must travel to be a drag. */
  const DRAG_FROM = 4;
  /** Where the pointer is over the canvas, for the hint. */
  let pointer = $state.raw<Point | null>(null);
  /** Where the keyboard's cursor is before a corner is placed. */
  let cursor = $state.raw<Point | null>(null);
  let surface: HTMLDivElement | undefined;

  const sizes = () => canvasCardSizes(fd, fd.workflow.current?.nodes ?? []);
  const box = $derived(start && end ? penBox(start, end) : null);
  /** Null while nothing is drawn or what is drawn is refused. */
  const found = $derived(
    box && !tooSmall(box) && fd.workflow.current
      ? penPreview(fd.workflow.current, box, sizes())
      : null
  );
  const refused = $derived(!!box && !tooSmall(box) && !found);
  const lit = $derived.by(() => {
    const size = found && sizes();
    return (found?.joins ?? []).flatMap((id) => {
      const node = fd.workflow.current?.nodes.find((candidate) => candidate.id === id);
      return node && size ? [{ id, ...node.position, ...size(id) }] : [];
    });
  });

  function at(event: PointerEvent): Point {
    return screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false });
  }

  /** The grid point in the middle of what the canvas shows. */
  function middle(): Point {
    const rect = flow.domNode!.getBoundingClientRect();
    const { x, y } = screenToFlowPosition(
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      { snapToGrid: false }
    );
    return { x: gridRound(x), y: gridRound(y) };
  }

  function reset(): void {
    press = null;
    clicked = false;
    start = end = null;
  }

  // What is drawn belongs to the workflow it was begun on: a load starts over.
  let load = fd.workflow.loadGeneration;
  $effect(() => {
    // A new load shows as a new object; the count itself is not reactive.
    void fd.workflow.current;
    untrack(() => {
      if (load === fd.workflow.loadGeneration) return;
      load = fd.workflow.loadGeneration;
      reset();
    });
  });

  /** Add the lanes that are drawn, or say why not and start over. */
  function finish(drawn: PenBox): void {
    const workflow = fd.workflow.current;
    if (!workflow) return;
    reset();
    if (tooSmall(drawn)) {
      say(msg.tooSmall);
      return void showInfo({ title: msg.tooSmall, body: msg.tooSmallBody });
    }
    const labels = [...readSwimlanes(workflow).values()].map((set) => set.label);
    const setId = fd.workflow.addSwimlanes({
      label: busLabel(msg.unnamed, labels),
      lane: { label: busLabel(msg.unnamedLane, []) },
      box: drawn,
      sizeOf: sizes()
    });
    if (!setId) {
      say(msg.overlap);
      return void showInfo({ title: msg.overlap, body: msg.overlapBody });
    }
    const laneId = readSwimlanes(fd.workflow.current!).get(setId)!.lanes[0].id;
    ondone({ setId, laneId });
  }

  function onpointerdown(event: PointerEvent): void {
    cursor = null;
    // A second finger calls the drawing off: two fingers zoom.
    if (press !== null) return reset();
    if (!event.isPrimary || event.button !== 0) return;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    const { pointerId: id, clientX: x, clientY: y } = event;
    press = { id, x, y, dragged: false };
    if (clicked) end = at(event);
    else {
      start = at(event);
      end = null;
    }
  }

  function onpointermove(event: PointerEvent): void {
    pointer = { x: event.clientX, y: event.clientY };
    if (press && event.pointerId === press.id) {
      const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
      if (moved > DRAG_FROM) press.dragged = true;
      end = at(event);
    } else if (!press && clicked) end = at(event);
  }

  function onpointerup(event: PointerEvent): void {
    if (!press || event.pointerId !== press.id || !start) return;
    if (clicked || press.dragged) return finish(penBox(start, at(event)));
    // A click: the other corner is the next one.
    press = null;
    end = null;
    clicked = true;
    say(msg.penSecond);
  }

  /** An arrow moves the cursor, or sizes the box once a corner is placed. */
  function step(dx: number, dy: number): void {
    const by = (from: Point) => ({
      x: from.x + dx * LAYOUT_GRID,
      y: from.y + dy * LAYOUT_GRID
    });
    if (start) {
      end = by(end ?? start);
      keepInView(flow.domNode, flow.viewport, setViewport, [end.x, end.y]);
      const joins = found?.joins ?? [];
      const count = joins.length;
      const what = words.count(flow.nodes.filter((n) => joins.includes(n.id)) as WorkflowNode[]);
      const { width, height } = penBox(start, end);
      return say(refused ? msg.overlap : msg.saidSize({ width, height, count, what }));
    }
    // The first arrow only shows the cursor, in the middle.
    cursor = cursor ? by(cursor) : middle();
    keepInView(flow.domNode, flow.viewport, setViewport, [cursor.x, cursor.y]);
    say(msg.saidCursor(cursor));
  }

  /** Captured before the canvas's own shortcuts, which would act on Esc and undo. */
  function onkeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (!isCanvasKey(target, flow.domNode)) return;
    const undo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key === 'z';
    // Arrows and Space belong to the drawing surface; elsewhere they are a button's.
    const here = target === surface || target === document.body;
    const arrow = here && !event.ctrlKey && !event.metaKey && !event.altKey;
    const move = arrow ? arrowStep(event.key, event.shiftKey) : null;
    const confirm = event.key === 'Enter' || event.key === ' ';
    if (confirm && event.repeat && here) {
      // One press: a held key must not place both corners at once.
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      // Not through: it would delete the card selected under the cover.
    } else if (move) {
      step(...move);
    } else if (here && confirm && !start && cursor) {
      start = cursor;
      say(msg.penSizing);
    } else if (here && confirm && start) {
      finish(penBox(start, end ?? start));
    } else if (here && event.key === ' ') {
      // Nothing to do, and the page must not scroll.
    } else if (event.key === 'Escape' || (undo && start)) {
      if (start) {
        reset();
        say(msg.saidDropped);
      } else ondone();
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

  const caret = $derived(start ? end : cursor);
  const keys = $derived(start ? msg.penSizing : msg.penKeys);
  const hint = $derived.by(() => {
    if (cursor) {
      void flow.viewport;
      const spot = caret ?? cursor;
      return { ...flowToScreenPosition(spot), text: keys };
    }
    if (!pointer) return null;
    const going = clicked ? msg.penSecond : msg.penRelease;
    const text = refused ? msg.overlap : start ? going : msg.penStart;
    return { ...pointer, text };
  });
</script>

<svelte:window onkeydowncapture={onkeydown} onblur={reset} />

<div hidden>
  <!-- A drawing surface that takes the keys itself; they are read on the window. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="fd-lane-pen"
    data-testid="lane-pen"
    role="application"
    tabindex="0"
    aria-label={msg.penLabel}
    aria-describedby="fd-lane-pen-{fd.id}"
    {onpointerdown}
    {onpointermove}
    {onpointerup}
    onpointercancel={reset}
    onlostpointercapture={() => press !== null && reset()}
    onpointerleave={() => (pointer = null)}
    oncontextmenu={(event) => {
      event.preventDefault();
      reset();
    }}
    {@attach cover}
  ></div>
</div>

<span id="fd-lane-pen-{fd.id}" hidden>{keys}</span>

<ViewportPortal target="front">
  {#if box}
    <div
      class="fd-lane-pen__box"
      class:fd-lane-pen__box--refused={refused}
      style:left="{found?.box.left ?? box.x}px"
      style:top="{found?.box.top ?? box.y}px"
      style:width="{found ? found.box.right - found.box.left : box.width}px"
      style:height="{found ? found.box.bottom - found.box.top : box.height}px"
      data-testid="lane-pen-box"
    ></div>
  {/if}
  {#each lit as card (card.id)}
    <div
      class="fd-lane-pen__join"
      style:left="{card.x}px"
      style:top="{card.y}px"
      style:width="{card.width}px"
      style:height="{card.height}px"
      data-testid="lane-pen-join"
    ></div>
  {/each}
  {#if cursor}
    {@const spot = caret ?? cursor}
    <div
      class="fd-lane-pen__cursor"
      style:left="{spot.x}px"
      style:top="{spot.y}px"
      data-testid="lane-cursor"
      data-x={spot.x}
      data-y={spot.y}
    ></div>
  {/if}
</ViewportPortal>

{#if hint}
  <NodeTip anchor={new DOMRect(hint.x + 14, hint.y + 6, 0, 0)} variant="hint" title={hint.text} />
{/if}

<style>
  .fd-lane-pen {
    position: absolute;
    inset: 0;
    z-index: 2; /* over the pane and its cards */
    cursor: crosshair;
    touch-action: none;
    user-select: none;
  }

  .fd-lane-pen:focus-visible {
    outline: 3px solid var(--fd-ring);
    outline-offset: -3px;
  }

  .fd-lane-pen__box,
  .fd-lane-pen__join,
  .fd-lane-pen__cursor {
    position: absolute;
    box-sizing: border-box;
    pointer-events: none;
    border-radius: var(--fd-radius-sm);
  }

  .fd-lane-pen__box {
    border: 2px dashed var(--fd-swimlane-highlight);
    border-radius: var(--fd-swimlane-radius);
    background-color: var(--fd-swimlane-lit-bg);
  }

  .fd-lane-pen__box--refused {
    border-color: var(--fd-error);
    background-color: color-mix(in srgb, var(--fd-error) 8%, transparent);
  }

  .fd-lane-pen__join {
    outline: 3px solid var(--fd-swimlane-highlight);
    outline-offset: 3px;
  }

  .fd-lane-pen__cursor {
    width: 18px;
    height: 18px;
    transform: translate(-50%, -50%);
    border: 3px solid var(--fd-ring);
    border-radius: var(--fd-radius-full);
  }

  @media (forced-colors: active) {
    .fd-lane-pen__box,
    .fd-lane-pen__cursor {
      border-color: Highlight;
    }

    .fd-lane-pen__join {
      outline-color: Highlight;
    }
  }
</style>
