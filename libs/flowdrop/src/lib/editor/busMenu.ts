/**
 * The bus entries of the port menu and the node menu: the keyboard's way of
 * dropping a port on a bus or plugging one into a node. Pure.
 *
 * @module editor/busMenu
 */

import type { CanvasMenuEntry } from '../components/CanvasContextMenu.svelte';
import { defaultMessages } from '../messages/defaults.js';
import type { Workflow } from '../types/index.js';
import { checkLine, checkPlug, checkPutWire, type BusRefusal } from '../utils/bus/edits.js';
import { isPlugged, readBuses, type ReadBus } from '../utils/bus/read.js';
import { buildHandleId } from '../utils/handleIds.js';
import { isTriggerEventInput } from '../utils/reservedPorts.js';
import type { PortTarget } from './interfaceMenu.js';

type BusMessages = typeof defaultMessages.bus;

export interface PortBusActions {
  /** Start a line from an output. */
  put(busId: string, target: PortTarget): void;
  /** Ask which line an input takes. */
  take(busId: string, target: PortTarget): void;
}

export interface NodeBusActions {
  plug(busId: string, nodeId: string): void;
  /** Open the lines of a plugged node. */
  lines(busId: string, nodeId: string): void;
}

/** Each bus with the words to tell it from the others: none when there is one. */
function named(buses: ReadonlyMap<string, ReadBus>, messages: BusMessages) {
  const several = buses.size > 1;
  return [...buses].map(([id, bus]) => ({
    id,
    bus,
    name: several ? bus.label || messages.unnamed : undefined
  }));
}

/** "Put on bus" for an output, "Take a line from bus" for an input. */
export function buildPortBusEntries(
  workflow: Workflow,
  target: PortTarget,
  actions: PortBusActions,
  messages: BusMessages = defaultMessages.bus
): CanvasMenuEntry[] {
  const node = workflow.nodes.find((candidate) => candidate.id === target.nodeId);
  if (!node) return [];
  return named(readBuses(workflow), messages).map(({ id, bus, name }): CanvasMenuEntry => {
    if (target.direction === 'input') {
      const refused = isTriggerEventInput(node, target.portId);
      return {
        id: `bus-take-${id}`,
        icon: 'mdi:call-split',
        label: messages.takeFromBus({ name }),
        hint: refused ? messages.eventInput : undefined,
        disabled: refused,
        run: () => actions.take(id, target)
      };
    }
    const handle = buildHandleId(node.id, 'output', target.portId);
    const reason =
      checkLine(workflow, { busId: id, nodeId: node.id, portId: target.portId }) ===
      'control-output'
        ? messages.dataOnly
        : Object.values(bus.lines).some(({ from }) => from === handle)
          ? messages.alreadyOn
          : undefined;
    return {
      id: `bus-put-${id}`,
      icon: 'mdi:call-merge',
      label: messages.putOnBus({ name }),
      hint: reason,
      disabled: !!reason,
      run: () => actions.put(id, target)
    };
  });
}

/**
 * "Put on bus" for one wire or several. A bus that none of them can go on is
 * listed with the reason; when only some cannot, it says how many stay.
 */
export function buildWireBusEntries(
  workflow: Workflow,
  edgeIds: string[],
  put: (busId: string, edgeIds: string[]) => void,
  messages: BusMessages = defaultMessages.bus
): CanvasMenuEntry[] {
  const reason = (refusal: BusRefusal) =>
    refusal === 'event-input'
      ? messages.eventInput
      : refusal === 'unknown-port'
        ? messages.portUnknown
        : messages.dataOnly;
  return named(readBuses(workflow), messages).flatMap(({ id, name }): CanvasMenuEntry[] => {
    const refused = edgeIds.flatMap(
      (edgeId) => checkPutWire(workflow, { busId: id, edgeId }) ?? []
    );
    const none = refused.length === edgeIds.length;
    // Only wires of nodes whose type is not known: there is nothing to say about them.
    if (none && refused.every((refusal) => refusal === 'unknown-port')) return [];
    // How many wires stay, for each reason.
    const stay = new Map<string, number>();
    for (const why of refused.map(reason)) stay.set(why, (stay.get(why) ?? 0) + 1);
    const hint = [...stay]
      .map(([why, count]) => (none ? why : messages.wiresStay({ count, why })))
      .join(' · ');
    return [
      {
        id: `bus-put-${id}`,
        icon: 'mdi:call-merge',
        label: messages.putOnBus({ name }),
        hint: hint || undefined,
        disabled: none,
        run: () => put(id, edgeIds)
      }
    ];
  });
}

/** "Plug into bus" for a node that can be, "Lines from bus" for a plugged one. */
export function buildNodeBusEntries(
  workflow: Workflow,
  nodeId: string,
  actions: NodeBusActions,
  messages: BusMessages = defaultMessages.bus
): CanvasMenuEntry[] {
  const buses = named(readBuses(workflow), messages);
  const plugged = buses.filter(({ bus }) => isPlugged(bus, nodeId));
  if (plugged.length > 0) {
    return plugged.map(({ id, name }) => ({
      id: `bus-lines-${id}`,
      icon: 'mdi:power-plug-outline',
      label: messages.linesFromBus({ name }),
      run: () => actions.lines(id, nodeId)
    }));
  }
  return buses
    .filter(({ id }) => !checkPlug(workflow, { busId: id, nodeId }))
    .map(({ id, name }) => ({
      id: `bus-plug-${id}`,
      icon: 'mdi:power-plug-outline',
      label: messages.plugInto({ name }),
      run: () => actions.plug(id, nodeId)
    }));
}
