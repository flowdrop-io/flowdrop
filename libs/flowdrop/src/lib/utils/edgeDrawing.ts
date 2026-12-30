/**
 * The fields of a wire that only say how it is drawn: `style`, `class` and
 * `markerEnd`. The canvas works them out from the ports when it draws
 * (`utils/edgeStyling`), so they are no part of the workflow.
 *
 * @module utils/edgeDrawing
 */

import type { Workflow, WorkflowEdge } from '../types/index.js';

const isStyled = (edge: WorkflowEdge): boolean =>
  'style' in edge || 'class' in edge || 'markerEnd' in edge;

/**
 * The edges without their drawing fields: `edges` itself when none has one, and
 * each edge without them is the same object.
 */
export function withoutEdgeDrawing(edges: WorkflowEdge[]): WorkflowEdge[] {
  if (!edges.some(isStyled)) return edges;
  return edges.map((edge) => {
    if (!isStyled(edge)) return edge;
    const { style: _style, class: _class, markerEnd: _markerEnd, ...wire } = edge;
    return wire;
  });
}

/** The workflow with {@link withoutEdgeDrawing} edges: itself when nothing changes. */
export function withoutWorkflowEdgeDrawing(workflow: Workflow): Workflow {
  if (!workflow.edges) return workflow;
  const edges = withoutEdgeDrawing(workflow.edges);
  return edges === workflow.edges ? workflow : { ...workflow, edges };
}
