/**
 * Would a new connection close a loop?
 *
 * @module utils/bus/loop
 */

import { reach } from '../../layout/geometry.js';
import type { WorkflowEdge } from '../../types/index.js';
import { isLoopbackEdge } from '../connections.js';

/**
 * Whether connecting `source` to `target` would close a loop over the existing
 * edges. Loopback edges are meant to go back, so they neither count as part of
 * a loop nor close one.
 */
export function closesLoop(
  edges: readonly WorkflowEdge[],
  source: string,
  target: string,
  targetHandle: string
): boolean {
  if (isLoopbackEdge({ id: '', source, target, targetHandle })) return false;
  const next = new Map<string, string[]>();
  for (const edge of edges) {
    if (isLoopbackEdge(edge)) continue;
    const list = next.get(edge.source);
    if (list) list.push(edge.target);
    else next.set(edge.source, [edge.target]);
  }
  return reach(target, next).has(source);
}
