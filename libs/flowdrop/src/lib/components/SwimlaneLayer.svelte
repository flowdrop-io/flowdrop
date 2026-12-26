<!--
  @component
  The drawn lanes of a workflow (`metadata.swimlanes`), behind everything else on
  the canvas. When a set's names are out of view while part of it is not, they
  show as small tags at the edge of the view, in front.

  Also settles, once per load, which lane each card is on, as soon as the cards
  are measured.

  When editable, the title bar moves a set, a name strip reorders its lanes, the
  lower edge of a lane and the right edge of a set size it, and "+ Lane" adds
  one. A drag is only shown until it ends, then saved as one edit; Esc or a
  second pointer puts it back. A name is renamed with a double-click or F2, and
  a right-click opens the menu. From the keyboard the focused title or name
  takes the same (see `utils/swimlanes/keyboard.ts`). What happens is said in a
  polite live region.

  Render it inside `<SvelteFlow>`.

  **Use it for** showing who or what a part of a workflow belongs to.
  **Not for** drawing a new set (`LanePen`), or for anything a run reads.
-->

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { useNodesInitialized, useStore, useSvelteFlow, ViewportPortal } from '@xyflow/svelte';
  import CanvasContextMenu, { runEntry, type CanvasMenuEntry } from './CanvasContextMenu.svelte';
  import InterfaceNameInput from './InterfaceNameInput.svelte';
  import SwimlaneDrawing, { partKey, type LaneEditing } from './SwimlaneDrawing.svelte';
  import { buildRowEntries, buildSetEntries } from '../editor/laneMenu.js';
  import { focusCanvas, keepInView } from '../helpers/busDom.js';
  import { showInfo } from '../services/toastService.js';
  import { getBehaviorSettings } from '../stores/settingsStore.svelte.js';
  import type { Workflow } from '../types/index.js';
  import { busLabel } from '../utils/bus/names.js';
  import type { SizeOf } from '../utils/swimlanes/draft.js';
  import { LAYOUT_GRID } from '../layout/types.js';
  import {
    applyLaneAction,
    dragAction,
    previewAction,
    type LaneAction,
    type LaneGrab,
    type LanePreview
  } from '../utils/swimlanes/gesture.js';
  import { laneBoxes, LANE_STRIP, LANE_TITLE, swimlanesBox } from '../utils/swimlanes/geometry.js';
  import { laneKey } from '../utils/swimlanes/keyboard.js';
  import { laneName } from '../utils/swimlanes/names.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { ownNodes, readSwimlanes } from '../utils/swimlanes/read.js';
  import { canvasCardSizes } from '../helpers/laneSizes.js';
  import { sameNodeData } from '../utils/unchangedNodes.js';
  import { swimlaneTags, TAG_HEIGHT } from '../utils/swimlanes/tags.js';
  import { m } from '../messages/index.js';

  interface Props {
    workflow: Workflow;
    /** How far the toolbox reaches in from the canvas's left edge (px). */
    leftInset?: () => number;
    /** How far the toolbar in the top-left corner reaches (px), if it is there. */
    toolbar?: () => { right: number; bottom: number } | null | undefined;
    /** Whether the lanes can be changed. */
    editable?: boolean;
    /** Whether the pointer has things to take hold of; the keys work without. */
    grips?: boolean;
    /** Put the cards on the canvas where this workflow has them. */
    onshow?: (workflow: Workflow) => void;
    /** Tidy up the cards of one lane, or of all lanes of the set. */
    ontidy?: (lanes: { setId: string; laneId?: string }) => void;
  }

  const {
    workflow,
    leftInset,
    toolbar,
    editable = false,
    grips = true,
    onshow,
    ontidy
  }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const initialized = useNodesInitialized();
  const msg = $derived(m().swimlanes);

  const { screenToFlowPosition, setViewport } = useSvelteFlow();

  /** Screen px a press must travel to be a drag. */
  const DRAG_FROM = 4;

  interface Press {
    grab: LaneGrab;
    pointerId: number;
    x: number;
    y: number;
    from: { x: number; y: number };
    base: Workflow;
    sizeOf: SizeOf;
    dragging: boolean;
    /** The load it was pressed in: a drag does not outlive its workflow. */
    load: number;
  }

  let press = $state.raw<Press | null>(null);
  /** The drag as it would be saved. */
  let preview = $state.raw<(LanePreview & { action: LaneAction }) | null>(null);
  let renaming = $state.raw<{ setId: string; laneId?: string; value: string } | null>(null);
  let menu = $state.raw<{
    x: number;
    y: number;
    label: string;
    entries: CanvasMenuEntry[];
  } | null>(null);
  /** The set under the pointer. */
  let hovered = $state<string | null>(null);
  /** The set a finger or pen last touched. */
  let touched = $state<string | null>(null);

  const shown = $derived(preview?.workflow ?? workflow);
  /** Each listed node once, and only nodes there are, so the counts are true. */
  const sets = $derived.by(() => {
    const ids = new Set(shown.nodes.map((node) => node.id));
    return [...ownNodes(readSwimlanes(shown), (id) => ids.has(id))];
  });

  /** As they lie on the canvas, which is the order Tab takes them in. */
  const drawn = $derived.by(() => {
    const saved = readSwimlanes(workflow);
    const at = (setId: string) => saved.get(setId)?.at ?? [0, 0];
    return [...sets].sort(([a], [b]) => at(a)[1] - at(b)[1] || at(a)[0] - at(b)[0]);
  });

  let said = $state('');

  /** Say something that happened to a screen reader. */
  export function say(text: string): void {
    // Emptied first, so the same words are said again.
    said = '';
    void tick().then(() => (said = text));
  }

  /** The load whose cards were already put on their lanes. */
  let adopted: number | undefined;

  $effect(() => {
    // Read first: a new load of the same workflow shows as a new object only.
    const { nodes } = workflow;
    const load = fd.workflow.loadGeneration;
    const measure = fd.measureNode;
    // A locked store refuses; it is tried again when the lock goes.
    if (load === adopted || !initialized.current || !measure || fd.workflow.locked) return;
    if (untrack(() => sets.length) === 0) return;
    // Cards of the workflow that was here before may still count as measured.
    if (!nodes.every((node) => flow.nodeLookup.get(node.id)?.measured.width)) return;
    adopted = load;
    untrack(() => fd.workflow.adoptSwimlanes({ sizeOf: canvasCardSizes(fd, nodes) }));
  });

  /** Every node as last seen: its data and its measured height. */
  const seen = new Map<string, { data: object; height?: number }>();
  let seenLoad = -1;
  /** Nodes that were just edited and may still be measured anew. */
  const edited = new Map<string, symbol>();
  /** Enough frames for a card to be drawn and measured after an edit. */
  const FRAMES_TO_MEASURE = 5;

  function afterFrames(count: number, run: () => void): void {
    requestAnimationFrame(() => (count > 1 ? afterFrames(count - 1, run) : run()));
  }

  function noteEdit(id: string): void {
    const edit = Symbol();
    edited.set(id, edit);
    afterFrames(FRAMES_TO_MEASURE, () => {
      if (edited.get(id) === edit) edited.delete(id);
    });
  }

  // An edit can make a card larger where it is: a swap, or more ports by its
  // settings. Its lane then grows. Any other new height is the view's.
  $effect(() => {
    const { nodes } = workflow;
    const load = fd.workflow.loadGeneration;
    // Without lanes nothing is followed.
    if (untrack(() => sets.length) === 0) {
      seenLoad = -1;
      return;
    }
    // Told of new measures by this list.
    const drawn = new Map(flow.nodes.map((node) => [node.id, node.measured?.height]));
    // The first look at a load, or at new lanes, only notes what is there.
    const first = seenLoad !== load;
    if (first && (!initialized.current || !nodes.every((node) => drawn.get(node.id)))) return;
    if (first) {
      seen.clear();
      edited.clear();
    }
    seenLoad = load;
    const larger: string[] = [];
    // Those of them that were drawn smaller before: not the new ones.
    const grown: string[] = [];
    for (const { id, data } of nodes) {
      const was = seen.get(id);
      // By content: the store wraps a node anew when only its position changed.
      const changed = !was || !sameNodeData(was.data, data);
      if (!first && changed && !fd.workflow.isRestored(data)) noteEdit(id);
      const height = drawn.get(id) || was?.height;
      if (height && height > (was?.height ?? 0) && edited.has(id)) {
        larger.push(id);
        if (was?.height) grown.push(id);
      }
      seen.set(id, { data, height });
    }
    if (larger.length === 0) return;
    untrack(() => {
      if (fd.workflow.growSwimlanes({ nodeIds: larger, grown, sizeOf: sizes() })) showSaved();
    });
  });

  const sizes = () => canvasCardSizes(fd, fd.workflow.current?.nodes ?? []);
  const setOf = (setId: string) => readSwimlanes(workflow).get(setId);

  function nameOf(setId: string, laneId?: string): string {
    const set = setOf(setId);
    const lane = set?.lanes.find((candidate) => candidate.id === laneId);
    if (set && lane) return laneName(set, lane, msg);
    return set?.label || msg.unnamed;
  }

  const part = (key: string) =>
    flow.domNode?.querySelector<HTMLElement>(`[data-lane-part="${CSS.escape(key)}"]`);

  /** Give a title or a name the keyboard, once it is drawn. */
  async function focusPart(setId: string, laneId?: string): Promise<void> {
    await tick();
    part(partKey(setId, laneId))?.focus({ preventScroll: true });
  }

  /** The canvas takes the keyboard when what had it is gone. */
  async function keepKeyboard(): Promise<void> {
    await tick();
    if (document.activeElement === document.body) focusCanvas(flow.domNode);
  }

  /** The cards go where the saved lanes have them. */
  function showSaved(): void {
    if (fd.workflow.current) onshow?.(fd.workflow.current);
  }

  /** Save one change and say it. */
  function run(action: LaneAction, sizeOf: SizeOf): boolean {
    const store = fd.workflow;
    const done =
      action.kind === 'move'
        ? store.moveSwimlanes({ ...action, sizeOf })
        : action.kind === 'order'
          ? store.reorderLane({ ...action, sizeOf })
          : action.kind === 'size'
            ? store.resizeLane({ ...action, sizeOf })
            : store.resizeSwimlanes({ ...action, sizeOf });
    showSaved();
    if (!done) return false;
    const set = readSwimlanes(store.current!).get(action.setId)!;
    if (action.kind === 'move') say(msg.saidMoved);
    else if (action.kind === 'length') say(msg.saidLength({ length: set.length }));
    else {
      const n = set.lanes.findIndex((lane) => lane.id === action.laneId) + 1;
      const lane = set.lanes[n - 1];
      const name = laneName(set, lane, msg);
      if (action.kind === 'size') say(msg.saidHeight({ name, size: lane.size }));
      else say(msg.saidOrder({ name, n, count: set.lanes.length }));
    }
    return true;
  }

  /** Type a new name for a set, or for one of its lanes. */
  export function rename(setId: string, laneId?: string): void {
    const set = setOf(setId);
    const lane = set?.lanes.find((candidate) => candidate.id === laneId);
    if (!set) return;
    renaming = { setId, laneId, value: (laneId === undefined ? set.label : lane?.label) ?? '' };
  }

  function submitName(): void {
    if (!renaming) return;
    const { setId, laneId, value } = renaming;
    const label = value.trim();
    if (!label) return;
    const done =
      laneId === undefined
        ? fd.workflow.renameSwimlanes({ setId, label })
        : fd.workflow.renameLane({ setId, laneId, label });
    renaming = null;
    if (done) say(msg.saidRenamed({ name: label }));
    void focusPart(setId, laneId);
  }

  // The field goes with the lock, so what is typed is saved while the store takes it.
  $effect(() => fd.lock.onBeforeLock(submitName));

  function cancelName(): void {
    if (!renaming) return;
    const { setId, laneId } = renaming;
    renaming = null;
    // Only when the field had the keyboard: a press elsewhere keeps its focus.
    void tick().then(() => {
      if (document.activeElement === document.body) void focusPart(setId, laneId);
    });
  }

  /** A new lane at `index`, named at once. */
  function add(setId: string, index?: number): void {
    const set = setOf(setId);
    if (!set) return;
    const label = busLabel(
      msg.unnamedLane,
      set.lanes.map((lane) => lane.label)
    );
    const laneId = fd.workflow.addLane({ setId, lane: { label }, index, sizeOf: sizes() });
    if (!laneId) return;
    showSaved();
    say(msg.saidLaneAdded);
    void tick().then(() => rename(setId, laneId));
  }

  function removeLane(setId: string, laneId: string): void {
    const name = nameOf(setId, laneId);
    const confirm = getBehaviorSettings().confirmDelete;
    if (confirm && !window.confirm(msg.confirmRemoveLane({ name }))) return;
    if (!fd.workflow.removeLane({ setId, laneId })) return;
    say(msg.saidLaneRemoved);
    void keepKeyboard();
  }

  function removeSet(setId: string): void {
    const name = nameOf(setId);
    const confirm = getBehaviorSettings().confirmDelete;
    if (confirm && !window.confirm(msg.confirmRemoveSet({ name }))) return;
    if (!fd.workflow.removeSwimlanes({ setId })) return;
    say(msg.saidRemoved);
    void keepKeyboard();
  }

  function entriesFor(grab: LaneGrab): CanvasMenuEntry[] {
    const { setId } = grab;
    const set = setOf(setId);
    if (!set) return [];
    const cards = (laneId?: string) =>
      set.lanes.some((lane) => (!laneId || lane.id === laneId) && lane.nodes.length > 0);
    const tidy = (laneId?: string) =>
      ontidy && cards(laneId) ? () => ontidy({ setId, laneId }) : undefined;
    const common = {
      add: (index: number) => add(setId, index),
      removeAll: () => removeSet(setId)
    };
    /** One step of size as a menu entry, when it changes anything. */
    const size = (action: LaneAction) =>
      applyLaneAction(workflow, action, sizes()) === workflow
        ? undefined
        : () => {
            run(action, sizes());
            void focusPart(setId, partLane(grab));
          };
    if (grab.kind !== 'name') {
      const long = (by: number) => size({ kind: 'length', setId, length: set.length + by });
      const actions = {
        ...common,
        rename: () => rename(setId),
        tidy: tidy(),
        grow: long(LAYOUT_GRID),
        shrink: long(-LAYOUT_GRID)
      };
      return buildSetEntries(set.lanes.length, actions, msg);
    }
    const { laneId } = grab;
    const index = set.lanes.findIndex((lane) => lane.id === laneId);
    const high = (by: number) =>
      size({ kind: 'size', setId, laneId, size: set.lanes[index].size + by });
    return buildRowEntries(
      index,
      set.lanes.length,
      {
        ...common,
        rename: () => rename(setId, laneId),
        tidy: tidy(laneId),
        grow: high(LAYOUT_GRID),
        shrink: high(-LAYOUT_GRID),
        remove: () => removeLane(setId, laneId),
        moveTo: (to) => {
          run({ kind: 'order', setId, laneId, index: to }, sizes());
          void focusPart(setId, laneId);
        }
      },
      msg
    );
  }

  function openMenu(grab: LaneGrab, x: number, y: number): void {
    renaming = null;
    menu = { x, y, label: nameOf(grab.setId, partLane(grab)), entries: entriesFor(grab) };
  }

  const partLane = (grab: LaneGrab) => ('laneId' in grab ? grab.laneId : undefined);

  function onpress(event: PointerEvent, grab: LaneGrab): void {
    const modified = event.shiftKey || event.ctrlKey || event.metaKey;
    // Shift and the like select areas, and the other buttons pan or open the menu.
    if (!event.isPrimary || event.button !== 0 || modified) return;
    event.preventDefault();
    callOff();
    menu = null;
    renaming = null;
    flow.unselectNodesAndEdges();
    const { pointerId, clientX: x, clientY: y } = event;
    const from = screenToFlowPosition({ x, y }, { snapToGrid: false });
    const load = fd.workflow.loadGeneration;
    press = { grab, pointerId, x, y, from, base: workflow, sizeOf: sizes(), dragging: false, load };
    // After the press is known, so the focus does not move the view under it.
    if (grab.kind === 'title' || grab.kind === 'name') {
      (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    }
  }

  function letGoOfPointer(): void {
    if (!press?.dragging || !flow.domNode) return;
    flow.domNode.style.cursor = '';
    if (flow.domNode.hasPointerCapture?.(press.pointerId)) {
      flow.domNode.releasePointerCapture(press.pointerId);
    }
  }

  /** Forget the drag; lanes and cards are shown as they are saved. */
  function callOff(): void {
    letGoOfPointer();
    const was = press;
    press = null;
    preview = null;
    if (was?.dragging) showSaved();
  }

  // A load ends the drag at once: what it shows is of the workflow that was here.
  $effect(() => {
    // A new load shows as a new object; the count itself is not reactive.
    void workflow;
    untrack(() => {
      if (press && press.load !== fd.workflow.loadGeneration) callOff();
    });
  });

  function onpointermove(event: PointerEvent): void {
    hover(event);
    if (!press || event.pointerId !== press.pointerId) return;
    // Released where no release was heard: over a frame, outside the window.
    if (event.buttons === 0) return callOff();
    if (!press.dragging) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= DRAG_FROM) return;
      press = { ...press, dragging: true };
      // Taken by the canvas, so that the release comes here from anywhere.
      flow.domNode?.setPointerCapture?.(press.pointerId);
      if (flow.domNode)
        flow.domNode.style.cursor = getComputedStyle(event.target as Element).cursor;
    }
    const { base, grab, from, sizeOf } = press;
    const to = screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false });
    const set = readSwimlanes(base).get(grab.setId);
    if (!set) return;
    const action = dragAction(set, grab, { x: to.x - from.x, y: to.y - from.y });
    preview = { ...previewAction(base, action, sizeOf), action };
    onshow?.(preview.workflow);
  }

  function onpointerup(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    const { sizeOf } = press;
    const done = preview;
    letGoOfPointer();
    press = null;
    preview = null;
    if (!done) return;
    if (!done.refused) run(done.action, sizeOf);
    // What the drag showed ends here, kept or not.
    showSaved();
    if (done.refused) {
      say(msg.overlap);
      showInfo({ title: msg.overlap, body: msg.overlapBody });
    }
  }

  /** The set under a point on screen. */
  function setAt(event: PointerEvent): string | null {
    const { x, y } = screenToFlowPosition(
      { x: event.clientX, y: event.clientY },
      { snapToGrid: false }
    );
    return (
      sets.find(([, set]) => {
        const box = swimlanesBox(set);
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      })?.[0] ?? null
    );
  }

  function hover(event: PointerEvent): void {
    // Without lanes nothing is measured on the pointer's way.
    if (!editable || !grips || sets.length === 0) return;
    hovered = setAt(event);
  }

  function touch(event: PointerEvent): void {
    if (!editable || event.pointerType === 'mouse' || sets.length === 0) return;
    touched = setAt(event);
  }

  /** "+ Lane" may be reached by the keys while it is out of view. */
  function showAdd(event: FocusEvent, setId: string): void {
    const set = setOf(setId);
    if (!set || !(event.target as Element).matches(':focus-visible')) return;
    const box = swimlanesBox(set);
    const { zoom } = flow.viewport;
    keepInView(flow.domNode, flow.viewport, setViewport, [
      box.right - 40 / zoom,
      box.top + LANE_TITLE / 2
    ]);
  }

  function onkey(event: KeyboardEvent, grab: LaneGrab): void {
    const set = setOf(grab.setId);
    const asked = set && laneKey(event, set, grab);
    if (!asked) return;
    // The canvas's own shortcuts would act on the arrows, Delete and Esc.
    event.preventDefault();
    event.stopPropagation();
    const laneId = partLane(grab);
    const { setId } = grab;
    if (asked.kind === 'rename') rename(setId, laneId);
    else if (asked.kind === 'leave') focusCanvas(flow.domNode);
    else if (asked.kind === 'remove') {
      if (laneId === undefined) removeSet(setId);
      else removeLane(setId, laneId);
    } else if (asked.kind === 'menu') {
      if (event.repeat) return;
      const box = (event.currentTarget as Element).getBoundingClientRect();
      openMenu(grab, box.left + 16, box.top + 16);
    } else if (asked.kind === 'act') {
      const { action } = asked;
      if (!run(action, sizes())) {
        return say(action.kind === 'move' ? msg.overlap : msg.saidNoStep);
      }
      // The part may have moved in the list, which drops its focus.
      void focusPart(setId, laneId).then(() => show(setId, laneId));
    }
  }

  /** Keep what has the keyboard on screen. */
  function show(setId: string, laneId?: string): void {
    const set = readSwimlanes(fd.workflow.current!).get(setId);
    if (!set) return;
    const box = laneId === undefined ? swimlanesBox(set) : laneBoxes(set).get(laneId);
    if (!box) return;
    const x = box.left + LANE_STRIP / 2;
    const y = box.top + LANE_TITLE / 2;
    keepInView(flow.domNode, flow.viewport, setViewport, [x, y]);
  }

  const edit = (setId: string): LaneEditing | undefined =>
    editable
      ? {
          grips,
          hovered: grips && hovered === setId && !press?.dragging,
          held: press?.dragging && press.grab.setId === setId ? press.grab : null,
          refused: !!preview?.refused && preview.action.setId === setId,
          renaming: renaming ? partKey(renaming.setId, renaming.laneId) : null,
          onpress,
          onkey,
          onmenu: (event, grab) => {
            event.preventDefault();
            event.stopPropagation();
            callOff();
            openMenu(grab, event.clientX, event.clientY);
          },
          onrename: (grab) => rename(grab.setId, partLane(grab)),
          onfocus: (event, grab) => {
            touched = setId;
            if (press || !(event.currentTarget as Element).matches(':focus-visible')) return;
            show(grab.setId, partLane(grab));
          },
          onadd: () => add(setId),
          onaddfocus: (event) => showAdd(event, setId),
          touched: touched === setId
        }
      : undefined;

  /** The bottom edge is left to the zoom controls. */
  const BOTTOM_INSET = 56;
  const GAP = 8;
  /** Room the field for a name takes on screen. */
  const FIELD = { width: 200, height: 40 };

  /** Where the field for a name goes, in flow px: at its part, but in the view. */
  const field = $derived.by(() => {
    const set = renaming && readSwimlanes(shown).get(renaming.setId);
    if (!renaming || !set) return null;
    const box = renaming.laneId === undefined ? null : laneBoxes(set).get(renaming.laneId);
    if (box === undefined) return null;
    const at = box
      ? { x: box.left + 8, y: (box.top + box.bottom) / 2 }
      : { x: set.at[0] + 8, y: set.at[1] + LANE_TITLE / 2 };
    const { x, y, zoom } = flow.viewport;
    const within = (value: number, low: number, high: number) =>
      Math.max(low, Math.min(value, high));
    const left = within(
      at.x * zoom + x,
      (leftInset?.() ?? 0) + GAP,
      flow.width - FIELD.width - GAP
    );
    const bar = toolbar?.();
    const ceiling = bar && left < bar.right ? bar.bottom : 0;
    const top = within(
      at.y * zoom + y,
      ceiling + FIELD.height / 2 + GAP,
      flow.height - BOTTOM_INSET
    );
    return { x: (left - x) / zoom, y: (top - y) / zoom };
  });

  $effect(() => {
    // Read-only now: nothing stays half done.
    if (!editable) {
      untrack(callOff);
      menu = null;
      renaming = null;
    }
  });

  /** Captured before the canvas's own shortcuts, which would act on Esc and undo. */
  function onkeydown(event: KeyboardEvent): void {
    if (!press) return;
    const undo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z';
    if (event.key !== 'Escape' && !undo) return;
    event.preventDefault();
    event.stopPropagation();
    callOff();
  }

  /** Which names of each set are out of view, and where their tags go. */
  const spots = $derived.by(() => {
    const { x, y, zoom } = flow.viewport;
    const view = { x, y, zoom, width: flow.width, height: flow.height };
    const inset = {
      left: (leftInset?.() ?? 0) + GAP,
      top: GAP,
      bottom: BOTTOM_INSET,
      toolbar: toolbar?.() ?? undefined
    };
    return new Map(sets.map(([setId, set]) => [setId, swimlaneTags(set, view, inset)]));
  });

  const tags = $derived(
    sets.flatMap(([setId, set]) => {
      const { title, lanes } = spots.get(setId)!;
      const named = set.lanes.flatMap((lane) => {
        const spot = lanes.get(lane.id);
        return spot
          ? [{ key: `${setId} ${lane.id}`, text: lane.label, title: false, ...spot }]
          : [];
      });
      return title
        ? [{ key: setId, text: set.label || msg.unnamed, title: true, ...title }, ...named]
        : named;
    })
  );
</script>

<svelte:window
  {onpointermove}
  {onpointerup}
  onpointercancel={callOff}
  onpointerdowncapture={(event) => {
    touch(event);
    // A second finger calls the drag off.
    if (press && event.pointerId !== press.pointerId) callOff();
  }}
  onkeydowncapture={onkeydown}
  onblur={callOff}
/>

<ViewportPortal target="back" style="z-index: -1">
  {#each drawn as [setId, set] (setId)}
    <SwimlaneDrawing {setId} {set} tagged={spots.get(setId)} edit={edit(setId)} />
  {/each}
</ViewportPortal>

<div class="fd-swimlane-said" role="status" aria-live="polite">{said}</div>

<!-- Mounted ahead of the field: moving a focused field would take its focus. -->
<ViewportPortal target="front">
  {#if renaming && field}
    <div
      class="fd-swimlane-rename nodrag nopan"
      style:left="{field.x}px"
      style:top="{field.y}px"
      style:transform="scale({1 / flow.viewport.zoom}) translateY(-50%)"
    >
      <InterfaceNameInput
        value={renaming.value}
        label={renaming.laneId === undefined ? msg.setNameLabel : msg.nameLabel}
        error={renaming.value.trim() ? null : msg.nameEmpty}
        onchange={(value) => renaming && (renaming = { ...renaming, value })}
        onsubmit={submitName}
        oncancel={cancelName}
        testId="swimlane-name-input"
      />
    </div>
  {/if}
</ViewportPortal>

{#if menu}
  {#key menu}
    <CanvasContextMenu
      entries={menu.entries}
      label={menu.label}
      x={menu.x}
      y={menu.y}
      onselect={(entry) => {
        menu = null;
        runEntry(entry);
      }}
      onclose={() => (menu = null)}
    />
  {/key}
{/if}

{#if tags.length > 0}
  <ViewportPortal target="front">
    <!-- The names are read out from the drawing. -->
    <div aria-hidden="true">
      {#each tags as tag (tag.key)}
        <div
          class="fd-swimlane-tag"
          class:fd-swimlane-tag--title={tag.title}
          style:left="{(tag.x - flow.viewport.x) / flow.viewport.zoom}px"
          style:top="{(tag.y - flow.viewport.y) / flow.viewport.zoom}px"
          style:max-width="{tag.maxWidth}px"
          style:height="{TAG_HEIGHT}px"
          style:transform="scale({1 / flow.viewport.zoom})"
          data-testid="swimlane-tag"
        >
          {tag.text}
        </div>
      {/each}
    </div>
  </ViewportPortal>
{/if}

<style>
  .fd-swimlane-rename {
    position: absolute;
    z-index: 2000; /* over a selected card, which is raised */
    display: flex;
    align-items: center;
    height: var(--fd-control-md);
    padding: 0 var(--fd-space-xs);
    transform-origin: 0 0;
    pointer-events: auto;
    background-color: var(--fd-card);
    border: var(--fd-swimlane-field-border);
    border-radius: var(--fd-swimlane-field-radius);
    box-shadow: var(--fd-swimlane-field-shadow);
    font-size: var(--fd-text-sm);
    font-weight: 600;
  }

  .fd-swimlane-rename :global(.fd-iface-name) {
    min-width: 12ch;
    font-family: var(--fd-font-sans);
    font-size: inherit;
    font-weight: inherit;
  }

  .fd-swimlane-rename :global(.fd-iface-name__hint),
  .fd-swimlane-rename :global(.fd-iface-name__error) {
    white-space: nowrap;
    background-color: var(--fd-card);
    border-radius: var(--fd-radius-sm);
    font-weight: 400;
  }

  /* Said, not seen. */
  .fd-swimlane-said {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .fd-swimlane-tag {
    position: absolute;
    box-sizing: border-box;
    transform-origin: 0 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    pointer-events: none;
    padding: 0 var(--fd-space-xs);
    background-color: var(--fd-card);
    border: 1px solid var(--fd-swimlane-tag-border);
    border-radius: var(--fd-radius-sm);
    box-shadow: var(--fd-swimlane-tag-shadow);
    color: var(--fd-foreground);
    font-size: var(--fd-text-xs);
    font-weight: 600;
    line-height: 20px;
  }

  .fd-swimlane-tag--title {
    background-color: var(--fd-swimlane-tag-title-bg);
  }
</style>
