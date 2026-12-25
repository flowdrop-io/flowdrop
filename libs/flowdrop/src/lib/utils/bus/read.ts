/**
 * Reading the drawn bus out of a workflow.
 *
 * Saved data may come from anywhere (an import, an agent, a PHP backend that
 * turns `{}` into `[]`), so everything here reads defensively and nothing here
 * changes the document.
 *
 * Edges are the truth: an edge is on a bus only when {@link edgeBus} says so.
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
  WorkflowBusPin,
  WorkflowEdge,
  WorkflowNode
} from '../../types/index.js';
import { buildHandleId } from '../handleIds.js';

/** A readable bus with every member present. */
export type ReadBus = Required<WorkflowBus>;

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

/** One bus entry, or null when it cannot be read (no usable path). */
export function readBus(value: unknown): ReadBus | null {
  if (!isRecord(value) || !isBusPath(value.path)) return null;
  const lines = isRecord(value.lines) ? Object.entries(value.lines) : [];
  return {
    label: typeof value.label === 'string' ? value.label : '',
    path: value.path,
    lines: Object.fromEntries(
      lines.filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    ),
    plugs: Array.isArray(value.plugs)
      ? [...new Set(value.plugs.filter((id): id is string => typeof id === 'string'))]
      : [],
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

/**
 * The bus and line an edge runs through, or null when it is a plain wire: it
 * names a readable bus and one of its lines, starts at that line's source and
 * ends at an input.
 */
export function edgeBus(
  edge: WorkflowEdge,
  buses: ReadonlyMap<string, ReadBus>
): { bus: string; line: string } | null {
  const id: unknown = edge.data?.bus;
  const line: unknown = edge.data?.line;
  if (typeof id !== 'string' || typeof line !== 'string' || !edge.targetHandle) return null;
  const bus = buses.get(id);
  if (!bus || !Object.hasOwn(bus.lines, line) || bus.lines[line] !== edge.sourceHandle) return null;
  return { bus: id, line };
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
 * Whether an edge of a bus is part of its target's cable: plugging in made it,
 * the target is plugged in and the edge feeds one of its dynamic inputs. A wire
 * that was connected by itself has its own way to the bus.
 */
export function isCableEdge(
  edge: WorkflowEdge,
  bus: ReadBus,
  nodes: readonly WorkflowNode[]
): boolean {
  return (
    edge.data?.cable === true && bus.plugs.includes(edge.target) && feedsDynamicInput(edge, nodes)
  );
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
  for (const [line, handle] of Object.entries(bus.lines)) {
    const node = outputNode(workflow.nodes, handle);
    if (node) result.push({ kind: 'line', for: handle, nodeId: node.id, line });
  }
  const buses = new Map([[busId, bus]]);
  for (const edge of workflow.edges) {
    const on = edgeBus(edge, buses);
    if (!on || isCableEdge(edge, bus, workflow.nodes)) continue;
    result.push({
      kind: 'tap',
      // edgeBus only takes an edge that has one.
      for: edge.targetHandle!,
      nodeId: edge.target,
      line: on.line,
      edgeId: edge.id
    });
  }
  for (const nodeId of bus.plugs) result.push({ kind: 'plug', for: nodeId, nodeId });
  return result;
}
