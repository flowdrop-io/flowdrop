/**
 * Ids of lane sets and lanes. A new label is made with `busLabel`.
 *
 * @module utils/swimlanes/names
 */

import type { WorkflowLane, WorkflowSwimlanes } from '../../types/index.js';
import { unique } from '../bus/names.js';

/** A free set id. */
export function swimlanesId(taken: Iterable<string> = []): string {
  return unique('lanes', new Set(taken));
}

/** A free lane id within a set. */
export function laneId(taken: Iterable<string> = []): string {
  return unique('lane', new Set(taken));
}

/** What a lane is called: its own name, or the set's when it is the only one. */
export function laneName(
  set: WorkflowSwimlanes,
  lane: WorkflowLane,
  messages: { unnamed: string; unnamedLane: string }
): string {
  if (lane.label) return lane.label;
  return set.lanes.length === 1 ? set.label || messages.unnamed : messages.unnamedLane;
}
