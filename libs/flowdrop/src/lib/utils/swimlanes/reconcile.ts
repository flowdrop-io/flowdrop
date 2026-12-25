/**
 * Keeping the lanes in step with the graph.
 *
 * @module utils/swimlanes/reconcile
 */

import type { Workflow, WorkflowSwimlanes } from '../../types/index.js';
import { isRecord } from '../bus/read.js';
import { ownNodes, readSwimlanes, storedSwimlanes } from './read.js';
import { putSwimlanes } from './write.js';

/** Whether a stored set lists more than what is kept of it, in any lane. */
function listsMore(stored: unknown, set: WorkflowSwimlanes): boolean {
  const entries = isRecord(stored) && Array.isArray(stored.lanes) ? stored.lanes : [];
  return set.lanes.some(({ nodes }, i) => {
    const entry: unknown = entries[i];
    const listed = isRecord(entry) && Array.isArray(entry.nodes) ? entry.nodes : [];
    return listed.length !== nodes.length;
  });
}

/**
 * Drop the ids of nodes that are gone and repeats: a node is in one lane only,
 * the first by set id and lane order.
 *
 * Only `metadata.swimlanes` changes; `nodes` and `edges` stay the same arrays.
 * Returns the workflow itself when there is nothing to drop. A set that cannot
 * be read is kept as it is.
 */
export function reconcileSwimlanes(workflow: Workflow): Workflow {
  const sets = readSwimlanes(workflow);
  if (sets.size === 0) return workflow;
  const alive = new Set(workflow.nodes.map((node) => node.id));
  const stored = storedSwimlanes(workflow);
  let result = workflow;
  for (const [setId, set] of ownNodes(sets, (id) => alive.has(id))) {
    if (listsMore(stored[setId], set)) result = putSwimlanes(result, setId, set);
  }
  return result;
}
