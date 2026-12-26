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
import { busInputName, busLineName, isConfigKey } from './names.js';
import { nearestOnPath, tidyPath } from './path.js';
import {
  busAttachments,
  busPorts,
  dynamicInputs,
  edgeBus,
  edgeKey,
  isBusPath,
  feedsDynamicInput,
  isCableEdge,
  isPin,
  isPlugged,
  outputNode,
  readBus,
  readBuses,
  readLine,
  readPlug,
  storedBuses,
  storedLines,
  storedList,
  wireKey,
  type ReadBus
} from './read.js';
import { reconcileBuses } from './reconcile.js';
import { addPlugInputs, addWire, mapWires, patchBus, putBus } from './write.js';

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
  if (!isConfigKey(args.busId) || Object.hasOwn(storedBuses(workflow), args.busId)) {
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

/**
 * Take wires, by their keys, off every bus, or off every one but `except`. The
 * edges are not touched.
 */
function listNowhere(workflow: Workflow, keys: ReadonlySet<string>, except?: string): Workflow {
  let result = workflow;
  for (const [id, stored] of Object.entries(storedBuses(workflow))) {
    if (id === except || !readBus(stored)) continue;
    const next = mapWires(stored, (from, to) => (keys.has(wireKey(from, to)) ? null : to));
    if (next !== stored) result = putBus(result, id, next as Record<string, unknown>);
  }
  return result;
}

/** Remove the drawing. Its edges stay, as plain wires. */
export function removeBus(workflow: Workflow, args: { busId: string }): Workflow {
  if (!Object.hasOwn(storedBuses(workflow), args.busId)) return workflow;
  return putBus(workflow, args.busId, undefined);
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
  if (Object.values(found.bus.lines).some(({ from }) => from === handle)) return workflow;
  const stored = storedLines(found.stored);
  const name = busLineName(args.portId, Object.keys(stored));
  const lines = { ...stored, [name]: { from: handle } };
  return putBus(workflow, args.busId, patchBus(found.stored, { lines }));
}

export function checkTake(
  workflow: Workflow,
  args: { busId: string; line: string; nodeId: string; portId: string }
): BusRefusal | null {
  const found = find(workflow, args.busId);
  if (!found) return 'unknown-bus';
  if (!Object.hasOwn(found.bus.lines, args.line)) return 'unknown-line';
  const handle = found.bus.lines[args.line].from;
  const source = outputNode(workflow.nodes, handle);
  const target = findNode(workflow, args.nodeId);
  if (!source || !outputPort(source, handle) || !target?.data?.metadata) return 'unknown-port';
  if (!busPorts(target, 'input').some((port) => port.id === args.portId)) return 'unknown-port';
  if (isTriggerEventInput(target, args.portId)) return 'event-input';
  const targetHandle = buildHandleId(target.id, 'input', args.portId);
  return closesLoop(workflow.edges, source.id, target.id, targetHandle) ? 'loop' : null;
}

function newEdge(
  source: WorkflowNode,
  sourceHandle: string,
  target: WorkflowNode,
  targetHandle: string
): WorkflowEdge {
  const edge: WorkflowEdge = {
    id: uuidv4(),
    source: source.id,
    target: target.id,
    sourceHandle,
    targetHandle
  };
  applyConnectionStyling(edge, source, target);
  return edge;
}

/**
 * Take a line into an input. It adds a wire and removes none, as a plain
 * connection does; a wire from the same output that is there already joins the
 * bus, and leaves the one it was on.
 */
export function takeBusLine(
  workflow: Workflow,
  args: { busId: string; line: string; nodeId: string; portId: string }
): Workflow {
  const found = find(workflow, args.busId);
  if (!found || checkTake(workflow, args)) return workflow;
  const sourceHandle = found.bus.lines[args.line].from;
  const source = outputNode(workflow.nodes, sourceHandle);
  const target = findNode(workflow, args.nodeId);
  if (!source || !target) return workflow;
  const targetHandle = buildHandleId(target.id, 'input', args.portId);
  const key = wireKey(sourceHandle, targetHandle);
  const wire = workflow.edges.find((edge) => edgeKey(edge) === key);
  if (wire && edgeBus(wire, readBuses(workflow))?.bus === args.busId) return workflow;

  const edges = wire
    ? workflow.edges
    : [...workflow.edges, newEdge(source, sourceHandle, target, targetHandle)];
  const next = listNowhere({ ...workflow, edges }, new Set([key]));
  const { stored } = find(next, args.busId)!;
  return reconcileBuses(
    putBus(next, args.busId, addWire(stored, args.line, targetHandle)),
    workflow
  );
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
 * Put wires that are there already on a bus. The edges are not touched: the bus
 * lists them, under a line that is started if the output has none. A wire on
 * another bus leaves it. One that is on this bus, and one that cannot go on, is
 * left as it is.
 */
export function putWiresOnBus(
  workflow: Workflow,
  args: { busId: string; edgeIds: string[] }
): Workflow {
  const found = find(workflow, args.busId);
  if (!found) return workflow;
  const buses = readBuses(workflow);
  const wanted = new Set(args.edgeIds);
  const names = new Map(Object.entries(found.bus.lines).map(([name, { from }]) => [from, name]));
  const keys = new Set<string>();
  let entry = patchBus(found.stored, {});
  for (const edge of workflow.edges) {
    const key = edgeKey(edge);
    if (!wanted.has(edge.id) || key === null || edgeBus(edge, buses)?.bus === args.busId) continue;
    const ports = wirePorts(workflow, edge);
    if (typeof ports === 'string') continue;
    let line = names.get(ports.handle);
    if (!line) {
      const lines = storedLines(entry);
      line = busLineName(ports.portId, Object.keys(lines));
      entry = patchBus(entry, { lines: { ...lines, [line]: { from: ports.handle } } });
      names.set(ports.handle, line);
    }
    entry = addWire(entry, line, edge.targetHandle!);
    keys.add(key);
  }
  if (keys.size === 0) return workflow;
  return reconcileBuses(
    putBus(listNowhere(workflow, keys, args.busId), args.busId, entry),
    workflow
  );
}

/** Make wires on a bus plain wires again. Their lines stay on the bus. */
export function takeWiresOffBus(workflow: Workflow, args: { edgeIds: string[] }): Workflow {
  const wanted = new Set(args.edgeIds);
  const keys = new Set(
    workflow.edges.flatMap((edge) => (wanted.has(edge.id) ? (edgeKey(edge) ?? []) : []))
  );
  const next = listNowhere(workflow, keys);
  return next === workflow ? workflow : reconcileBuses(next, workflow);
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

/**
 * Remove cable edges, and the inputs {@link plugBus} made that only those fed.
 * `cables` holds the line of each.
 */
function dropCables(workflow: Workflow, cables: ReadonlyMap<WorkflowEdge, string>): Workflow {
  const edges = workflow.edges.filter((edge) => !cables.has(edge));
  const stillFed = new Set(edges.map((edge) => edge.targetHandle));
  const nodes = workflow.nodes.map((node) => {
    const inputs = dynamicInputs(node);
    const kept = inputs.filter((port) => {
      const handle = buildHandleId(node.id, 'input', port.name);
      const fed = [...cables].filter(([edge]) => edge.targetHandle === handle);
      return stillFed.has(handle) || !fed.some(([, line]) => madeFor(port, line));
    });
    if (kept.length === inputs.length) return node;
    const config = { ...node.data.config, dynamicInputs: kept };
    return { ...node, data: { ...node.data, config } };
  });
  return { ...workflow, nodes, edges };
}

/** The edges a bus has, each with its line. */
function busWires(workflow: Workflow, busId: string): Array<{ edge: WorkflowEdge; line: string }> {
  const buses = readBuses(workflow);
  return workflow.edges.flatMap((edge) => {
    const on = edgeBus(edge, buses);
    return on?.bus === busId ? [{ edge, line: on.line }] : [];
  });
}

/** Take a line off the bus. Its edges stay, as plain wires. */
export function removeBusLine(workflow: Workflow, args: { busId: string; line: string }): Workflow {
  const found = find(workflow, args.busId);
  if (!found || !Object.hasOwn(found.bus.lines, args.line)) return workflow;
  const own = busWires(workflow, args.busId).filter(({ line }) => line === args.line);
  const plain = takeWiresOffBus(workflow, { edgeIds: own.map(({ edge }) => edge.id) });
  const { stored } = find(plain, args.busId)!;
  const lines = { ...storedLines(stored) };
  delete lines[args.line];
  return reconcileBuses(putBus(plain, args.busId, patchBus(stored, { lines })), workflow);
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
  // The type's config is for the node, so a second bus does not apply it again.
  const buses = readBuses(workflow);
  const plugged = [...buses.values()].some((other) => isPlugged(other, node.id));
  const own = busWires(workflow, args.busId);
  // Lines a dynamic input of the node takes already, through the cable or by its own wire.
  const fed = new Set(
    own
      .filter(({ edge }) => edge.target === node.id && feedsDynamicInput(edge, workflow.nodes))
      .map(({ line }) => line)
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
  const lost = own.filter(
    ({ edge }) => edge.target === node.id && !ports.has(edge.targetHandle ?? '')
  );
  /** What replaces a lost edge; null drops a second one of the same line. */
  const replaced = new Map<WorkflowEdge, WorkflowEdge | null>();
  const added: WorkflowEdge[] = [];
  /** The input each line goes into, for the cable. */
  const cable: Record<string, string> = {};
  const handleOf = (port: DynamicPort) => buildHandleId(node.id, 'input', port.name);
  const unfed = (port: DynamicPort) =>
    !workflow.edges.some((edge) => edge.targetHandle === handleOf(port));
  const wired = new Set(dynamicInputs(node).map(handleOf));
  for (const line of args.lines ?? Object.keys(bus.lines)) {
    if (!Object.hasOwn(bus.lines, line) || fed.has(line)) continue;
    const handle = bus.lines[line].from;
    const source = outputNode(workflow.nodes, handle);
    const port = outputPort(source, handle);
    if (!source || !port) continue;
    const wire = workflow.edges.find(
      (edge) =>
        edge.sourceHandle === handle && wired.has(edge.targetHandle ?? '') && !edgeBus(edge, buses)
    );
    if (wire) {
      fed.add(line);
      cable[line] = wire.targetHandle!;
      continue;
    }
    const spareInput = dynamicInputs(node).find(
      (input) => input.dataType === port.dataType && madeFor(input, line) && unfed(input)
    );
    const name = spareInput?.name ?? busInputName(line, taken);
    const targetHandle = buildHandleId(node.id, 'input', name);
    if (closesLoop(workflow.edges, source.id, node.id, targetHandle)) continue;
    fed.add(line);
    cable[line] = targetHandle;
    if (!spareInput) {
      taken.push(name);
      inputs.push({ name, label: line, dataType: port.dataType });
    }
    const [first, ...rest] = lost.filter((candidate) => candidate.line === line);
    if (!first) {
      added.push(newEdge(source, handle, target, targetHandle));
      continue;
    }
    replaced.set(first.edge, { ...first.edge, targetHandle });
    for (const { edge } of rest) replaced.set(edge, null);
  }
  if (Object.keys(cable).length === 0) return workflow;

  config.dynamicInputs = inputs;
  const next = {
    ...workflow,
    nodes: workflow.nodes.map((candidate) => (candidate === node ? target : candidate)),
    edges:
      added.length === 0 && replaced.size === 0
        ? workflow.edges
        : [
            ...workflow.edges.flatMap((edge) =>
              replaced.has(edge) ? (replaced.get(edge) ?? []) : edge
            ),
            ...added
          ]
  };
  return reconcileBuses(putBus(next, args.busId, addPlugInputs(stored, node.id, cable)), workflow);
}

/** The edges of a node's cable, each with its line. */
function cableWires(workflow: Workflow, busId: string, nodeId: string) {
  const found = find(workflow, busId);
  if (!found || !isPlugged(found.bus, nodeId)) return [];
  return busWires(workflow, busId).filter(
    ({ edge }) => edge.target === nodeId && isCableEdge(edge, found.bus, workflow.nodes)
  );
}

/** Take a node's cable off the bus. Its edges stay, as plain wires, and so do its inputs. */
export function unplugBus(workflow: Workflow, args: { busId: string; nodeId: string }): Workflow {
  const own = cableWires(workflow, args.busId, args.nodeId);
  return takeWiresOffBus(workflow, { edgeIds: own.map(({ edge }) => edge.id) });
}

/**
 * Disconnect a plugged node from lines of its cable, as {@link plugBus} with
 * `lines` connects it: their edges go, and the inputs made for them. The plug
 * goes with the last line.
 */
export function leaveOutBusLines(
  workflow: Workflow,
  args: { busId: string; nodeId: string; lines: string[] }
): Workflow {
  const pulled = new Map(
    cableWires(workflow, args.busId, args.nodeId)
      .filter(({ line }) => args.lines.includes(line))
      .map(({ edge, line }) => [edge, line])
  );
  if (pulled.size === 0) return workflow;
  return reconcileBuses(dropCables(workflow, pulled), workflow);
}

/**
 * Lines, plugs and pins follow a swapped node, with the port mappings its edges
 * were rewritten with. `edgesBefore` are the edges from before that: a wire
 * into a dynamic input has no port mapping, so its new end is read off its edge.
 */
export function followBusSwap(
  workflow: Workflow,
  args: {
    oldNodeId: string;
    newNodeId: string;
    portMappings: PortMapping[];
    edgesBefore?: readonly WorkflowEdge[];
  }
): Workflow {
  const { oldNodeId, newNodeId } = args;
  const handles = new Map(
    args.portMappings.map((mapping) => [
      buildHandleId(oldNodeId, mapping.direction, mapping.oldPortId),
      buildHandleId(newNodeId, mapping.direction, mapping.newPortId)
    ])
  );
  const now = new Map(workflow.edges.map((edge) => [edge.id, edge]));
  const ends = new Map<string, string>();
  for (const edge of args.edgesBefore ?? []) {
    const key = edgeKey(edge);
    const end = now.get(edge.id)?.targetHandle;
    if (key === null || !end || end === edge.targetHandle) continue;
    ends.set(key, end);
    if (!handles.has(edge.targetHandle!)) handles.set(edge.targetHandle!, end);
  }
  const moved = (value: string) =>
    value === oldNodeId ? newNodeId : (handles.get(value) ?? value);

  let result = workflow;
  for (const [id, stored] of Object.entries(storedBuses(workflow))) {
    if (!readBus(stored)) continue;
    // The ends first, while the lines still say where each wire came from.
    const wired = mapWires(stored, (from, to) => ends.get(wireKey(from, to)) ?? moved(to));
    const before = {
      lines: storedLines(wired),
      plugs: storedList(wired, 'plugs'),
      pins: storedList(wired, 'pins')
    };
    const after = {
      lines: Object.fromEntries(
        Object.entries(before.lines).map(([name, entry]) => {
          const line = readLine(entry);
          return [name, line ? { ...(entry as object), from: moved(line.from) } : entry];
        })
      ),
      plugs: before.plugs.map((entry) =>
        readPlug(entry)?.node === oldNodeId ? { ...(entry as object), node: newNodeId } : entry
      ),
      pins: before.pins.map((pin) => (isPin(pin) ? { ...pin, for: moved(pin.for) } : pin))
    };
    // Only what changed is written, so a member of another shape is left alone.
    const patch = Object.fromEntries(
      Object.entries(after).filter(
        ([member, value]) => !same(value, before[member as keyof typeof before])
      )
    );
    if (wired === stored && Object.keys(patch).length === 0) continue;
    result = putBus(result, id, patchBus(wired, patch));
  }
  return result;
}
