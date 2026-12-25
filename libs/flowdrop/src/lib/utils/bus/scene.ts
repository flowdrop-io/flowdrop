/**
 * What the canvas draws for each bus, and where its wires start.
 *
 * {@link busScenes} follows from the workflow alone. {@link busGeometry} adds
 * what the canvas has measured, as plain data: while it stays equal, the
 * routes stay as they are.
 *
 * @module utils/bus/scene
 */

import type { BusPoint, Workflow, WorkflowEdge, WorkflowNode } from '../../types/index.js';
import { extractPortId } from '../handleIds.js';
import { plugOffers } from './offers.js';
import { busAttachments, edgeBus, isCableEdge, readBuses, type ReadBus } from './read.js';
import type { BusEndpoint, BusObstacle } from './route.js';

/** One thing with its own wire to a bus. */
export interface BusEnd {
  /** Unique within its bus. */
  key: string;
  kind: 'line' | 'tap' | 'plug';
  nodeId: string;
  /** The wire's edge, for a tap. */
  edgeId?: string;
  /** The port's handle; for a cable, the node. A pin names the same. */
  for: string;
  /** The line's name; empty for a cable. */
  line: string;
  /** The edges this wire stands for. It is hot when one of them is. */
  edges: Array<{ source: string; target: string }>;
  /** The lines this wire stands for. */
  lines: string[];
  /** Lines in a cable. */
  count: number;
  /** Lines of the bus that a cable does not carry and could take. */
  spare: number;
}

export interface BusScene {
  id: string;
  label: string;
  path: BusPoint[];
  pins: ReadBus['pins'];
  ends: BusEnd[];
}

/** A card as the canvas shows it now: handle centres in flow coordinates. */
export interface BusCard {
  x: number;
  y: number;
  width: number;
  height: number;
  inputs: ReadonlyArray<{ id: string; at: BusPoint }>;
  outputs: ReadonlyArray<{ id: string; at: BusPoint }>;
}

/** Where a cable enters its node: on the left edge, this far down the header. */
const PLUG_TOP = 20;

/** The point on a card's left edge where a cable enters. */
export function plugPoint(x: number, y: number, height: number): BusPoint {
  return [x, y + Math.min(PLUG_TOP, height / 2)];
}

export function busScenes(workflow: Workflow): BusScene[] {
  const buses = readBuses(workflow);
  return [...buses].map(([id, bus]) => {
    const only = new Map([[id, bus]]);
    const wired = workflow.edges.flatMap((edge) => {
      const on = edgeBus(edge, only);
      return on ? [{ edge, line: on.line }] : [];
    });
    const pair = ({ source, target }: WorkflowEdge) => ({ source, target });
    const ends = busAttachments(workflow, id, bus).map((end): BusEnd => {
      const carried = wired.filter(({ edge, line }) => {
        if (end.kind === 'line') return line === end.line;
        if (end.kind === 'tap') return edge.id === end.edgeId;
        return edge.target === end.nodeId && isCableEdge(edge, bus, workflow.nodes);
      });
      const lines =
        end.kind === 'plug' ? [...new Set(carried.map(({ line }) => line))] : [end.line];
      return {
        key: `${end.kind}:${end.kind === 'tap' ? end.edgeId : end.kind === 'line' ? end.line : end.for}`,
        kind: end.kind,
        nodeId: end.nodeId,
        ...(end.kind === 'tap' && { edgeId: end.edgeId }),
        for: end.for,
        line: end.kind === 'plug' ? '' : end.line,
        edges: carried.map(({ edge }) => pair(edge)),
        lines,
        count: end.kind === 'plug' ? lines.length : 0,
        // Only what could still be added: a line that would loop is not on offer.
        spare:
          end.kind === 'plug'
            ? plugOffers(workflow, id, end.nodeId).others.filter((other) => !other.loops).length
            : 0
      };
    });
    return { id, label: bus.label, path: bus.path, pins: bus.pins, ends };
  });
}

/** Whether the line name is worth saying beside the port it is taken at. */
export function showsLineName(end: BusEnd): boolean {
  return end.kind === 'tap' && extractPortId(end.for) !== end.line;
}

export interface BusGeometry {
  path: BusPoint[];
  ends: BusEndpoint[];
  obstacles: BusObstacle[];
}

/**
 * The input of `routeBus` for one bus. A card with a wire to this bus is taken
 * where the canvas shows it (`card`), so its wires follow a drag. Every other
 * card only counts as something to go round, at its stored position (`size`
 * gives its measured size), so dragging it changes nothing here.
 */
export function busGeometry(
  scene: BusScene,
  nodes: readonly WorkflowNode[],
  card: (nodeId: string) => BusCard | undefined,
  size: (nodeId: string) => { width: number; height: number } | undefined
): BusGeometry {
  const live = new Map<string, BusCard>();
  for (const { nodeId } of scene.ends) {
    const found = live.has(nodeId) ? undefined : card(nodeId);
    if (found) live.set(nodeId, found);
  }

  const ends = scene.ends.flatMap((end): BusEndpoint[] => {
    const at = live.get(end.nodeId);
    if (!at) return [];
    const port: BusPoint | undefined =
      end.kind === 'plug'
        ? plugPoint(at.x, at.y, at.height)
        : (end.kind === 'line' ? at.outputs : at.inputs).find((handle) => handle.id === end.for)
            ?.at;
    if (!port) return [];
    const pin = scene.pins.find((candidate) => candidate.for === end.for)?.at;
    return [
      {
        key: end.key,
        nodeId: end.nodeId,
        port,
        direction: end.kind === 'line' ? 'output' : 'input',
        lines: end.lines,
        ...(end.kind === 'plug' && { cable: true }),
        ...(pin && { pin })
      }
    ];
  });

  const obstacles = nodes.flatMap((node): BusObstacle[] => {
    const attached = live.get(node.id);
    const measured = attached ?? size(node.id);
    if (!measured) return [];
    const { x, y } = attached ?? node.position;
    return [{ nodeId: node.id, x, y, width: measured.width, height: measured.height }];
  });

  return { path: scene.path, ends, obstacles };
}

/**
 * Where the name of a bus goes: the middle of its longest stretch without a
 * joint, a level one preferred.
 */
export function labelSpot(path: readonly BusPoint[], joints: readonly BusPoint[] = []): BusPoint {
  let best = 0;
  let spot: BusPoint = path[0];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const [axis, across] = a[1] === b[1] ? [0, 1] : [1, 0];
    const on = joints
      .filter((joint) => joint[across] === a[across])
      .map((joint) => joint[axis])
      .filter((at) => at > Math.min(a[axis], b[axis]) && at < Math.max(a[axis], b[axis]));
    const stops = [a[axis], ...on, b[axis]].sort((x, y) => x - y);
    for (let k = 1; k < stops.length; k++) {
      const length = stops[k] - stops[k - 1];
      // A name is wider than tall, so a level piece holds it three times better.
      const room = axis === 0 ? length * 3 : length;
      if (room > best) {
        best = room;
        spot = [a[0], a[1]];
        spot[axis] = (stops[k] + stops[k - 1]) / 2;
      }
    }
  }
  return spot;
}
