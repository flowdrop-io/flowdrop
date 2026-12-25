/**
 * The edits of a workflow that involve a drawn bus. Each is one user action:
 * `(workflow, args) => workflow`, returning the workflow itself when there is
 * nothing to do (or the edit is refused). The `check…` functions say why.
 *
 * @module utils/bus/edits
 */

import { v4 as uuidv4 } from 'uuid';
import type {
  BusPoint,
  DynamicPort,
  Workflow,
  WorkflowBusPin,
  WorkflowEdge,
  WorkflowNode
} from '../../types/index.js';
import { applyConnectionStyling } from '../edgeStyling.js';
import { buildHandleId } from '../handleIds.js';
import type { PortMapping } from '../nodeSwap.js';
import { isTriggerEventInput } from '../reservedPorts.js';
import { closesLoop } from './loop.js';
import { busInputName, busLineName } from './names.js';
import { nearestOnPath, tidyPath } from './path.js';
import {
  busAttachments,
  busPorts,
  dynamicInputs,
  edgeBus,
  isBusPath,
  feedsDynamicInput,
  isCableEdge,
  isPin,
  outputNode,
  readBus,
  readBuses,
  storedBuses,
  storedLines,
  storedList,
  type ReadBus
} from './read.js';
import { reconcileBuses } from './reconcile.js';
import { patchBus, putBus } from './write.js';

/** Why something cannot go on, or come off, a bus. */
export type BusRefusal =
  | 'unknown-bus'
  | 'unknown-line'
  | 'unknown-port'
  | 'control-output'
  | 'event-input'
  | 'loop'
  | 'no-dynamic-inputs';

/** Data types that carry control rather than data. */
const CONTROL_TYPES = new Set(['trigger', 'tool']);

function find(workflow: Workflow, id: string): { stored: unknown; bus: ReadBus } | null {
  const buses = storedBuses(workflow);
  if (!Object.hasOwn(buses, id)) return null;
  const bus = readBus(buses[id]);
  return bus && { stored: buses[id], bus };
}

function findNode(workflow: Workflow, nodeId: string): WorkflowNode | undefined {
  return workflow.nodes.find((node) => node.id === nodeId);
}

function outputPort(node: WorkflowNode | undefined, handle: string) {
  if (!node?.data?.metadata) return undefined;
  return busPorts(node, 'output').find(
    (port) => buildHandleId(node.id, 'output', port.id) === handle
  );
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Stored pins, the readable ones moved onto the path and kept only for wires
 * that are drawn. An entry that cannot be read stays as it is.
 */
function placedPins(
  workflow: Workflow,
  id: string,
  bus: ReadBus,
  pins: readonly unknown[]
): unknown[] {
  const attached = new Set(busAttachments(workflow, id, bus).map((item) => item.for));
  return pins.flatMap((pin) => {
    if (!isPin(pin)) return [pin];
    return attached.has(pin.for) ? [{ ...pin, at: nearestOnPath(bus.path, pin.at).at }] : [];
  });
}

export function addBus(
  workflow: Workflow,
  args: { busId: string; label: string; path: BusPoint[] }
): Workflow {
  const path = tidyPath(args.path);
  // Ids are config keys: a dot is refused there, a number would make PHP save the
  // map as a list, and `__proto__` would be lost.
  if (
    !/^[A-Za-z][A-Za-z0-9_]*$/.test(args.busId) ||
    Object.hasOwn(storedBuses(workflow), args.busId)
  ) {
    return workflow;
  }
  if (!isBusPath(path)) return workflow;
  return putBus(workflow, args.busId, { label: args.label, path });
}

/** Change the path, the pins or both; pins stay on the path. */
export function reshapeBus(
  workflow: Workflow,
  args: { busId: string; path?: BusPoint[]; pins?: WorkflowBusPin[] }
): Workflow {
  const found = find(workflow, args.busId);
  if (!found) return workflow;
  const path = args.path ? tidyPath(args.path) : found.bus.path;
  if (!isBusPath(path)) return workflow;
  const next = { ...found.bus, path };
  const stored = storedList(found.stored, 'pins');
  const given = args.pins && [...args.pins, ...stored.filter((pin) => !isPin(pin))];
  const pins = placedPins(workflow, args.busId, next, given ?? stored);
  if (same(path, found.bus.path) && same(pins, stored)) return workflow;
  return putBus(workflow, args.busId, patchBus(found.stored, { path, pins }));
}

export function renameBus(workflow: Workflow, args: { busId: string; label: string }): Workflow {
  const found = find(workflow, args.busId);
  const label = args.label.trim();
  if (!found || !label || label === found.bus.label) return workflow;
  return putBus(workflow, args.busId, patchBus(found.stored, { label }));
}

/** The edge without what says it runs through a bus. */
function plain(edge: WorkflowEdge): WorkflowEdge {
  const data = { ...edge.data };
  delete data.bus;
  delete data.line;
  delete data.cable;
  const next: WorkflowEdge = { ...edge, data };
  if (Object.keys(data).length === 0) delete next.data;
  return next;
}

/** The edge with its own wire to a bus. */
function onBus(edge: WorkflowEdge, data: { bus: string; line: string }): WorkflowEdge {
  return { ...edge, data: { ...plain(edge).data, ...data } };
}

/** Remove the drawing. Its edges stay, as plain wires. */
export function removeBus(workflow: Workflow, args: { busId: string }): Workflow {
  if (!Object.hasOwn(storedBuses(workflow), args.busId)) return workflow;
  const named = (edge: WorkflowEdge) => edge.data?.bus === args.busId;
  const edges = workflow.edges.some(named)
    ? workflow.edges.map((edge) => (named(edge) ? plain(edge) : edge))
    : workflow.edges;
  return putBus({ ...workflow, edges }, args.busId, undefined);
}

export function checkLine(
  workflow: Workflow,
  args: { busId: string; nodeId: string; portId: string }
): BusRefusal | null {
  if (!find(workflow, args.busId)) return 'unknown-bus';
  const port = outputPort(
    findNode(workflow, args.nodeId),
    buildHandleId(args.nodeId, 'output', args.portId)
  );
  if (!port) return 'unknown-port';
  return CONTROL_TYPES.has(port.dataType) ? 'control-output' : null;
}

/** Start a line from an output. No edge is made until something takes it. */
export function addBusLine(
  workflow: Workflow,
  args: { busId: string; nodeId: string; portId: string }
): Workflow {
  const found = find(workflow, args.busId);
  if (!found || checkLine(workflow, args)) return workflow;
  const handle = buildHandleId(args.nodeId, 'output', args.portId);
  if (Object.values(found.bus.lines).includes(handle)) return workflow;
  const stored = storedLines(found.stored);
  const name = busLineName(args.portId, Object.keys(stored));
  const lines = { ...stored, [name]: handle };
  return putBus(workflow, args.busId, patchBus(found.stored, { lines }));
}

export function checkTake(
  workflow: Workflow,
  args: { busId: string; line: string; nodeId: string; portId: string }
): BusRefusal | null {
  const found = find(workflow, args.busId);
  if (!found) return 'unknown-bus';
  if (!Object.hasOwn(found.bus.lines, args.line)) return 'unknown-line';
  const handle = found.bus.lines[args.line];
  const source = outputNode(workflow.nodes, handle);
  const target = findNode(workflow, args.nodeId);
  if (!source || !outputPort(source, handle) || !target?.data?.metadata) return 'unknown-port';
  if (!busPorts(target, 'input').some((port) => port.id === args.portId)) return 'unknown-port';
  if (isTriggerEventInput(target, args.portId)) return 'event-input';
  const targetHandle = buildHandleId(target.id, 'input', args.portId);
  return closesLoop(workflow.edges, source.id, target.id, targetHandle) ? 'loop' : null;
}

function busEdge(
  source: WorkflowNode,
  sourceHandle: string,
  target: WorkflowNode,
  targetHandle: string,
  data: { bus: string; line: string; cable?: true }
): WorkflowEdge {
  const edge: WorkflowEdge = {
    id: uuidv4(),
    source: source.id,
    target: target.id,
    sourceHandle,
    targetHandle,
    data
  };
  applyConnectionStyling(edge, source, target);
  return edge;
}

/**
 * Take a line into an input. It adds a wire and removes none, as a plain
 * connection does; a plain wire from the same output just joins the bus.
 */
export function takeBusLine(
  workflow: Workflow,
  args: { busId: string; line: string; nodeId: string; portId: string }
): Workflow {
  const found = find(workflow, args.busId);
  if (!found || checkTake(workflow, args)) return workflow;
  const sourceHandle = found.bus.lines[args.line];
  const source = outputNode(workflow.nodes, sourceHandle);
  const target = findNode(workflow, args.nodeId);
  if (!source || !target) return workflow;
  const targetHandle = buildHandleId(target.id, 'input', args.portId);
  const buses = readBuses(workflow);
  const into = workflow.edges.filter((edge) => edge.targetHandle === targetHandle);
  const taken = into.some((edge) => {
    const on = edgeBus(edge, buses);
    return on?.bus === args.busId && on.line === args.line;
  });
  if (taken) return workflow;

  const data = { bus: args.busId, line: args.line };
  const wire = into.find((edge) => edge.sourceHandle === sourceHandle);
  const edges = wire
    ? workflow.edges.map((edge) => (edge === wire ? onBus(edge, data) : edge))
    : [...workflow.edges, busEdge(source, sourceHandle, target, targetHandle, data)];
  return reconcileBuses({ ...workflow, edges });
}

/** The two ports of an existing wire, or why it cannot go on a bus. */
function wirePorts(workflow: Workflow, edge: WorkflowEdge | undefined) {
  const handle = edge?.sourceHandle ?? '';
  const output = outputPort(outputNode(workflow.nodes, handle), handle);
  const target = edge && findNode(workflow, edge.target);
  const input =
    target?.data?.metadata &&
    busPorts(target, 'input').find(
      (port) => buildHandleId(target.id, 'input', port.id) === edge?.targetHandle
    );
  if (!output || !target || !input) return 'unknown-port';
  if (CONTROL_TYPES.has(output.dataType)) return 'control-output';
  if (isTriggerEventInput(target, input.id)) return 'event-input';
  return { handle, portId: output.id };
}

export function checkPutWire(
  workflow: Workflow,
  args: { busId: string; edgeId: string }
): BusRefusal | null {
  if (!find(workflow, args.busId)) return 'unknown-bus';
  const ports = wirePorts(
    workflow,
    workflow.edges.find((edge) => edge.id === args.edgeId)
  );
  return typeof ports === 'string' ? ports : null;
}

/**
 * Put wires that are there already on a bus. They stay the same edges between
 * the same ports and only get the bus and the line, which is started if the
 * output has none. A wire that is on a bus already, and one that cannot go on,
 * is left as it is.
 */
export function putWiresOnBus(
  workflow: Workflow,
  args: { busId: string; edgeIds: string[] }
): Workflow {
  const found = find(workflow, args.busId);
  if (!found) return workflow;
  const buses = readBuses(workflow);
  const wanted = new Set(args.edgeIds);
  const lines = { ...storedLines(found.stored) };
  const names = new Map(Object.entries(found.bus.lines).map(([name, handle]) => [handle, name]));
  let changed = false;
  let started = false;
  const edges = workflow.edges.map((edge) => {
    const ports = wanted.has(edge.id) ? wirePorts(workflow, edge) : null;
    if (!ports || typeof ports === 'string' || edgeBus(edge, buses)) return edge;
    let line = names.get(ports.handle);
    if (!line) {
      line = busLineName(ports.portId, Object.keys(lines));
      lines[line] = ports.handle;
      names.set(ports.handle, line);
      started = true;
    }
    changed = true;
    return onBus(edge, { bus: args.busId, line });
  });
  if (!changed) return workflow;
  const next = { ...workflow, edges };
  return reconcileBuses(
    started ? putBus(next, args.busId, patchBus(found.stored, { lines })) : next
  );
}

/** Make wires on a bus plain wires again. Their lines stay on the bus. */
export function takeWiresOffBus(workflow: Workflow, args: { edgeIds: string[] }): Workflow {
  const buses = readBuses(workflow);
  const wanted = new Set(args.edgeIds);
  const off = (edge: WorkflowEdge) => wanted.has(edge.id) && edgeBus(edge, buses) !== null;
  if (!workflow.edges.some(off)) return workflow;
  const edges = workflow.edges.map((edge) => (off(edge) ? plain(edge) : edge));
  return reconcileBuses({ ...workflow, edges });
}

/**
 * Whether an input is still exactly what {@link plugBus} writes for a line: its
 * members, the line as label, and a name made from the line. Anything else was
 * made or changed by hand.
 */
function madeFor(port: DynamicPort, line: string): boolean {
  const base = busInputName(line);
  return (
    Object.keys(port).sort().join() === 'dataType,label,name' &&
    port.label === line &&
    (port.name === base ||
      (port.name.startsWith(`${base}_`) && /^\d+$/.test(port.name.slice(base.length + 1))))
  );
}

/** Remove edges, and the inputs {@link plugBus} made that only those cable edges fed. */
function dropCables(
  workflow: Workflow,
  removed: ReadonlySet<WorkflowEdge>,
  cables: readonly WorkflowEdge[]
): Workflow {
  if (removed.size === 0) return workflow;
  const edges = workflow.edges.filter((edge) => !removed.has(edge));
  const stillFed = new Set(edges.map((edge) => edge.targetHandle));
  const nodes = workflow.nodes.map((node) => {
    const inputs = dynamicInputs(node);
    const kept = inputs.filter((port) => {
      const handle = buildHandleId(node.id, 'input', port.name);
      const fed = cables.filter((edge) => edge.targetHandle === handle);
      return stillFed.has(handle) || !fed.some((edge) => madeFor(port, String(edge.data?.line)));
    });
    if (kept.length === inputs.length) return node;
    const config = { ...node.data.config, dynamicInputs: kept };
    return { ...node, data: { ...node.data, config } };
  });
  return { ...workflow, nodes, edges };
}

/** Take a line off the bus, along with its wires. */
export function removeBusLine(workflow: Workflow, args: { busId: string; line: string }): Workflow {
  const found = find(workflow, args.busId);
  if (!found || !Object.hasOwn(found.bus.lines, args.line)) return workflow;
  const buses = new Map([[args.busId, found.bus]]);
  const own = workflow.edges.filter((edge) => edgeBus(edge, buses)?.line === args.line);
  const cables = own.filter((edge) => isCableEdge(edge, found.bus, workflow.nodes));
  const lines = { ...storedLines(found.stored) };
  delete lines[args.line];
  const next = dropCables(workflow, new Set(own), cables);
  return reconcileBuses(putBus(next, args.busId, patchBus(found.stored, { lines })));
}

export function checkPlug(
  workflow: Workflow,
  args: { busId: string; nodeId: string }
): BusRefusal | null {
  if (!find(workflow, args.busId)) return 'unknown-bus';
  const node = findNode(workflow, args.nodeId);
  return node?.data?.metadata?.configSchema?.properties?.dynamicInputs ? null : 'no-dynamic-inputs';
}

/**
 * Plug the bus into a node that takes dynamic inputs: one input per line. A
 * plain wire from a line's source into a dynamic input joins the bus, and an
 * unfed input made for the line earlier is wired again, before a new one is made.
 * Without `lines` every line goes in. Lines that would loop, and lines a dynamic
 * input of the node takes already, are left out. The node's first plug, on any
 * bus, also applies its type's `extensions.bus.config`.
 */
export function plugBus(
  workflow: Workflow,
  args: { busId: string; nodeId: string; lines?: string[] }
): Workflow {
  const found = find(workflow, args.busId);
  const node = findNode(workflow, args.nodeId);
  if (!found || !node || checkPlug(workflow, args)) return workflow;
  const { bus, stored } = found;
  const metadata = node.data.metadata;
  const first = !bus.plugs.includes(node.id);
  // The type's config is for the node, so a second bus does not apply it again.
  const plugged = [...readBuses(workflow).values()].some((other) => other.plugs.includes(node.id));
  const buses = new Map([[args.busId, bus]]);
  // Lines a dynamic input of the node takes already, through the cable or by its own wire.
  const fed = new Set(
    workflow.edges
      .filter((edge) => edge.target === node.id && feedsDynamicInput(edge, workflow.nodes))
      .flatMap((edge) => edgeBus(edge, buses)?.line ?? [])
  );

  const inputs = [...dynamicInputs(node)];
  // Every port of the node, and its config properties, which win over a port of the same name.
  const taken = [
    ...[...busPorts(node, 'input'), ...busPorts(node, 'output')].map((port) => port.id),
    ...Object.keys(metadata.configSchema?.properties ?? {})
  ];
  const config = { ...node.data.config, ...(plugged ? {} : metadata.extensions?.bus?.config) };
  const target: WorkflowNode = { ...node, data: { ...node.data, config } };
  // Edges of this bus whose input is gone, for instance renamed. A new input takes
  // such an edge over, so the line never ends up with two.
  const ports = new Set(
    busPorts(node, 'input').map((port) => buildHandleId(node.id, 'input', port.id))
  );
  const lost = workflow.edges.filter(
    (edge) => edge.target === node.id && !ports.has(edge.targetHandle ?? '')
  );
  /** What replaces a lost edge; null drops a second one of the same line. */
  const replaced = new Map<WorkflowEdge, WorkflowEdge | null>();
  const added: WorkflowEdge[] = [];
  const handleOf = (port: DynamicPort) => buildHandleId(node.id, 'input', port.name);
  const unfed = (port: DynamicPort) =>
    !workflow.edges.some((edge) => edge.targetHandle === handleOf(port));
  const wired = new Set(dynamicInputs(node).map(handleOf));
  const everyBus = readBuses(workflow);
  for (const line of args.lines ?? Object.keys(bus.lines)) {
    if (!Object.hasOwn(bus.lines, line) || fed.has(line)) continue;
    const handle = bus.lines[line];
    const source = outputNode(workflow.nodes, handle);
    const port = outputPort(source, handle);
    if (!source || !port) continue;
    const data = { bus: args.busId, line, cable: true as const };
    const wire = workflow.edges.find(
      (edge) =>
        edge.sourceHandle === handle &&
        wired.has(edge.targetHandle ?? '') &&
        !edgeBus(edge, everyBus)
    );
    if (wire) {
      fed.add(line);
      replaced.set(wire, { ...wire, data: { ...wire.data, ...data } });
      continue;
    }
    const spareInput = dynamicInputs(node).find(
      (input) => input.dataType === port.dataType && madeFor(input, line) && unfed(input)
    );
    const name = spareInput?.name ?? busInputName(line, taken);
    const targetHandle = buildHandleId(node.id, 'input', name);
    if (closesLoop(workflow.edges, source.id, node.id, targetHandle)) continue;
    fed.add(line);
    if (!spareInput) {
      taken.push(name);
      inputs.push({ name, label: line, dataType: port.dataType });
    }
    const [edge, ...rest] = lost.filter((candidate) => edgeBus(candidate, buses)?.line === line);
    if (!edge) {
      added.push(busEdge(source, handle, target, targetHandle, data));
      continue;
    }
    replaced.set(edge, { ...edge, targetHandle, data: { ...edge.data, ...data } });
    for (const spare of rest) replaced.set(spare, null);
  }
  if (added.length === 0 && replaced.size === 0) return workflow;

  config.dynamicInputs = inputs;
  const next = {
    ...workflow,
    nodes: workflow.nodes.map((candidate) => (candidate === node ? target : candidate)),
    edges: [
      ...workflow.edges.flatMap((edge) => (replaced.has(edge) ? (replaced.get(edge) ?? []) : edge)),
      ...added
    ]
  };
  const plugs = first ? [...storedList(stored, 'plugs'), node.id] : storedList(stored, 'plugs');
  return putBus(next, args.busId, patchBus(stored, { plugs }));
}

/**
 * Pull lines out of a node's cable (all of them without `lines`): their edges
 * go, and the inputs made for them. The plug goes with the last line.
 */
export function unplugBus(
  workflow: Workflow,
  args: { busId: string; nodeId: string; lines?: string[] }
): Workflow {
  const found = find(workflow, args.busId);
  if (!found || !found.bus.plugs.includes(args.nodeId)) return workflow;
  const { bus, stored } = found;
  const buses = new Map([[args.busId, bus]]);
  const cables = workflow.edges.filter(
    (edge) =>
      edge.target === args.nodeId &&
      edgeBus(edge, buses) !== null &&
      isCableEdge(edge, bus, workflow.nodes)
  );
  const pulled = cables.filter(
    (edge) => !args.lines || args.lines.includes(edgeBus(edge, buses)?.line ?? '')
  );
  if (args.lines && pulled.length === 0) return workflow;
  let next = dropCables(workflow, new Set(pulled), pulled);
  if (pulled.length === cables.length) {
    const plugs = storedList(stored, 'plugs').filter((id) => id !== args.nodeId);
    next = putBus(next, args.busId, patchBus(stored, { plugs }));
  }
  return reconcileBuses(next);
}

/**
 * Lines, plugs and pins follow a swapped node, with the port mappings its edges
 * were rewritten with.
 */
export function followBusSwap(
  workflow: Workflow,
  args: { oldNodeId: string; newNodeId: string; portMappings: PortMapping[] }
): Workflow {
  const { oldNodeId, newNodeId } = args;
  const handles = new Map(
    args.portMappings.map((mapping) => [
      buildHandleId(oldNodeId, mapping.direction, mapping.oldPortId),
      buildHandleId(newNodeId, mapping.direction, mapping.newPortId)
    ])
  );
  const moved = (value: string) =>
    value === oldNodeId ? newNodeId : (handles.get(value) ?? value);
  const line = (value: unknown) =>
    typeof value === 'string' ? (handles.get(value) ?? value) : value;

  let result = workflow;
  for (const [id, stored] of Object.entries(storedBuses(workflow))) {
    if (!readBus(stored)) continue;
    const before = {
      lines: storedLines(stored),
      plugs: storedList(stored, 'plugs'),
      pins: storedList(stored, 'pins')
    };
    const after = {
      lines: Object.fromEntries(
        Object.entries(before.lines).map(([name, value]) => [name, line(value)])
      ),
      plugs: before.plugs.map((nodeId) => (nodeId === oldNodeId ? newNodeId : nodeId)),
      pins: before.pins.map((pin) => (isPin(pin) ? { ...pin, for: moved(pin.for) } : pin))
    };
    // Only what changed is written, so a member of another shape is left alone.
    const patch = Object.fromEntries(
      Object.entries(after).filter(
        ([member, value]) => !same(value, before[member as keyof typeof before])
      )
    );
    if (Object.keys(patch).length === 0) continue;
    result = putBus(result, id, patchBus(stored, patch));
  }
  return result;
}
