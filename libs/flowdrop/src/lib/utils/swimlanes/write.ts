/**
 * Writing `metadata.swimlanes`: the one place that keeps unknown members in the
 * saved data and the key out of it when there is no set.
 *
 * @module utils/swimlanes/write
 */

import type { Workflow, WorkflowLane, WorkflowSwimlanes } from '../../types/index.js';
import { isRecord } from '../bus/read.js';
import { storedSwimlanes, unreadableSwimlanes } from './read.js';

/** A label the stored entry lacked stays missing; a new entry always has one. */
function labelled(entry: Record<string, unknown> | undefined, label: string): { label?: string } {
  return label === '' && entry && !('label' in entry) ? {} : { label };
}

/**
 * A stored entry with what was read from it written back. Members nobody knows
 * stay, on the set and on each lane.
 */
function mergeSet(stored: unknown, set: WorkflowSwimlanes): Record<string, unknown> {
  const before = isRecord(stored) ? stored : {};
  const lanes = Array.isArray(before.lanes) ? before.lanes.filter(isRecord) : [];
  return {
    ...before,
    ...labelled(isRecord(stored) ? stored : undefined, set.label),
    at: set.at,
    length: set.length,
    lanes: set.lanes.map((lane: WorkflowLane) => {
      const entry = lanes.find((candidate) => candidate.id === lane.id);
      return {
        ...entry,
        id: lane.id,
        ...labelled(entry, lane.label),
        size: lane.size,
        nodes: lane.nodes
      };
    })
  };
}

/**
 * The workflow with one set written, or removed when `set` is undefined.
 * `metadata.swimlanes` goes with the last set. When it holds something that is
 * no map of sets, nothing is written: it is not ours to replace.
 */
export function putSwimlanes(
  workflow: Workflow,
  setId: string,
  set: WorkflowSwimlanes | undefined
): Workflow {
  if (unreadableSwimlanes(workflow)) return workflow;
  const sets = { ...storedSwimlanes(workflow) };
  if (set) sets[setId] = mergeSet(sets[setId], set);
  else delete sets[setId];
  const metadata = { ...workflow.metadata };
  if (Object.keys(sets).length === 0) delete metadata.swimlanes;
  else metadata.swimlanes = sets as Record<string, WorkflowSwimlanes>;
  return { ...workflow, metadata };
}
