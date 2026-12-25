/**
 * What the canvas offers when something is connected to a bus: which lines an
 * input or a plugged node can take, who takes each line, and what plugging a
 * node in changed. Read only; the edits are in `edits.ts`.
 *
 * @module utils/bus/offers
 */

import type { BusPoint, Workflow, WorkflowNode } from '../../types/index.js';
import { buildHandleId, extractPortId } from '../handleIds.js';
import { closesLoop } from './loop.js';
import { busInputName } from './names.js';
import { nearestOnPath } from './path.js';
import {
  busPorts,
  edgeBus,
  feedsDynamicInput,
  isCableEdge,
  outputNode,
  readBuses
} from './read.js';

/** A line of a bus and where it comes from. */
export interface BusLine {
  line: string;
  source: WorkflowNode;
  dataType: string;
}

/** The lines of a bus whose source is there, in the order they were put on. */
export function busLines(workflow: Workflow, busId: string): BusLine[] {
  const bus = readBuses(workflow).get(busId);
  return Object.entries(bus?.lines ?? {}).flatMap(([line, { from }]) => {
    const source = outputNode(workflow.nodes, from);
    const port =
      source?.data?.metadata &&
      busPorts(source, 'output').find(
        (candidate) => buildHandleId(source.id, 'output', candidate.id) === from
      );
    return source && port ? [{ line, source, dataType: port.dataType }] : [];
  });
}

/** Whether taking this line into the node would close a loop. */
export function lineLoops(workflow: Workflow, item: BusLine, nodeId: string): boolean {
  return closesLoop(
    workflow.edges,
    item.source.id,
    nodeId,
    buildHandleId(nodeId, 'input', busInputName(item.line))
  );
}

/**
 * A plugged node's view of its bus: the lines in its cable, and the ones it could
 * still take. A line that a dynamic input takes by its own wire is in neither.
 */
export function plugOffers(
  workflow: Workflow,
  busId: string,
  nodeId: string
): { taken: BusLine[]; others: Array<BusLine & { loops: boolean }> } {
  const buses = readBuses(workflow);
  const bus = buses.get(busId);
  const cable = new Set<string>();
  const fed = new Set<string>();
  for (const edge of workflow.edges) {
    const on = edge.target === nodeId && edgeBus(edge, buses);
    if (!bus || !on || on.bus !== busId) continue;
    if (isCableEdge(edge, bus, workflow.nodes)) cable.add(on.line);
    if (feedsDynamicInput(edge, workflow.nodes)) fed.add(on.line);
  }
  const lines = busLines(workflow, busId);
  return {
    taken: lines.filter((item) => cable.has(item.line)),
    others: lines
      .filter((item) => !fed.has(item.line))
      .map((item) => ({ ...item, loops: lineLoops(workflow, item, nodeId) }))
  };
}

/** The nodes that take each line of a bus, each once. */
export function lineTakers(workflow: Workflow, busId: string): Map<string, WorkflowNode[]> {
  const buses = readBuses(workflow);
  const result = new Map<string, WorkflowNode[]>(
    Object.keys(buses.get(busId)?.lines ?? {}).map((line) => [line, []])
  );
  for (const edge of workflow.edges) {
    const on = edgeBus(edge, buses);
    if (on?.bus !== busId) continue;
    const node = workflow.nodes.find((candidate) => candidate.id === edge.target);
    const takers = result.get(on.line);
    if (node && takers && !takers.includes(node)) takers.push(node);
  }
  return result;
}

/** What a line connects: the output it comes from and every input that takes it. */
export interface LineWires {
  line: string;
  source: WorkflowNode;
  port: string;
  targets: Array<{ node: WorkflowNode; port: string }>;
}

export function lineWires(workflow: Workflow, busId: string): LineWires[] {
  const buses = readBuses(workflow);
  // One pass over the nodes and one over the edges: this runs after every edit.
  const nodes = new Map(workflow.nodes.map((node) => [node.id, node]));
  const targets = new Map<string, LineWires['targets']>();
  for (const edge of workflow.edges) {
    const on = edgeBus(edge, buses);
    if (on?.bus !== busId) continue;
    const node = nodes.get(edge.target);
    if (!node) continue;
    const port = extractPortId(edge.targetHandle ?? undefined) ?? on.line;
    const taken = targets.get(on.line);
    if (taken) taken.push({ node, port });
    else targets.set(on.line, [{ node, port }]);
  }
  return busLines(workflow, busId).map(({ line, source }) => ({
    line,
    source,
    port: extractPortId(buses.get(busId)?.lines[line].from) ?? line,
    targets: targets.get(line) ?? []
  }));
}

/** What plugging a bus into a node did, from the workflow before and after. */
export function plugReport(
  before: Workflow,
  after: Workflow,
  busId: string,
  nodeId: string
): {
  /** Lines the cable carries now. */
  plugged: number;
  /** Lines not plugged in because they would loop. */
  loops: string[];
  /** Config the node type's first plug changed: its label and new value. */
  config: Array<{ label: string; value: string }>;
} {
  const was = before.nodes.find((node) => node.id === nodeId);
  const now = after.nodes.find((node) => node.id === nodeId);
  if (!was || !now) return { plugged: 0, loops: [], config: [] };
  const { taken, others } = plugOffers(after, busId, nodeId);
  const properties = now.data.metadata.configSchema?.properties ?? {};
  return {
    plugged: taken.length,
    loops: others.filter((item) => item.loops).map((item) => item.line),
    config: Object.keys(now.data.metadata.extensions?.bus?.config ?? {}).flatMap((key) => {
      const value: unknown = now.data.config?.[key];
      if (JSON.stringify(value) === JSON.stringify(was.data.config?.[key])) return [];
      return [
        {
          label: properties[key]?.title ?? key,
          value: typeof value === 'string' ? value : JSON.stringify(value)
        }
      ];
    })
  };
}

/** The bus nearest to a flow point, no further than `reach`, and where on it. */
export function busNear(
  workflow: Workflow,
  point: BusPoint,
  reach: number
): { busId: string; at: BusPoint } | null {
  let best: { busId: string; at: BusPoint } | null = null;
  let within = reach;
  for (const [busId, bus] of readBuses(workflow)) {
    const { at, distance } = nearestOnPath(bus.path, point);
    if (distance <= within) [best, within] = [{ busId, at }, distance];
  }
  return best;
}
