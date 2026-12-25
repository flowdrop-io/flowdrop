/**
 * Edges on a bus, on the canvas.
 *
 * The bus layer draws them, so the canvas must not: they get xyflow's
 * `hidden` flag when the flow edges are derived from the store. The flag is
 * the canvas's own and never goes back into the workflow.
 *
 * @module utils/bus/canvas
 */

import type { Workflow, WorkflowEdge } from '../../types/index.js';
import { edgeBus, readBuses } from './read.js';

/** The edges as the canvas takes them: the ones on a bus hidden. */
export function hideBusEdges(edges: WorkflowEdge[], workflow: Workflow): WorkflowEdge[] {
  const buses = readBuses(workflow);
  if (buses.size === 0) return edges;
  return edges.map((edge) => (edgeBus(edge, buses) ? { ...edge, hidden: true } : edge));
}

/**
 * Canvas edges as the workflow takes them. `stored` are the workflow's edges:
 * an edge that is hidden there already keeps its flag.
 */
export function unhideBusEdges(
  edges: WorkflowEdge[],
  stored: readonly WorkflowEdge[]
): WorkflowEdge[] {
  if (!edges.some((edge) => edge.hidden)) return edges;
  const kept = new Set(stored.filter((edge) => edge.hidden).map((edge) => edge.id));
  return edges.map((edge) => {
    if (!edge.hidden || kept.has(edge.id)) return edge;
    const { hidden: _hidden, ...saved } = edge;
    return saved;
  });
}
