<!--
  @component
  Connecting to a bus. An output dropped on it starts a line, an input dropped
  on it asks which line to take, and a card that takes dynamic inputs has a plug
  to drag there. Clicking the port (or the plug) and then the bus does the same.
  It also shows a plugged card's list of lines.

  A real port under or near the pointer always wins over the bus. It draws the
  plugs; the buses are `BusLayer`'s, which asks `offerFor` how to light them.
  Render it inside `<SvelteFlow>`.

  **Use it for** nothing by itself; `BusLayer` renders one.
  **Not for** wiring port to port (the canvas does that) or reshaping a bus.
-->

<script lang="ts">
  import Icon from '@iconify/svelte';
  import { useStore, useSvelteFlow, ViewportPortal, type OnConnectEnd } from '@xyflow/svelte';
  import { focusCanvas, isCanvasKey } from '../helpers/busDom.js';
  import { m } from '../messages/index.js';
  import { showInfo, showSuccess } from '../services/toastService.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { getBehaviorSettings } from '../stores/settingsStore.svelte.js';
  import type { BusPoint, Workflow, WorkflowNode } from '../types/index.js';
  import { checkLine, checkPlug, checkTake } from '../utils/bus/edits.js';
  import { busLines, busNear, plugOffers, plugReport } from '../utils/bus/offers.js';
  import { busPorts, edgeBus, isCableEdge, isPlugged, readBuses } from '../utils/bus/read.js';
  import { plugPoint } from '../utils/bus/scene.js';
  import { buildHandleId, extractPortId } from '../utils/handleIds.js';
  import { isTriggerEventInput } from '../utils/reservedPorts.js';
  import { nodeCanvasLabel } from '../utils/workflowInterface.js';
  import CanvasContextMenu, { runEntry, type CanvasMenuEntry } from './CanvasContextMenu.svelte';
  import IconButton from './primitives/IconButton.svelte';

  interface Props {
    workflow: Workflow;
    /** Whether things can be connected to a bus. */
    connectable: boolean;
    /** Say what happened to a screen reader, where no toast does. */
    say: (text: string) => void;
  }

  const { workflow, connectable, say }: Props = $props();

  const fd = getInstance();
  const flow = useStore();
  const { screenToFlowPosition } = useSvelteFlow();
  const msg = $derived(m().bus);

  /** Screen px within which a drop or a click is on a bus. */
  const REACH = 26;
  /** Screen px a press on a plug must travel to be a drag. */
  const DRAG_FROM = 4;

  /** A port a wire comes from. */
  interface From {
    nodeId: string;
    type: 'source' | 'target';
    id?: string | null;
  }

  /** A plug in hand: pressed, being dragged, or waiting for a click on the bus. */
  let plugHeld = $state.raw<{
    nodeId: string;
    press: { id: number; x: number; y: number; dragged: boolean } | null;
  } | null>(null);
  /** Where the pointer is while something is in hand. */
  let pointer = $state.raw<{ x: number; y: number } | null>(null);
  /**
   * The open menu: which line an input takes, the lines of a plugged node, or
   * which bus a plug goes to when there are several.
   */
  let menu = $state.raw<
    | ({ nodeId: string; x: number; y: number } & (
        | { kind: 'take'; busId: string; portId: string }
        | { kind: 'list'; busId: string }
        | { kind: 'pick' }
      ))
    | null
  >(null);

  const buses = $derived(readBuses(workflow));
  const nodeOf = (id: string) => workflow.nodes.find((node) => node.id === id);

  /** The port in hand: dragged out of, or clicked. */
  const port = $derived<From | null>(
    !connectable
      ? null
      : flow.connection.inProgress
        ? flow.connection.fromHandle
        : flow.clickConnectStartHandle
  );

  /** Whether the buses can take what is in hand: not a control output or a trigger input. */
  const welcome = $derived.by(() => {
    if (plugHeld) return true;
    const portId = extractPortId(port?.id ?? undefined);
    const node = port && nodeOf(port.nodeId);
    if (!port || !portId || !node || buses.size === 0) return false;
    if (port.type === 'target') return !isTriggerEventInput(node, portId);
    const [busId] = buses.keys();
    return !checkLine(workflow, { busId, nodeId: node.id, portId });
  });

  /** The bus under a screen point, unless a card, a panel or anything else is there. */
  function busAt(x: number, y: number): ReturnType<typeof busNear> {
    const root = flow.domNode;
    if (!root) return null;
    const under = (root.getRootNode() as Document).elementFromPoint?.(x, y);
    if (!under || !root.contains(under) || !under.closest('.svelte-flow__pane')) return null;
    if (under.closest('.svelte-flow__node')) return null;
    const at = screenToFlowPosition({ x, y }, { snapToGrid: false });
    return busNear(workflow, [at.x, at.y], REACH / flow.viewport.zoom);
  }

  const near = $derived(
    pointer && welcome && !flow.connection.toHandle ? busAt(pointer.x, pointer.y) : null
  );

  /** How `BusLayer` lights a bus: not at all, as able to take it, or with the spot it would land. */
  export function offerFor(busId: string): { at: BusPoint | null } | null {
    return welcome ? { at: near?.busId === busId ? near.at : null } : null;
  }

  /** Whether a port or a plug is in hand, so a press on the bus is its landing. */
  export function holding(): boolean {
    return !!port || !!plugHeld;
  }

  /** The menu opens with the focus on the canvas behind it, and gives it back there. */
  function keyboardToCanvas(): void {
    if (!flow.domNode?.contains(document.activeElement)) focusCanvas(flow.domNode);
  }

  /** An output or an input was put on a bus. */
  export function land(
    busId: string,
    nodeId: string,
    type: 'source' | 'target',
    portId: string,
    x: number,
    y: number
  ): void {
    const node = nodeOf(nodeId);
    if (!node) return;
    if (type === 'target') {
      if (isTriggerEventInput(node, portId)) return void showInfo(msg.eventInput);
      keyboardToCanvas();
      menu = { kind: 'take', busId, nodeId: node.id, portId, x, y };
      return;
    }
    const put = { busId, nodeId: node.id, portId };
    if (checkLine(workflow, put) === 'control-output') {
      return void showInfo({ title: msg.dataOnly, body: msg.dataOnlyBody });
    }
    const added = fd.workflow.addBusLine(put);
    const lines = Object.entries(
      readBuses(fd.workflow.current ?? workflow).get(busId)?.lines ?? {}
    );
    const from = buildHandleId(node.id, 'output', portId);
    const line = lines.find(([, line]) => line.from === from)?.[0];
    if (!line) return;
    if (added) showSuccess({ title: msg.lineOn({ line }), body: msg.lineOnBody });
    else showInfo(msg.lineAlready({ line }));
  }

  function drop(busId: string, from: From, x: number, y: number): void {
    const portId = extractPortId(from.id ?? undefined);
    if (portId) land(busId, from.nodeId, from.type, portId, x, y);
  }

  export function plug(busId: string, nodeId: string): void {
    const before = fd.workflow.current;
    if (!before || checkPlug(before, { busId, nodeId })) return;
    const changed = fd.workflow.plugBus({ busId, nodeId });
    const after = fd.workflow.current ?? before;
    if (!changed) {
      const empty = busLines(after, busId).length === 0;
      const left = plugOffers(after, busId, nodeId).others.length;
      return void showInfo({
        title: msg.nothingToPlug,
        body: empty ? `${msg.noLines} ${msg.noLinesHint}` : left ? msg.allLoop : msg.allTaken
      });
    }
    const { plugged, loops, config } = plugReport(before, after, busId, nodeId);
    const body = [
      ...(loops.length ? [msg.leftOut({ lines: loops.join(', ') })] : []),
      ...config.map((change) => msg.configSet(change))
    ].join(' ');
    showSuccess({ title: msg.pluggedIn({ count: plugged }), ...(body && { body }) });
  }

  /** A connection was dragged and let go (xyflow's `onconnectend`). */
  export const connectEnd: OnConnectEnd = (event, state) => {
    const from = state.fromHandle;
    // A handle under or near the pointer wins, whether it takes the wire or not.
    if (!connectable || !from || state.toHandle) return;
    const point = 'changedTouches' in event ? event.changedTouches[0] : event;
    const bus = busAt(point.clientX, point.clientY);
    if (bus) drop(bus.busId, from, point.clientX, point.clientY);
  };

  /** The lines of a plugged node, at a screen point. */
  export function openLines(busId: string, nodeId: string, x: number, y: number): void {
    keyboardToCanvas();
    menu = { kind: 'list', busId, nodeId, x, y };
  }

  // Click to connect: the port or the plug first, then the bus. Captured, so that
  // the canvas does not also act on the click.
  $effect(() => {
    const root = flow.domNode;
    if (!root || !connectable) return;
    const onclick = (event: MouseEvent) => {
      const from = flow.clickConnectStartHandle;
      const held = plugHeld && !plugHeld.press ? plugHeld.nodeId : null;
      const target = event.target as Element;
      // Without a bus, click to connect stays the canvas's own.
      if (buses.size === 0 || (!from && !held) || target.closest('.fd-bus-plug')) return;
      const bus = busAt(event.clientX, event.clientY);
      if (held) plugHeld = null;
      if (!bus) {
        // A click on the canvas or a card puts the port down too; a button or the minimap,
        // and another port, do not.
        if (target.closest('.svelte-flow__pane') && !target.closest('.svelte-flow__handle')) {
          flow.clickConnectStartHandle = null;
        }
        return;
      }
      event.stopPropagation();
      if (held) return plug(bus.busId, held);
      flow.clickConnectStartHandle = null;
      if (from) drop(bus.busId, from, event.clientX, event.clientY);
    };
    root.addEventListener('click', onclick, true);
    return () => root.removeEventListener('click', onclick, true);
  });

  function onplugdown(event: PointerEvent, nodeId: string): void {
    if (!event.isPrimary || event.button !== 0) return;
    // No pan, no card drag and no text selection starts here.
    event.preventDefault();
    event.stopPropagation();
    // A field being typed in commits first: an open config form would otherwise
    // write its old value over the inputs the plug adds.
    (document.activeElement as HTMLElement | null)?.blur();
    const { pointerId: id, clientX: x, clientY: y } = event;
    flow.clickConnectStartHandle = null;
    plugHeld = { nodeId, press: { id, x, y, dragged: false } };
    pointer = { x, y };
  }

  function onpointermove(event: PointerEvent): void {
    if (!holding()) return;
    pointer = { x: event.clientX, y: event.clientY };
    const press = plugHeld?.press;
    if (!plugHeld || !press || press.dragged || press.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_FROM) {
      plugHeld = { ...plugHeld, press: { ...press, dragged: true } };
    }
  }

  function onpointerup(event: PointerEvent): void {
    const held = plugHeld;
    if (!held?.press || held.press.id !== event.pointerId) return;
    // A press without a drag waits for the click on the bus.
    if (!held.press.dragged) {
      plugHeld = { ...held, press: null };
      return;
    }
    plugHeld = null;
    const bus = busAt(event.clientX, event.clientY);
    if (bus) plug(bus.busId, held.nodeId);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !holding() || buses.size === 0) return;
    if (!isCanvasKey(event.target, flow.domNode)) return;
    plugHeld = null;
    flow.clickConnectStartHandle = null;
    event.stopPropagation();
  }

  $effect(() => {
    if (connectable) return;
    plugHeld = null;
    menu = null;
  });

  /** xyflow's view of a node. Reading `flow.nodes` follows moves and measuring. */
  function placed(node: WorkflowNode): BusPoint | null {
    void flow.nodes;
    const internal = flow.nodeLookup.get(node.id);
    const height = internal?.measured.height;
    if (!internal || !height) return null;
    const { x, y } = internal.internals.positionAbsolute;
    return plugPoint(x, y, height);
  }

  /**
   * The cards that can be plugged in and are not yet, with their names. Of the
   * workflow alone, so a drag works out nothing but where each grip is.
   */
  const pluggable = $derived.by(() => {
    if (!connectable || buses.size === 0) return [];
    const [busId] = buses.keys();
    const plugged = new Set(
      [...buses.values()].flatMap((bus) => bus.plugs.map((plug) => plug.node))
    );
    return workflow.nodes
      .filter((node) => !plugged.has(node.id) && !checkPlug(workflow, { busId, nodeId: node.id }))
      .map((node) => ({ node, label: labelOf(node) }));
  });

  /** The wire from a dragged plug to the pointer, in flow coordinates. */
  const tether = $derived.by(() => {
    const node = plugHeld?.press?.dragged ? nodeOf(plugHeld.nodeId) : undefined;
    const from = node && placed(node);
    if (!from || !pointer) return null;
    const to = screenToFlowPosition(pointer, { snapToGrid: false });
    return `M ${from.join()} L ${to.x},${to.y}`;
  });

  /** Node names as the cards say them, with the id where two say the same. */
  function labelOf(node: WorkflowNode): string {
    const label = nodeCanvasLabel(node);
    const twice = workflow.nodes.some(
      (other) => other.id !== node.id && nodeCanvasLabel(other) === label
    );
    return twice ? `${label} (${node.id})` : label;
  }

  function portName(nodeId: string, portId: string): string {
    const node = nodeOf(nodeId);
    const found = node && busPorts(node, 'input').find((candidate) => candidate.id === portId);
    return found?.name || portId;
  }

  function takeEntries(busId: string, nodeId: string, portId: string): CanvasMenuEntry[] {
    const node = nodeOf(nodeId);
    const input = node && busPorts(node, 'input').find((candidate) => candidate.id === portId);
    if (!input) return [];
    const handle = `${nodeId}-input-${portId}`;
    const entry = ({ line, source, dataType }: ReturnType<typeof busLines>[number]) => {
      const refusal = checkTake(workflow, { busId, line, nodeId, portId });
      const taken = workflow.edges.some((edge) => {
        const on = edge.targetHandle === handle && edgeBus(edge, buses);
        return on && on.bus === busId && on.line === line;
      });
      const from = msg.from({ node: labelOf(source) });
      return {
        fits: fd.portCompatibility.areDataTypesCompatible(dataType, input.dataType),
        entry: {
          id: `line-${line}`,
          label: line,
          hint:
            refusal === 'loop'
              ? msg.wouldLoop({ node: labelOf(source) })
              : taken
                ? `${from} · ${msg.takenHere}`
                : from,
          disabled: !!refusal || taken,
          run: () => {
            if (!fd.workflow.takeBusLine({ busId, line, nodeId, portId })) return;
            say(msg.saidTaken({ node: node ? labelOf(node) : nodeId, line }));
          }
        }
      };
    };
    const lines = busLines(workflow, busId).map(entry);
    if (lines.length === 0) {
      const none = { id: 'none', label: msg.noLines, hint: msg.noLinesHint, disabled: true };
      return [{ ...none, run: () => {} }];
    }
    const group = (fits: boolean, heading: string): CanvasMenuEntry[] => {
      const found = lines.filter((line) => line.fits === fits);
      if (found.length === 0) return [];
      return [
        { id: `group-${fits}`, separator: true, heading },
        ...found.map(({ entry }) => ({ ...entry, dimmed: !fits }))
      ];
    };
    return [
      ...group(true, m().connectTo.groupCompatible),
      ...group(false, m().connectTo.groupOther)
    ];
  }

  function unplug(busId: string, nodeId: string, line?: string): void {
    const node = nodeOf(nodeId);
    if (!node) return;
    const ask = !line && getBehaviorSettings().confirmDelete;
    if (ask && !window.confirm(msg.confirmUnplug({ node: labelOf(node) }))) return;
    if (!fd.workflow.unplugBus({ busId, nodeId, ...(line && { lines: [line] }) })) return;
    const said = { node: labelOf(node) };
    say(line ? msg.saidLeftOut({ ...said, line }) : msg.saidUnplugged(said));
  }

  /** The wires of a node's cable become plain wires; the node keeps its inputs. */
  function takeOff(busId: string, nodeId: string): void {
    const bus = buses.get(busId);
    if (!bus) return;
    const edgeIds = workflow.edges
      .filter(
        (edge) =>
          edge.target === nodeId &&
          edgeBus(edge, buses)?.bus === busId &&
          isCableEdge(edge, bus, workflow.nodes)
      )
      .map((edge) => edge.id);
    if (!fd.workflow.takeWiresOffBus({ edgeIds })) return;
    say(msg.saidTakenOff({ count: edgeIds.length }));
  }

  function add(busId: string, nodeId: string, line: string): void {
    const node = nodeOf(nodeId);
    if (!node || !fd.workflow.plugBus({ busId, nodeId, lines: [line] })) return;
    say(msg.saidTaken({ node: labelOf(node), line }));
  }

  function listEntries(busId: string, nodeId: string): CanvasMenuEntry[] {
    const { taken, others } = plugOffers(workflow, busId, nodeId);
    const pins = buses.get(busId)?.pins ?? [];
    return [
      ...taken.map(({ line, source }) => ({
        id: `line-${line}`,
        label: line,
        hint: msg.from({ node: labelOf(source) }),
        action: msg.leaveOut,
        run: () => unplug(busId, nodeId, line)
      })),
      ...(others.length ? [{ id: 'separator-others', separator: true as const }] : []),
      ...others.map(({ line, source, loops }) => ({
        id: `line-${line}`,
        label: line,
        hint: loops
          ? msg.wouldLoop({ node: labelOf(source) })
          : msg.from({ node: labelOf(source) }),
        action: msg.add,
        disabled: loops,
        dimmed: true,
        run: () => add(busId, nodeId, line)
      })),
      { id: 'separator-unplug', separator: true },
      ...(pins.some((pin) => pin.for === nodeId)
        ? [
            {
              id: 'unpin',
              icon: 'mdi:pin-off-outline',
              label: msg.unpin,
              run: () => {
                const left = pins.filter((pin) => pin.for !== nodeId);
                if (fd.workflow.reshapeBus({ busId, pins: left })) say(msg.saidUnpinned);
              }
            }
          ]
        : []),
      ...(taken.length
        ? [
            {
              id: 'take-off',
              icon: 'mdi:call-split',
              label: msg.takeOff,
              run: () => takeOff(busId, nodeId)
            }
          ]
        : []),
      {
        id: 'unplug',
        icon: 'mdi:power-plug-off-outline',
        label: msg.unplug,
        danger: true,
        run: () => unplug(busId, nodeId)
      }
    ];
  }

  function pickEntries(nodeId: string): CanvasMenuEntry[] {
    return [...buses]
      .filter(([busId]) => !checkPlug(workflow, { busId, nodeId }))
      .map(([busId, bus]) => ({
        id: `bus-${busId}`,
        label: bus.label || msg.unnamed,
        run: () => plug(busId, nodeId)
      }));
  }

  /** The title and entries of the open menu, while what it is about is there. */
  const shown = $derived.by((): { title: string; entries: CanvasMenuEntry[] } | null => {
    const node = menu && nodeOf(menu.nodeId);
    if (!menu || !node) return null;
    if (menu.kind === 'take') {
      const title = msg.takeTitle({ port: portName(node.id, menu.portId) });
      return { title, entries: takeEntries(menu.busId, node.id, menu.portId) };
    }
    if (menu.kind === 'pick') {
      return { title: msg.whichBus({ node: labelOf(node) }), entries: pickEntries(node.id) };
    }
    const plugged = buses.get(menu.busId);
    if (!plugged || !isPlugged(plugged, node.id)) return null;
    const title = msg.listTitle({ node: labelOf(node) });
    return { title, entries: listEntries(menu.busId, node.id) };
  });
</script>

<svelte:window
  {onpointermove}
  {onpointerup}
  onpointercancel={() => (plugHeld = null)}
  onblur={() => (plugHeld = null)}
  onkeydowncapture={onkeydown}
  ontouchmove={(event) => {
    const touch = event.touches[0];
    if (touch && port) pointer = { x: touch.clientX, y: touch.clientY };
  }}
/>

<ViewportPortal target="front">
  {#if tether}
    <svg class="fd-bus-tether" aria-hidden="true">
      <path d={tether} />
    </svg>
  {/if}
  {#each pluggable as { node, label } (node.id)}
    {@const at = placed(node)}
    {#if at}
      <div
        class="fd-bus-plug nodrag nopan"
        class:fd-bus-plug--held={plugHeld?.nodeId === node.id}
        style:left="{at[0]}px"
        style:top="{at[1]}px"
      >
        <IconButton
          size="sm"
          tabindex={-1}
          variant="secondary"
          ariaLabel={msg.plugLabel({ node: label })}
          title={msg.plugTip}
          active={plugHeld?.nodeId === node.id}
          data-testid="bus-plug-grip"
          data-node={node.id}
          onpointerdown={(event) => onplugdown(event, node.id)}
          onclick={(event) => {
            // Not a pointer (a screen reader, say): there is nothing to drag.
            if (event.detail !== 0) return;
            const [busId] = buses.keys();
            if (buses.size === 1) return plug(busId, node.id);
            const box = (event.currentTarget as Element).getBoundingClientRect();
            keyboardToCanvas();
            menu = { kind: 'pick', nodeId: node.id, x: box.left, y: box.bottom };
          }}
        >
          <Icon icon="mdi:power-plug-outline" aria-hidden="true" />
        </IconButton>
      </div>
    {/if}
  {/each}
</ViewportPortal>

{#if menu && shown}
  {#key menu}
    <CanvasContextMenu
      {...shown}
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

<style>
  .fd-bus-plug {
    position: absolute;
    /* Over a selected card, which xyflow raises by 1000. */
    z-index: 1001;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    touch-action: none;
  }

  .fd-bus-plug :global(.flowdrop-ui-icon-button) {
    cursor: grab;
    border-color: var(--fd-bus-outline);
  }

  .fd-bus-plug--held :global(.flowdrop-ui-icon-button) {
    border-color: var(--fd-ring);
    color: var(--fd-ring);
  }

  .fd-bus-tether {
    position: absolute;
    top: 0;
    left: 0;
    width: 1px;
    height: 1px;
    overflow: visible;
    pointer-events: none;
    fill: none;
    stroke: var(--fd-ring);
    stroke-width: 3px;
    stroke-dasharray: 6 4;
  }

  :global([data-fd-zoom='glyph']) .fd-bus-plug,
  :global([data-fd-zoom='map']) .fd-bus-plug {
    visibility: hidden;
  }
</style>
