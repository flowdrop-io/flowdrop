/**
 * Reading the drawn bus out of a workflow.
 *
 * Saved data may come from anywhere (an import, an agent, a PHP backend that
 * turns `{}` into `[]`), so everything here reads defensively and nothing here
 * changes the document.
 *
 * Edges are the truth: a bus lists the wires it draws, by their two ports, and
 * a wire it lists that is not there is not drawn. {@link edgeBus} says which
 * bus an edge is on.
 *
 * @module utils/bus/read
 */

import { ProximityConnectHelper } from '../../helpers/proximityConnect.js';
import type {
  BusPoint,
  DynamicPort,
  NodePort,
  Workflow,
  WorkflowBus,
  WorkflowBusLine,
  WorkflowBusPin,
  WorkflowBusPlug,
  WorkflowEdge,
  WorkflowNode
} from '../../types/index.js';
import { buildHandleId } from '../handleIds.js';

/** A readable bus with every member present. */
export type ReadBus = Required<Omit<WorkflowBus, 'lines'>> & {
  lines: Record<string, Required<WorkflowBusLine>>;
};

/** Something drawn with its own wire to a bus. */
export type BusAttachment =
  | { kind: 'line'; for: string; nodeId: string; line: string }
  | { kind: 'tap'; for: string; nodeId: string; line: string; edgeId: string }
  | { kind: 'plug'; for: string; nodeId: string };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPoint(value: unknown): value is BusPoint {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
}

/** Whether a value is a path: two points or more, each piece horizontal or vertical. */
export function isBusPath(value: unknown): value is BusPoint[] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.every(isPoint) &&
    value.every(
      (point, i) => i === 0 || point[0] === value[i - 1][0] || point[1] === value[i - 1][1]
    )
  );
}

export function isPin(value: unknown): value is WorkflowBusPin {
  return isRecord(value) && typeof value.for === 'string' && isPoint(value.at);
}

/** One line, or null when it cannot be read (it does not say where it comes from). */
export function readLine(value: unknown): Required<WorkflowBusLine> | null {
  if (!isRecord(value) || typeof value.from !== 'string') return null;
  const to = Array.isArray(value.to) ? value.to : [];
  return {
    from: value.from,
    to: [...new Set(to.filter((handle): handle is string => typeof handle === 'string'))]
  };
}

/** One plug, or null when it cannot be read. */
export function readPlug(value: unknown): WorkflowBusPlug | null {
  if (!isRecord(value) || typeof value.node !== 'string' || !isRecord(value.inputs)) return null;
  const inputs = Object.entries(value.inputs).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string'
  );
  return { node: value.node, inputs: Object.fromEntries(inputs) };
}

/** The plugs of a list, each node once. */
function readPlugs(value: unknown): WorkflowBusPlug[] {
  const plugs = new Map<string, WorkflowBusPlug>();
  for (const entry of Array.isArray(value) ? value : []) {
    const plug = readPlug(entry);
    if (!plug) continue;
    const inputs = { ...plugs.get(plug.node)?.inputs, ...plug.inputs };
    plugs.set(plug.node, { node: plug.node, inputs });
  }
  return [...plugs.values()];
}

/** One bus entry, or null when it cannot be read (no usable path). */
export function readBus(value: unknown): ReadBus | null {
  if (!isRecord(value) || !isBusPath(value.path)) return null;
  const lines = isRecord(value.lines) ? Object.entries(value.lines) : [];
  const readable = lines.flatMap(([name, entry]) => {
    const line = readLine(entry);
    return line ? [[name, line] as const] : [];
  });
  return {
    label: typeof value.label === 'string' ? value.label : '',
    path: value.path,
    lines: Object.fromEntries(readable),
    plugs: readPlugs(value.plugs),
    pins: Array.isArray(value.pins) ? value.pins.filter(isPin) : []
  };
}

/*
 * The stored members of one entry, unreadable parts included. An edit changes
 * these, not what {@link readBus} returns, so that data from a later version
 * survives it.
 */

/** The stored lines of a bus entry, by name. */
export function storedLines(entry: unknown): Record<string, unknown> {
  return isRecord(entry) && isRecord(entry.lines) ? entry.lines : {};
}

/** The stored `plugs` or `pins` of a bus entry. */
export function storedList(entry: unknown, member: 'plugs' | 'pins'): unknown[] {
  const value = isRecord(entry) ? entry[member] : undefined;
  return Array.isArray(value) ? value : [];
}

/** Whether something else than a map of buses is stored where the buses go. */
export function unreadableBuses(workflow: Workflow): boolean {
  const buses: unknown = workflow.metadata?.buses;
  // PHP saves an empty map as `[]`: that one is empty, not unreadable.
  const empty = Array.isArray(buses) && buses.length === 0;
  return buses !== undefined && buses !== null && !empty && !isRecord(buses);
}

/** The stored bus entries as they are, readable or not. */
export function storedBuses(workflow: Workflow): Record<string, unknown> {
  const buses: unknown = workflow.metadata?.buses;
  return isRecord(buses) ? buses : {};
}

/** The readable buses of a workflow, by id. */
export function readBuses(workflow: Workflow): Map<string, ReadBus> {
  const result = new Map<string, ReadBus>();
  for (const [id, value] of Object.entries(storedBuses(workflow))) {
    const bus = readBus(value);
    if (bus) result.set(id, bus);
  }
  return result;
}

/** What a wire is known by to a bus: the two ports it joins. */
export function wireKey(from: string, to: string): string {
  return `${from}\u0000${to}`;
}

/** The key of an edge, or null when it does not join two ports. */
export function edgeKey(edge: WorkflowEdge): string | null {
  return edge.sourceHandle && edge.targetHandle
    ? wireKey(edge.sourceHandle, edge.targetHandle)
    : null;
}

type OnBus = { bus: string; line: string };
const wireMaps = new WeakMap<ReadonlyMap<string, ReadBus>, ReadonlyMap<string, OnBus>>();

/**
 * Every wire the buses list. A wire is on one bus: when several list it, the
 * first by id has it, as the order of the map may change with a save.
 */
function wiresOf(buses: ReadonlyMap<string, ReadBus>): ReadonlyMap<string, OnBus> {
  const known = wireMaps.get(buses);
  if (known) return known;
  const wires = new Map<string, OnBus>();
  const add = (key: string, on: OnBus) => {
    if (!wires.has(key)) wires.set(key, on);
  };
  for (const id of [...buses.keys()].sort()) {
    const { lines, plugs } = buses.get(id)!;
    for (const line of Object.keys(lines).sort()) {
      const { from, to } = lines[line];
      for (const handle of to) add(wireKey(from, handle), { bus: id, line });
      for (const { inputs } of plugs) {
        if (Object.hasOwn(inputs, line)) add(wireKey(from, inputs[line]), { bus: id, line });
      }
    }
  }
  wireMaps.set(buses, wires);
  return wires;
}

/**
 * The bus and line an edge runs through, or null when it is a plain wire. Pass
 * every bus of the workflow: another one may have the wire. The map must not be
 * changed afterwards.
 */
export function edgeBus(edge: WorkflowEdge, buses: ReadonlyMap<string, ReadBus>): OnBus | null {
  const key = edgeKey(edge);
  const on = key === null ? undefined : wiresOf(buses).get(key);
  return on ? { ...on } : null;
}

/** Whether a node is plugged into a bus. */
export function isPlugged(bus: ReadBus, nodeId: string): boolean {
  return bus.plugs.some((plug) => plug.node === nodeId);
}

/** The ports of a node in one direction, dynamic ones and gateway branches included. */
export function busPorts(node: WorkflowNode, direction: 'input' | 'output'): NodePort[] {
  return ProximityConnectHelper.getAllPorts(node, direction);
}

/** The dynamic inputs a node's config declares. */
export function dynamicInputs(node: WorkflowNode): DynamicPort[] {
  const value = node.data?.config?.dynamicInputs;
  return Array.isArray(value) ? (value as DynamicPort[]) : [];
}

/**
 * The node an output handle belongs to. Matched against the node ids rather
 * than parsed, since port names may themselves contain `-output-`.
 */
export function outputNode(
  nodes: readonly WorkflowNode[],
  handleId: string
): WorkflowNode | undefined {
  let found: WorkflowNode | undefined;
  for (const node of nodes) {
    if (!handleId.startsWith(buildHandleId(node.id, 'output', ''))) continue;
    if (!found || node.id.length > found.id.length) found = node;
  }
  return found;
}

/**
 * Whether a bus has an edge in its target's cable: plugging in made it, and it
 * feeds one of the node's dynamic inputs. A wire that was connected by itself
 * has its own way to the bus.
 */
export function isCableEdge(
  edge: WorkflowEdge,
  bus: ReadBus,
  nodes: readonly WorkflowNode[]
): boolean {
  const plug = bus.plugs.find((candidate) => candidate.node === edge.target);
  if (!plug) return false;
  const inCable = Object.entries(plug.inputs).some(
    ([line, handle]) =>
      handle === edge.targetHandle &&
      Object.hasOwn(bus.lines, line) &&
      bus.lines[line].from === edge.sourceHandle
  );
  return inCable && feedsDynamicInput(edge, nodes);
}

/** Whether an edge ends at a dynamic input its target has. */
export function feedsDynamicInput(edge: WorkflowEdge, nodes: readonly WorkflowNode[]): boolean {
  const node = nodes.find((candidate) => candidate.id === edge.target);
  if (!node) return false;
  return dynamicInputs(node).some(
    (port) => buildHandleId(node.id, 'input', port.name) === edge.targetHandle
  );
}

/** Everything that has its own wire to the bus: line sources, taps and cables. */
export function busAttachments(workflow: Workflow, busId: string, bus: ReadBus): BusAttachment[] {
  const result: BusAttachment[] = [];
  for (const [line, { from }] of Object.entries(bus.lines)) {
    const node = outputNode(workflow.nodes, from);
    if (node) result.push({ kind: 'line', for: from, nodeId: node.id, line });
  }
  const buses = new Map(readBuses(workflow)).set(busId, bus);
  for (const edge of workflow.edges) {
    const on = edgeBus(edge, buses);
    if (on?.bus !== busId || isCableEdge(edge, bus, workflow.nodes)) continue;
    result.push({
      kind: 'tap',
      // edgeBus only takes an edge that has one.
      for: edge.targetHandle!,
      nodeId: edge.target,
      line: on.line,
      edgeId: edge.id
    });
  }
  for (const { node } of bus.plugs) result.push({ kind: 'plug', for: node, nodeId: node });
  return result;
}
