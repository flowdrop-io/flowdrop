<!--
  @component
  The buses of a workflow (`metadata.buses`): each path as a wide band with its
  name, a short wire for every line source and tap, and one thick cable for a
  plugged-in node. The canvas hides the edges drawn this way (see
  `utils/bus/canvas.ts`).

  When connectable, ports and plugs can be put on a bus (`BusConnect`).

  When editable, an end can be dragged to lengthen or shorten the bus, a straight
  piece to move it, and a wire's point to pin it (double-click unpins). A press
  selects the bus (Delete removes it, its wires stay); the name and a right-click
  open its menu, with its lines. A click on a wire or its point opens that
  wire's menu, or the list of both when an input takes two lines. A drag is only shown until it ends, then saved as one edit.

  Pointing at a wire follows its line: the output, its part of the bus and every
  input that takes it stay lit, the rest fades. A click keeps it until Esc, a click
  on the empty canvas or another wire. This also works on a canvas that is read only.

  From the keyboard the focused bus takes Enter or Space (its menu), Delete,
  Shift+F10 and Esc. "Reshape" in the menu moves its ends, pieces and wire
  points with the arrows: Tab picks the part, Enter saves, Esc puts back.
  "Wires" in the menu reaches each wire's own menu. What happens is said in a
  polite live region.

  Paths and wires go in the viewport layer behind the nodes, the grips and points
  in the layer in front, so all of it pans and zooms with the canvas. Render it
  inside `<SvelteFlow>`.

  **Use it for** the canvas of a workflow with buses.
  **Not for** an ordinary wire (`FlowDropEdge`) or drawing a new bus (`BusPen`).
-->

<script lang="ts">
  import { useStore, useSvelteFlow, type OnConnectEnd } from '@xyflow/svelte';
  import { tick } from 'svelte';
  import { buildWireBusEntries } from '../editor/busMenu.js';
  import { focusCanvas, isCanvasItself, isCanvasKey, keepInView } from '../helpers/busDom.js';
  import { m } from '../messages/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { getBehaviorSettings } from '../stores/settingsStore.svelte.js';
  import type { BusPoint, Workflow } from '../types/index.js';
  import { busDrag, type BusGrab, type BusShape } from '../utils/bus/gesture.js';
  import {
    arrowStep,
    cyclePart,
    reshapeParts,
    stepShape,
    type ReshapePart
  } from '../utils/bus/keyboard.js';
  import { lineTakers, lineWires } from '../utils/bus/offers.js';
  import { BUS_GRID, pathLength } from '../utils/bus/path.js';
  import { checkPutWire } from '../utils/bus/edits.js';
  import { busScenes, labelSpot, type BusEnd } from '../utils/bus/scene.js';
  import { extractPortId } from '../utils/handleIds.js';
  import { nodeCanvasLabel } from '../utils/workflowInterface.js';
  import BusConnect from './BusConnect.svelte';
  import BusDrawing, { type BusPressed } from './BusDrawing.svelte';
  import CanvasContextMenu, { runEntry, type CanvasMenuEntry } from './CanvasContextMenu.svelte';
  import NodeTip from './nodes/NodeTip.svelte';

  interface Props {
    workflow: Workflow;
    /** Whether the buses can be selected and reshaped. */
    editable?: boolean;
    /** Whether the pointer has things to take hold of; the keys work without. */
    grips?: boolean;
    /** Whether ports and nodes can be connected to the buses. */
    connectable?: boolean;
    /** Whether pointing at a wire follows its line. */
    followable?: boolean;
  }

  const {
    workflow,
    editable = false,
    grips = true,
    connectable = false,
    followable = true
  }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const { screenToFlowPosition, setViewport } = useSvelteFlow();
  const msg = $derived(m().bus);

  /** Screen px a press must travel to be a drag. */
  const DRAG_FROM = 4;

  interface Press {
    busId: string;
    grab: BusGrab;
    pressed: BusPressed;
    pointerId: number;
    x: number;
    y: number;
    from: BusPoint;
    /** Set once the pointer has travelled: it gives the shape for where it is. */
    drag?: (to: BusPoint) => BusShape;
  }

  let press: Press | null = null;
  let preview = $state.raw<{ id: string; shape: BusShape } | null>(null);
  let selected = $state<string | null>(null);
  /**
   * The open menu: of a bus, of the list of its wires (or of those of one port),
   * of one wire, or of canvas wires.
   */
  let menu = $state.raw<
    | ({ id: string; x: number; y: number } & (
        | { kind: 'bus' }
        | { kind: 'wires'; port?: string }
        | { kind: 'wire'; key: string }
        | { kind: 'edges'; edgeIds: string[] }
      ))
    | null
  >(null);
  let renaming = $state.raw<{ id: string; value: string } | null>(null);
  let connect: BusConnect | undefined = $state();
  const drawings: Record<string, BusDrawing | undefined> = $state({});
  /** "Reshape": the bus and the part the arrows move. Its shape is the preview. */
  let reshape = $state.raw<{ id: string; part: ReshapePart } | null>(null);
  let said = $state('');

  /** Say something that happened to a screen reader. */
  export function say(text: string): void {
    // Emptied first, so the same words are said again.
    said = '';
    void tick().then(() => (said = text));
  }

  const nameOf = (busId: string) =>
    flow.domNode?.querySelector<HTMLElement>(`[data-bus-name="${CSS.escape(busId)}"]`);

  /** Select a bus and give it the keyboard, once it is drawn. */
  export async function focusBus(busId: string): Promise<void> {
    await tick();
    select(busId);
  }

  /** The keyboard's "drop on a bus" and "plug into bus"; see `BusConnect`. */
  export function put(
    busId: string,
    nodeId: string,
    type: 'source' | 'target',
    portId: string
  ): void {
    const element = flow.domNode?.querySelector(
      `.svelte-flow__handle[data-handleid="${CSS.escape(`${nodeId}-${type === 'source' ? 'output' : 'input'}-${portId}`)}"]`
    );
    const box = element?.getBoundingClientRect();
    connect?.land(busId, nodeId, type, portId, box?.right ?? 0, box?.bottom ?? 0);
  }

  export function plug(busId: string, nodeId: string): void {
    connect?.plug(busId, nodeId);
  }

  export function openLines(busId: string, nodeId: string, x: number, y: number): void {
    connect?.openLines(busId, nodeId, x, y);
  }

  function putWires(busId: string, edgeIds: string[]): void {
    const count = edgeIds.filter((edgeId) => !checkPutWire(workflow, { busId, edgeId })).length;
    if (!fd.workflow.putWiresOnBus({ busId, edgeIds })) return;
    say(msg.saidPutOn({ count }));
    // The wire that had the keyboard is not drawn any more.
    void tick().then(() => {
      if (document.activeElement === document.body) focusCanvas(flow.domNode);
    });
  }

  /**
   * The canvas's menu for wires that are not on a bus. False when it has
   * nothing to offer, so the caller leaves the press alone.
   */
  export function openWireMenu(edgeIds: string[], x: number, y: number): boolean {
    if (!connectable || buildWireBusEntries(workflow, edgeIds, putWires).length === 0) return false;
    menu = { kind: 'edges', id: '', edgeIds, x, y };
    return true;
  }

  function show(spot: BusPoint): void {
    keepInView(flow.domNode, flow.viewport, setViewport, spot);
  }

  /** The canvas's `onconnectend`: a wire let go on a bus. */
  export const connectEnd: OnConnectEnd = (event, state) => {
    connect?.connectEnd(event, state);
  };

  const stored = $derived(busScenes(workflow));
  const scenes = $derived(
    stored.map((scene) => (scene.id === preview?.id ? { ...scene, ...preview.shape } : scene))
  );

  /** The wire whose line is followed: under the pointer, or kept by a click. */
  interface Follow {
    id: string;
    key: string;
  }
  let peek = $state.raw<Follow | null>(null);
  let kept = $state.raw<Follow | null>(null);
  const linesOf = (wire: Follow | null) =>
    stored.find((scene) => scene.id === wire?.id)?.ends.find((end) => end.key === wire?.key)?.lines;
  /** The bus and lines being followed. A wire that is gone is not. */
  const following = $derived.by(() => {
    if (!followable) return null;
    for (const wire of [peek, kept]) {
      const lines = linesOf(wire);
      if (wire && lines?.length) return { id: wire.id, lines };
    }
    return null;
  });

  // The plain wires of the canvas fade too.
  $effect(() => {
    const canvas = flow.domNode;
    if (!canvas || !following) return;
    canvas.dataset.fdBusFollow = '';
    return () => delete canvas.dataset.fdBusFollow;
  });

  const sceneOf = (id: string | null) => stored.find((scene) => scene.id === id);

  function at(event: MouseEvent): BusPoint {
    const { x, y } = screenToFlowPosition(
      { x: event.clientX, y: event.clientY },
      { snapToGrid: false }
    );
    return [x, y];
  }

  function select(busId: string): void {
    flow.unselectNodesAndEdges();
    selected = busId;
    kept = null;
    // The name takes the focus, as a pressed card does.
    nameOf(busId)?.focus({ preventScroll: true });
  }

  function openMenu(busId: string, x: number, y: number): void {
    select(busId);
    menu = { kind: 'bus', id: busId, x, y };
  }

  /** The wires of a port: an input that takes two lines has two. */
  const endsAt = (busId: string, port: string): BusEnd[] =>
    sceneOf(busId)?.ends.filter((end) => end.for === port) ?? [];

  /** The menu of a wire, a little aside, so a double-click still reaches its point. */
  function openWire(busId: string, end: BusEnd | undefined, x: number, y: number): void {
    if (!end) return;
    menu = null;
    kept = { id: busId, key: end.key };
    if (end.kind === 'plug') connect?.openLines(busId, end.nodeId, x + 8, y + 8);
    else menu = { kind: 'wire', id: busId, key: end.key, x: x + 8, y: y + 8 };
  }

  /** A press on a wire or its point. Wires of one port lie on each other, so both are listed. */
  function openPort(busId: string, port: string, x: number, y: number): void {
    const ends = endsAt(busId, port);
    if (ends.length > 1) menu = { kind: 'wires', id: busId, port, x: x + 8, y: y + 8 };
    else openWire(busId, ends[0], x, y);
  }

  function onpress(event: PointerEvent, busId: string, grab: BusGrab, pressed: BusPressed): void {
    const modified = event.shiftKey || event.ctrlKey || event.metaKey;
    // Shift and the like select areas, and the other buttons pan or open the menu.
    if (!event.isPrimary || event.button !== 0 || modified) return;
    // A wire or a plug in hand lands here; see `BusConnect`.
    if (connect?.holding()) return;
    // No pan and no text selection starts here. A drag from a wire does pan.
    if (pressed !== 'wire') event.preventDefault();
    renaming = null;
    menu = null;
    release();
    const { pointerId, clientX: x, clientY: y } = event;
    press = { busId, grab, pressed, pointerId, x, y, from: at(event) };
  }

  function onpointermove(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    if (!press.drag) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= DRAG_FROM) return;
      if (press.pressed === 'wire') {
        press = null;
        return;
      }
      const scene = sceneOf(press.busId);
      if (!scene) return;
      press.drag = busDrag(scene, press.grab, press.from);
      // Taken by the canvas, which stays while the pieces of the bus change.
      flow.domNode?.setPointerCapture?.(press.pointerId);
      if (flow.domNode)
        flow.domNode.style.cursor = getComputedStyle(event.target as Element).cursor;
    }
    const { path, pins } = press.drag(at(event));
    const next = { id: press.busId, shape: { path, pins } };
    if (JSON.stringify(next) !== JSON.stringify(preview)) preview = next;
  }

  /** Forget the press; the bus is shown as it is saved again. */
  function release(): void {
    if (press?.drag && flow.domNode) {
      flow.domNode.style.cursor = '';
      if (flow.domNode.hasPointerCapture?.(press.pointerId)) {
        flow.domNode.releasePointerCapture(press.pointerId);
      }
    }
    press = null;
    preview = null;
    reshape = null;
  }

  /** `release` for a press or a focus change elsewhere: a reshape says it was put back. */
  function callOff(): void {
    if (reshape) endReshape(false);
    else release();
  }

  function onpointerup(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    const { busId, grab, pressed, drag } = press;
    const shape = preview?.shape;
    release();
    if (!drag) {
      if (pressed === 'name') openMenu(busId, event.clientX, event.clientY);
      else if (grab.kind === 'pin') {
        openPort(busId, grab.for, event.clientX, event.clientY);
      } else select(busId);
    } else if (shape) {
      // Pins follow a new path by themselves.
      const changed = fd.workflow.reshapeBus(
        grab.kind === 'pin' ? { busId, pins: shape.pins } : { busId, path: shape.path }
      );
      if (changed) say(grab.kind === 'pin' ? msg.saidPinned : msg.saidChanged);
    }
  }

  function unpin(busId: string, port?: string): void {
    const pins = sceneOf(busId)?.pins ?? [];
    const left = port ? pins.filter((pin) => pin.for !== port) : [];
    if (fd.workflow.reshapeBus({ busId, pins: left })) say(msg.saidUnpinned);
  }

  /** Pin a wire where it meets the bus now. */
  function pin(busId: string, port: string): void {
    const at = drawings[busId]?.meets(port);
    const pins = sceneOf(busId)?.pins ?? [];
    const next = at && [...pins.filter((entry) => entry.for !== port), { for: port, at }];
    if (next && fd.workflow.reshapeBus({ busId, pins: next })) say(msg.saidPinned);
  }

  function remove(busId: string): void {
    const name = sceneOf(busId)?.label || msg.unnamed;
    if (getBehaviorSettings().confirmDelete && !window.confirm(msg.confirmDelete({ name }))) return;
    if (fd.workflow.removeBus({ busId })) {
      say(msg.saidDeleted);
      // The name that had the focus goes with the bus.
      void tick().then(() => {
        if (document.activeElement === document.body) focusCanvas(flow.domNode);
      });
    }
    selected = null;
  }

  function removeBusLine(busId: string, line: string): void {
    const taken = !!lineTakers(workflow, busId).get(line)?.length;
    const ask = taken && getBehaviorSettings().confirmDelete;
    if (ask && !window.confirm(msg.confirmRemoveLine({ line }))) return;
    if (fd.workflow.removeBusLine({ busId, line })) say(msg.saidLineRemoved({ line }));
  }

  /** The lines of a bus, each with who takes it. */
  function lineEntries(busId: string): CanvasMenuEntry[] {
    const lines = [...lineTakers(workflow, busId)].map(([line, nodes]) => ({
      id: `line-${line}`,
      label: line,
      hint: nodes.length
        ? msg.takenBy({ nodes: nodes.map(nodeCanvasLabel).join(', ') })
        : msg.nobody,
      action: msg.remove,
      run: () => removeBusLine(busId, line)
    }));
    if (lines.length === 0) return [];
    return [{ id: 'separator-lines', separator: true, heading: msg.linesHeading }, ...lines];
  }

  function wireEntries(busId: string, end: BusEnd): CanvasMenuEntry[] {
    const pinned = !!sceneOf(busId)?.pins.some((pin) => pin.for === end.for);
    const node = workflow.nodes.find((candidate) => candidate.id === end.nodeId);
    const removeWire = (id: string) => {
      const ask = getBehaviorSettings().confirmDelete && node;
      const port = { line: end.line, node: node ? nodeCanvasLabel(node) : end.nodeId };
      if (ask && !window.confirm(msg.confirmRemoveWire(port))) return;
      fd.workflow.removeEdge(id);
      say(msg.saidWireRemoved);
    };
    const { edgeId } = end;
    return [
      ...(pinned
        ? [
            {
              id: 'unpin',
              icon: 'mdi:pin-off-outline',
              label: msg.unpin,
              run: () => unpin(busId, end.for)
            }
          ]
        : [
            {
              id: 'pin',
              icon: 'mdi:pin-outline',
              label: msg.pin,
              run: () => pin(busId, end.for)
            }
          ]),
      ...(edgeId
        ? [
            {
              id: 'take-off',
              icon: 'mdi:call-split',
              label: msg.takeOff,
              run: () => {
                if (fd.workflow.takeWiresOffBus({ edgeIds: [edgeId] })) {
                  say(msg.saidTakenOff({ count: 1 }));
                }
              }
            },
            {
              id: 'remove-wire',
              icon: 'mdi:trash-can-outline',
              label: msg.removeWire,
              danger: true,
              run: () => removeWire(edgeId)
            }
          ]
        : [
            {
              id: 'remove-line',
              icon: 'mdi:trash-can-outline',
              label: msg.removeFromBus,
              danger: true,
              run: () => removeBusLine(busId, end.line)
            }
          ])
    ];
  }

  /** Whose wire a menu is for: `title → Send email`. */
  function wireTitle(end: BusEnd): string {
    const found = workflow.nodes.find((candidate) => candidate.id === end.nodeId);
    const node = found ? nodeCanvasLabel(found) : end.nodeId;
    if (end.kind === 'plug') return msg.cableTo({ node });
    if (end.kind === 'line') return msg.wireFrom({ line: end.line, node });
    return msg.wireTo({ line: end.line, node, port: extractPortId(end.for) ?? end.line });
  }

  /** The wires of a bus, or of one of its ports; choosing one opens its menu. */
  function wireListEntries(busId: string, x: number, y: number, port?: string): CanvasMenuEntry[] {
    const ends = port ? endsAt(busId, port) : (sceneOf(busId)?.ends ?? []);
    return ends.map((end) => ({
      id: `wire-${end.key}`,
      label: wireTitle(end),
      run: () => openWire(busId, end, x - 8, y - 8)
    }));
  }

  function describe(busId: string): string {
    const port = (node: Parameters<typeof nodeCanvasLabel>[0], id: string) =>
      msg.describePort({ node: nodeCanvasLabel(node), port: id });
    const lines = lineWires(workflow, busId)
      .map((wire) =>
        msg.describeLine({
          line: wire.line,
          from: port(wire.source, wire.port),
          to: wire.targets.map((target) => port(target.node, target.port)).join(', ')
        })
      )
      .join(' ');
    const what = lines ? msg.describe({ lines }) : msg.describeEmpty;
    return editable ? `${what} ${msg.describeKeys}` : what;
  }

  // Of the saved workflow only, so a drag does not work them out again.
  const descriptions = $derived(new Map(stored.map((scene) => [scene.id, describe(scene.id)])));

  const partsOf = (busId: string, shape: BusShape) =>
    reshapeParts(
      shape.path,
      (sceneOf(busId)?.ends ?? []).map((end) => end.for)
    );

  function partName(busId: string, part: ReshapePart, shape: BusShape): string {
    if (part.kind === 'end') return part.end === 0 ? msg.partFirstEnd : msg.partLastEnd;
    if (part.kind === 'piece') {
      return msg.partPiece({ n: part.index + 1, count: shape.path.length - 1 });
    }
    const wire = endsAt(busId, part.for).map(wireTitle).join(', ');
    return msg.partWire({ wire: wire || part.for });
  }

  /** The spot of a part, to keep on screen. */
  function partSpot(busId: string, part: ReshapePart, shape: BusShape): BusPoint | undefined {
    if (part.kind === 'end') return shape.path[part.end === 0 ? 0 : shape.path.length - 1];
    if (part.kind === 'piece') return shape.path[part.index];
    return (
      shape.pins.find((entry) => entry.for === part.for)?.at ?? drawings[busId]?.meets(part.for)
    );
  }

  function showPart(busId: string, part: ReshapePart, shape: BusShape): void {
    const spot = partSpot(busId, part, shape);
    if (spot) show(spot);
  }

  function startReshape(busId: string): void {
    const scene = sceneOf(busId);
    if (!scene) return;
    select(busId);
    const shape = { path: scene.path, pins: scene.pins };
    const part: ReshapePart = { kind: 'end', end: 1 };
    reshape = { id: busId, part };
    preview = { id: busId, shape };
    say(`${msg.reshapeKeys} ${partName(busId, part, shape)}`);
    showPart(busId, part, shape);
  }

  function endReshape(keep: boolean): void {
    const id = reshape?.id;
    const shape = preview?.shape;
    release();
    const scene = sceneOf(id ?? null);
    if (!id || !shape || !scene) return;
    if (!keep) return say(msg.saidPutBack);
    const moved = JSON.stringify(shape.path) !== JSON.stringify(scene.path);
    const pinned = JSON.stringify(shape.pins) !== JSON.stringify(scene.pins);
    if (!moved && !pinned) return;
    // One edit: pins that were not moved follow a new path by themselves.
    const changed = fd.workflow.reshapeBus({
      busId: id,
      ...(moved && { path: shape.path }),
      ...(pinned && { pins: shape.pins })
    });
    if (changed) say(msg.saidChanged);
  }

  /** A key while reshaping. False when it is not for the bus. */
  function reshapeKey(event: KeyboardEvent): boolean {
    if (!reshape || preview?.id !== reshape.id) return false;
    const { id, part } = reshape;
    const shape = preview.shape;
    const step = arrowStep(event.key, event.shiftKey);
    const undo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z';
    if (step) {
      const next = stepShape(shape, part, step, drawings[id]?.meets('for' in part ? part.for : ''));
      reshape = { id, part: next.part };
      preview = { id, shape: next.shape };
      showPart(id, next.part, next.shape);
      const [dx, dy] = [step[0] * BUS_GRID, step[1] * BUS_GRID];
      say(
        JSON.stringify(next.shape) === JSON.stringify(shape)
          ? msg.saidNoStep
          : msg.saidStep({ dx, dy, length: pathLength(next.shape.path) })
      );
    } else if (event.key === 'Tab') {
      const next = cyclePart(partsOf(id, shape), part, event.shiftKey ? -1 : 1);
      reshape = { id, part: next };
      say(partName(id, next, shape));
      showPart(id, next, shape);
    } else if (event.key === 'Enter') {
      if (!event.repeat) endReshape(true);
    } else if (event.key === 'Escape' || undo) endReshape(false);
    // These would otherwise delete the bus or open its menu half-way through.
    else return ['Delete', 'Backspace', ' ', 'ContextMenu', 'F10'].includes(event.key);
    return true;
  }

  function busEntries(busId: string, x: number, y: number): CanvasMenuEntry[] {
    const pinned = !!sceneOf(busId)?.pins.length;
    return [
      {
        id: 'rename',
        icon: 'mdi:pencil-outline',
        label: msg.rename,
        run: () => void (renaming = { id: busId, value: sceneOf(busId)?.label ?? '' })
      },
      {
        id: 'reshape',
        icon: 'mdi:arrow-all',
        label: msg.reshape,
        run: () => startReshape(busId)
      },
      ...(sceneOf(busId)?.ends.length
        ? [
            {
              id: 'wires',
              icon: 'mdi:transit-connection-variant',
              label: msg.wires,
              run: () => void (menu = { kind: 'wires', id: busId, x, y })
            }
          ]
        : []),
      ...(pinned
        ? [
            {
              id: 'unpin',
              icon: 'mdi:pin-off-outline',
              label: msg.unpinAll,
              run: () => unpin(busId)
            }
          ]
        : []),
      ...lineEntries(busId),
      { id: 'separator-bus', separator: true },
      {
        id: 'delete',
        icon: 'mdi:trash-can-outline',
        label: msg.delete,
        shortcut: m().contextMenu.shortcutDelete,
        danger: true,
        run: () => remove(busId)
      }
    ];
  }

  interface Shown {
    /** A heading in the menu. */
    title?: string;
    /** The menu's name, without a heading. */
    label?: string;
    entries: CanvasMenuEntry[];
  }

  /** The title and entries of the open menu. */
  const shown = $derived.by((): Shown | null => {
    if (!menu) return null;
    const { id, x, y } = menu;
    if (menu.kind === 'edges') {
      const entries = buildWireBusEntries(workflow, menu.edgeIds, putWires, msg);
      return entries.length ? { entries } : null;
    }
    if (menu.kind === 'wire') {
      const { key } = menu;
      const end = sceneOf(id)?.ends.find((candidate) => candidate.key === key);
      return end ? { title: wireTitle(end), entries: wireEntries(id, end) } : null;
    }
    if (menu.kind === 'bus') {
      return { label: sceneOf(id)?.label || msg.unnamed, entries: busEntries(id, x, y) };
    }
    const title = msg.wiresTitle({ name: sceneOf(id)?.label || msg.unnamed });
    return { title, entries: wireListEntries(id, x, y, menu.port) };
  });

  function submitName(): void {
    if (!renaming || !renaming.value.trim()) return;
    const { id, value } = renaming;
    if (fd.workflow.renameBus({ busId: id, label: value })) {
      say(msg.saidRenamed({ name: value.trim() }));
    }
    renaming = null;
    // Back to the bus, unless the field was left for something else.
    void tick().then(() => {
      if (document.activeElement === document.body) nameOf(id)?.focus({ preventScroll: true });
    });
  }

  /** The bus whose name has the keyboard, on this canvas. */
  function busOf(target: EventTarget | null): string | undefined {
    const name = (target as Element | null)?.closest?.<HTMLElement>('[data-bus-name]');
    return name && flow.domNode?.contains(name) ? name.dataset.busName : undefined;
  }

  /**
   * Captured before the canvas's own shortcuts, which act on Esc, Delete and
   * undo. The focused thing gets the key: the selected bus only when nothing
   * else of the canvas has the focus.
   */
  function onkeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const undo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z';
    // An open menu, a drag and reshaping take the first Esc.
    if (event.key === 'Escape' && !menu && !press && !reshape) kept = null;
    if (press?.drag) {
      if (event.key === 'Escape' || undo) release();
    } else if (!isCanvasKey(target, flow.domNode)) {
      return;
    } else if (reshape) {
      if (!reshapeKey(event)) return;
    } else {
      const focused = editable ? busOf(target) : undefined;
      const fallback = isCanvasItself(target, flow.domNode) ? selected : null;
      const bus = sceneOf(focused ?? fallback);
      if (!bus) return;
      const menuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
      const open = focused && (event.key === 'Enter' || event.key === ' ');
      if (event.key === 'Escape') {
        selected = null;
        if (focused) target.blur();
      } else if (event.key === 'Delete' || event.key === 'Backspace') remove(bus.id);
      else if (menuKey || open) {
        const box = target.getBoundingClientRect();
        // A held key opens nothing, and so chooses nothing in what it opened.
        if (!event.repeat) openMenu(bus.id, box.left, box.bottom);
      } else return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * Focus moved: a bus reached by Tab comes on screen; anything else of the
   * canvas lets go of the bus and ends reshaping.
   */
  function onfocusin(event: FocusEvent): void {
    const target = event.target as Element;
    const busId = busOf(target);
    if (reshape && busId !== reshape.id) endReshape(false);
    // The bus's own menu and name field are still the bus.
    const own = busId || target.closest('[role="menu"], .fd-bus__name');
    if (!own && flow.domNode?.contains(target)) selected = null;
    const scene = sceneOf(busId ?? null);
    if (scene && !press && target.matches(':focus-visible')) {
      show(drawings[scene.id]?.nameSpot() ?? labelSpot(scene.path));
    }
  }

  // A press on the empty canvas lets go of the bus, as it does of a card.
  $effect(() => {
    const canvas = flow.domNode;
    if (!canvas) return;
    const onclick = (event: MouseEvent) => {
      if ((event.target as Element).classList.contains('svelte-flow__pane')) {
        selected = null;
        kept = null;
      }
    };
    canvas.addEventListener('click', onclick);
    return () => canvas.removeEventListener('click', onclick);
  });

  // One thing is selected: picking a card or a wire lets go of the bus.
  $effect(() => {
    if (flow.nodes.some((node) => node.selected) || flow.edges.some((edge) => edge.selected)) {
      selected = null;
    }
  });

  // A canvas that cannot be edited, or a tool that takes the drag, lets go.
  $effect(() => {
    if (editable && grips) return;
    release();
    selected = null;
    menu = null;
    renaming = null;
  });
</script>

<svelte:window
  {onpointermove}
  {onpointerup}
  onpointercancel={release}
  onpointerdowncapture={(event) => {
    // A second finger calls a drag off: two fingers zoom.
    if (reshape || (press && event.pointerId !== press.pointerId)) callOff();
  }}
  oncontextmenucapture={callOff}
  onblur={() => {
    // A drag cannot go on in another window; reshaping by keys can.
    if (press) release();
  }}
  onkeydowncapture={onkeydown}
  onfocusincapture={onfocusin}
/>

{#each scenes as scene (scene.id)}
  <BusDrawing
    bind:this={drawings[scene.id]}
    {scene}
    nodes={workflow.nodes}
    description={descriptions.get(scene.id) ?? ''}
    part={reshape?.id === scene.id ? reshape.part : undefined}
    edit={editable
      ? {
          selected: selected === scene.id,
          grips,
          name: renaming?.id === scene.id ? renaming.value : null,
          onpress: (event, grab, pressed) => onpress(event, scene.id, grab, pressed),
          onmenu: (event, grab) => {
            if (grab.kind === 'pin') {
              openPort(scene.id, grab.for, event.clientX, event.clientY);
            } else openMenu(scene.id, event.clientX, event.clientY);
          },
          onunpin: (port) => unpin(scene.id, port),
          onname: (value) => (renaming = { id: scene.id, value }),
          onsubmit: submitName,
          oncancel: () => (renaming = null)
        }
      : undefined}
    offer={connect?.offerFor(scene.id)}
    follow={following && (following.id === scene.id ? following.lines : [])}
    onpeek={followable
      ? (key) => (peek = key && !press && !connect?.holding() ? { id: scene.id, key } : null)
      : undefined}
    onkeep={(key) => (kept = { id: scene.id, key })}
    onlines={connectable ? (nodeId, x, y) => connect?.openLines(scene.id, nodeId, x, y) : undefined}
  />
{/each}

<BusConnect bind:this={connect} {workflow} {connectable} {say} />

<div class="fd-bus-said" role="status" aria-live="polite">{said}</div>

{#if reshape}
  {@const name = nameOf(reshape.id)}
  {#if name}
    {#key preview}
      <NodeTip anchor={name.getBoundingClientRect()} title={msg.reshapeKeys} />
    {/key}
  {/if}
{/if}

{#if menu && shown}
  {#key menu}
    <CanvasContextMenu
      {...shown}
      x={menu.x}
      y={menu.y}
      onselect={(entry) => {
        // From the bus's list, a wire's menu opens with the focus on the bus, and gives it
        // back there.
        if (menu?.kind === 'wires' && !menu.port) nameOf(menu.id)?.focus({ preventScroll: true });
        menu = null;
        runEntry(entry);
      }}
      onclose={() => (menu = null)}
    />
  {/key}
{/if}

<style>
  :global(.svelte-flow[data-fd-bus-follow] .svelte-flow__edges) {
    opacity: 0.2;
    transition: opacity 120ms ease 80ms;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.svelte-flow[data-fd-bus-follow] .svelte-flow__edges) {
      transition: none;
    }
  }

  /* Said, not seen. */
  .fd-bus-said {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
