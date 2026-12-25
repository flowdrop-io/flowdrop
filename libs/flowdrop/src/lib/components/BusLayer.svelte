<!--
  @component
  The buses of a workflow (`metadata.buses`): each path as a wide band with its
  name, a short wire for every line source and tap, and one thick cable for a
  plugged-in node. The canvas hides the edges drawn this way (see
  `utils/bus/canvas.ts`).

  When editable, an end can be dragged to lengthen or shorten the bus, a straight
  piece to move it, and a wire's point to pin it (double-click unpins). A press
  selects the bus (Delete removes it, its wires stay); the name and a right-click
  open its menu. A drag is only shown until it ends, then saved as one edit.

  Paths and wires go in the viewport layer behind the nodes, the grips and points
  in the layer in front, so all of it pans and zooms with the canvas. Render it
  inside `<SvelteFlow>`.

  **Use it for** the canvas of a workflow with buses.
  **Not for** an ordinary wire (`FlowDropEdge`) or drawing a new bus (`BusPen`).
-->

<script lang="ts">
  import { useStore, useSvelteFlow } from '@xyflow/svelte';
  import { m } from '../messages/index.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { getBehaviorSettings } from '../stores/settingsStore.svelte.js';
  import type { BusPoint, Workflow } from '../types/index.js';
  import type { ContextMenuEntry } from '../editor/contextMenu.js';
  import { busDrag, type BusGrab, type BusShape } from '../utils/bus/gesture.js';
  import { busScenes } from '../utils/bus/scene.js';
  import BusDrawing, { type BusPressed } from './BusDrawing.svelte';
  import CanvasContextMenu from './CanvasContextMenu.svelte';

  interface Props {
    workflow: Workflow;
    /** Whether the buses can be selected and reshaped. */
    editable?: boolean;
  }

  const { workflow, editable = false }: Props = $props();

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

  function onpress(event: PointerEvent, busId: string, grab: BusGrab, pressed: BusPressed): void {
    const modified = event.shiftKey || event.ctrlKey || event.metaKey;
    // Shift and the like select areas, and the other buttons pan or open the menu.
    if (!event.isPrimary || event.button !== 0 || modified) return;
    // No pan and no text selection starts here.
    event.preventDefault();
    renaming = null;
    menu = null;
    const { pointerId, clientX: x, clientY: y } = event;
    press = { busId, grab, pressed, pointerId, x, y, from: at(event) };
  }

  function onpointermove(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    if (!press.drag) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= DRAG_FROM) return;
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
      else select(busId);
    } else if (shape) {
      // Pins follow a new path by themselves.
      fd.workflow.reshapeBus(
        grab.kind === 'pin' ? { busId, pins: shape.pins } : { busId, path: shape.path }
      );
    }
  }

  function unpin(busId: string, port?: string): void {
    const pins = sceneOf(busId)?.pins ?? [];
    fd.workflow.reshapeBus({ busId, pins: port ? pins.filter((pin) => pin.for !== port) : [] });
  }

  function remove(busId: string): void {
    const name = sceneOf(busId)?.label || msg.unnamed;
    if (getBehaviorSettings().confirmDelete && !window.confirm(msg.confirmDelete({ name }))) return;
    fd.workflow.removeBus({ busId });
    selected = null;
  }

  function entries(busId: string): ContextMenuEntry[] {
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
          onmenu: (event) => openMenu(scene.id, event.clientX, event.clientY),
          onunpin: (port) => unpin(scene.id, port),
          onname: (value) => (renaming = { id: scene.id, value }),
          onsubmit: submitName,
          oncancel: () => (renaming = null)
        }
      : undefined}
  />
{/each}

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
