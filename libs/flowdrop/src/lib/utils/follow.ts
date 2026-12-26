/**
 * Following a line. A line is one output (a node's source handle): following it
 * lights every wire that leaves the output, plain or on a bus. Pure.
 *
 * @module utils/follow
 */

import type { Workflow } from '../types/index.js';
import { readBuses, type ReadBus } from './bus/read.js';
import { busScenes } from './bus/scene.js';

/** The wire pointed at: an edge of the canvas, or a wire drawn by a bus (`BusEnd.key`). */
export type FollowedWire = { edgeId: string } | { busId: string; key: string };

export interface Followed {
  /** The source handles of the followed lines. */
  outputs: ReadonlySet<string>;
  /** The edges that leave them. */
  edgeIds: ReadonlySet<string>;
}

/** The outputs a wire stands for: a cable stands for several. */
function outputsOf(workflow: Workflow, wire: FollowedWire): string[] {
  if ('edgeId' in wire) {
    const edge = workflow.edges.find((candidate) => candidate.id === wire.edgeId);
    return edge?.sourceHandle ? [edge.sourceHandle] : [];
  }
  const scene = busScenes(workflow).find((candidate) => candidate.id === wire.busId);
  const end = scene?.ends.find((candidate) => candidate.key === wire.key);
  const lines = readBuses(workflow).get(wire.busId)?.lines;
  return (end?.lines ?? []).flatMap((line) => lines?.[line]?.from ?? []);
}

/** What following a wire lights; null for a wire that is gone. */
export function followedLine(workflow: Workflow, wire: FollowedWire): Followed | null {
  const outputs = new Set(outputsOf(workflow, wire));
  if (outputs.size === 0) return null;
  const edgeIds = new Set(
    workflow.edges.filter((edge) => outputs.has(edge.sourceHandle ?? '')).map((edge) => edge.id)
  );
  return { outputs, edgeIds };
}

/** The lines of a bus that carry one of the outputs. */
export function litLines(lines: ReadBus['lines'], outputs: ReadonlySet<string>): string[] {
  return Object.entries(lines).flatMap(([line, { from }]) => (outputs.has(from) ? [line] : []));
}
