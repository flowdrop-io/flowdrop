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
  wire's menu. A drag is only shown until it ends, then saved as one edit.

  Paths and wires go in the viewport layer behind the nodes, the grips and points
  in the layer in front, so all of it pans and zooms with the canvas. Render it
  inside `<SvelteFlow>`.

  **Use it for** the canvas of a workflow with buses.
  **Not for** an ordinary wire (`FlowDropEdge`) or drawing a new bus (`BusPen`).
-->

<script lang="ts">
  import { useStore, useSvelteFlow, type OnConnectEnd } from '@xyflow/svelte';
  import { m } from '../messages/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { getBehaviorSettings } from '../stores/settingsStore.svelte.js';
  import type { BusPoint, Workflow } from '../types/index.js';
  import { busDrag, type BusGrab, type BusShape } from '../utils/bus/gesture.js';
  import { lineTakers } from '../utils/bus/offers.js';
  import { busScenes, type BusEnd } from '../utils/bus/scene.js';
  import { extractPortId } from '../utils/handleIds.js';
  import { nodeCanvasLabel } from '../utils/workflowInterface.js';
  import BusConnect from './BusConnect.svelte';
  import BusDrawing, { type BusPressed } from './BusDrawing.svelte';
  import CanvasContextMenu, { type CanvasMenuEntry } from './CanvasContextMenu.svelte';

  interface Props {
    workflow: Workflow;
    /** Whether the buses can be selected and reshaped. */
    editable?: boolean;
    /** Whether ports and nodes can be connected to the buses. */
    connectable?: boolean;
  }

  const { workflow, editable = false, connectable = false }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const { screenToFlowPosition } = useSvelteFlow();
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
  let menu = $state.raw<{ id: string; x: number; y: number } | null>(null);
  let renaming = $state.raw<{ id: string; value: string } | null>(null);
  /** The menu of one wire of a bus. */
  let wireMenu = $state.raw<{ busId: string; key: string; x: number; y: number } | null>(null);
  let connect: BusConnect | undefined = $state();

  /** The canvas's `onconnectend`: a wire let go on a bus. */
  export function connectEnd(...args: Parameters<OnConnectEnd>): void {
    connect?.connectEnd(...args);
  }

  const stored = $derived(busScenes(workflow));
  const scenes = $derived(
    stored.map((scene) => (scene.id === preview?.id ? { ...scene, ...preview.shape } : scene))
  );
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
    // The name takes the focus, as a pressed card does.
    flow.domNode
      ?.querySelector<HTMLElement>(`[data-bus-name="${CSS.escape(busId)}"]`)
      ?.focus({ preventScroll: true });
  }

  function openMenu(busId: string, x: number, y: number): void {
    select(busId);
    menu = { id: busId, x, y };
  }

  const endFor = (busId: string, port: string): BusEnd | undefined =>
    sceneOf(busId)?.ends.find((end) => end.for === port);

  /** The menu of a wire, a little aside, so a double-click still reaches its point. */
  function openWire(busId: string, port: string, x: number, y: number): void {
    const end = endFor(busId, port);
    if (!end) return;
    menu = null;
    if (end.kind === 'plug') connect?.openLines(busId, end.nodeId, x + 8, y + 8);
    else wireMenu = { busId, key: end.key, x: x + 8, y: y + 8 };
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
    wireMenu = null;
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
  }

  function onpointerup(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    const { busId, grab, pressed, drag } = press;
    const shape = preview?.shape;
    release();
    if (!drag) {
      if (pressed === 'name') openMenu(busId, event.clientX, event.clientY);
      else if (grab.kind === 'pin') openWire(busId, grab.for, event.clientX, event.clientY);
      else select(busId);
    } else if (shape) {
      // Pins follow a new path by themselves.
      fd.workflow.reshapeBus(
        grab.kind === 'pin' ? { busId, pins: shape.pins } : { busId, path: shape.path }
      );
    }
  }

  function unpin(busId: string, port?: string): void {
    wireMenu = null;
    const pins = sceneOf(busId)?.pins ?? [];
    fd.workflow.reshapeBus({ busId, pins: port ? pins.filter((pin) => pin.for !== port) : [] });
  }

  function remove(busId: string): void {
    const name = sceneOf(busId)?.label || msg.unnamed;
    if (getBehaviorSettings().confirmDelete && !window.confirm(msg.confirmDelete({ name }))) return;
    fd.workflow.removeBus({ busId });
    selected = null;
  }

  function removeLine(busId: string, line: string): void {
    const taken = !!lineTakers(workflow, busId).get(line)?.length;
    const ask = taken && getBehaviorSettings().confirmDelete;
    if (ask && !window.confirm(msg.confirmRemoveLine({ line }))) return;
    fd.workflow.removeLine({ busId, line });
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
      run: () => removeLine(busId, line)
    }));
    if (lines.length === 0) return [];
    return [{ id: 'separator-lines', separator: true, heading: msg.linesHeading }, ...lines];
  }

  function wireEntries(busId: string, end: BusEnd): CanvasMenuEntry[] {
    const pinned = !!sceneOf(busId)?.pins.some((pin) => pin.for === end.for);
    const node = workflow.nodes.find((candidate) => candidate.id === end.nodeId);
    const removeWire = () => {
      const id = end.key.slice(end.kind.length + 1);
      const ask = getBehaviorSettings().confirmDelete && node;
      const port = { line: end.line, node: node ? nodeCanvasLabel(node) : end.nodeId };
      if (ask && !window.confirm(msg.confirmRemoveWire(port))) return;
      fd.workflow.removeEdge(id);
    };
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
        : []),
      end.kind === 'tap'
        ? {
            id: 'remove-wire',
            icon: 'mdi:trash-can-outline',
            label: msg.removeWire,
            danger: true,
            run: removeWire
          }
        : {
            id: 'remove-line',
            icon: 'mdi:trash-can-outline',
            label: msg.removeFromBus,
            danger: true,
            run: () => removeLine(busId, end.line)
          }
    ];
  }

  /** Whose wire a menu is for: `title → Send email`. */
  function wireTitle(end: BusEnd): string {
    if (end.kind !== 'tap') return end.line;
    const node = workflow.nodes.find((candidate) => candidate.id === end.nodeId);
    return `${end.line} → ${node ? nodeCanvasLabel(node) : end.nodeId}.${extractPortId(end.for)}`;
  }

  function entries(busId: string): CanvasMenuEntry[] {
    const pinned = !!sceneOf(busId)?.pins.length;
    return [
      {
        id: 'rename',
        icon: 'mdi:pencil-outline',
        label: msg.rename,
        run: () => void (renaming = { id: busId, value: sceneOf(busId)?.label ?? '' })
      },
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

  function submitName(): void {
    if (!renaming || !renaming.value.trim()) return;
    fd.workflow.renameBus({ busId: renaming.id, label: renaming.value });
    renaming = null;
  }

  /** Captured before the canvas's own shortcuts, which act on Esc, Delete and undo. */
  function onkeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const undo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z';
    if (press?.drag) {
      if (event.key === 'Escape' || undo) release();
    } else {
      const bus = sceneOf(selected);
      const here = target === document.body || !!flow.domNode?.contains(target);
      if (!bus || !here || target.closest('input, textarea, [contenteditable], [role="menu"]')) {
        return;
      }
      if (event.key === 'Escape') selected = null;
      else if (event.key === 'Delete' || event.key === 'Backspace') remove(bus.id);
      else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
        const box = target.getBoundingClientRect();
        openMenu(bus.id, box.left, box.bottom);
      } else return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  // A press on the empty canvas lets go of the bus, as it does of a card.
  $effect(() => {
    const canvas = flow.domNode;
    if (!canvas) return;
    const onclick = (event: MouseEvent) => {
      if ((event.target as Element).classList.contains('svelte-flow__pane')) selected = null;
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

  $effect(() => {
    if (editable) return;
    release();
    selected = null;
    menu = null;
    renaming = null;
    wireMenu = null;
  });
</script>

<svelte:window
  {onpointermove}
  {onpointerup}
  onpointercancel={release}
  onpointerdowncapture={(event) => {
    // A second finger calls a drag off: two fingers zoom.
    if (press && event.pointerId !== press.pointerId) release();
  }}
  oncontextmenucapture={release}
  onblur={release}
  onkeydowncapture={onkeydown}
/>

{#each scenes as scene (scene.id)}
  <BusDrawing
    {scene}
    nodes={workflow.nodes}
    edit={editable
      ? {
          selected: selected === scene.id,
          name: renaming?.id === scene.id ? renaming.value : null,
          onpress: (event, grab, pressed) => onpress(event, scene.id, grab, pressed),
          onmenu: (event, grab) => {
            if (grab.kind === 'pin') openWire(scene.id, grab.for, event.clientX, event.clientY);
            else openMenu(scene.id, event.clientX, event.clientY);
          },
          onunpin: (port) => unpin(scene.id, port),
          onname: (value) => (renaming = { id: scene.id, value }),
          onsubmit: submitName,
          oncancel: () => (renaming = null)
        }
      : undefined}
    offer={connect?.offerFor(scene.id)}
    onlines={connectable ? (nodeId, x, y) => connect?.openLines(scene.id, nodeId, x, y) : undefined}
  />
{/each}

<BusConnect bind:this={connect} {workflow} {connectable} />

{#if wireMenu}
  {@const busId = wireMenu.busId}
  {@const end = sceneOf(busId)?.ends.find((candidate) => candidate.key === wireMenu?.key)}
  {#if end}
    <CanvasContextMenu
      title={wireTitle(end)}
      entries={wireEntries(busId, end)}
      x={wireMenu.x}
      y={wireMenu.y}
      onselect={(entry) => {
        wireMenu = null;
        if ('run' in entry) (entry.run as () => void)();
      }}
      onclose={() => (wireMenu = null)}
    />
  {/if}
{/if}

{#if menu}
  {@const busId = menu.id}
  <CanvasContextMenu
    entries={entries(busId)}
    x={menu.x}
    y={menu.y}
    onselect={(entry) => {
      menu = null;
      if ('run' in entry) (entry.run as () => void)();
    }}
    onclose={() => (menu = null)}
  />
{/if}
