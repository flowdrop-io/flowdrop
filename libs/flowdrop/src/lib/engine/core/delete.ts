/**
 * Removing nodes, and what of the workflow goes with them.
 *
 * @module engine/core/delete
 */

import { withoutRepliesOnNodes } from './playground.js';
import type { CoreWorkflow } from './types.js';

/**
 * `next` with the Playground replies on nodes it lost since `previous` dropped,
 * so every way of removing a node keeps the replies pointing at live nodes.
 * Cheap when nothing is stored: node moves come here on every drag.
 */
export function withoutRepliesOnRemovedNodes<W extends CoreWorkflow>(previous: W, next: W): W {
  if (previous.nodes === next.nodes) return next;
  if (!next.playground?.chat?.replies?.length) return next;
  const kept = new Set(next.nodes.map((node) => node.id));
  const removed = new Set(previous.nodes.map((node) => node.id).filter((id) => !kept.has(id)));
  return withoutRepliesOnNodes(next, removed);
}

/**
 * The workflow without a node, its wires and the Playground replies on it.
 * Interface bindings stay: they then read as bound to a missing node.
 * Always a new workflow; `apply` is what refuses an unknown id.
 */
export function withoutNode<W extends CoreWorkflow>(workflow: W, nodeId: string): W {
  return withoutRepliesOnRemovedNodes(workflow, {
    ...workflow,
    nodes: workflow.nodes.filter((node) => node.id !== nodeId),
    edges: workflow.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId)
  });
}
