/**
 * What the drawing does after an edit of the graph: lanes, buses and the wires'
 * looks catch up with the nodes and edges.
 *
 * @module engine/drawing/settle
 */

import type { Workflow } from '../../types/index.js';
import { followBusSwap } from '../../utils/bus/edits.js';
import { reconcileBuses } from '../../utils/bus/reconcile.js';
import { withoutWorkflowEdgeDrawing } from '../../utils/edgeDrawing.js';
import { followSwimlaneSwap } from '../../utils/swimlanes/cards.js';
import { reconcileSwimlanes } from '../../utils/swimlanes/reconcile.js';
import type { SwapPortMapping } from '../core/swap.js';

/** A swapped node: what comparing two workflows cannot tell. */
export interface SwapHint {
  from: string;
  to: string;
  ports: SwapPortMapping[];
}

/**
 * `after` with the drawing in step with its graph; `after` itself when nothing
 * has to change. `before` is the workflow the edit started from, `null` for one
 * just loaded.
 *
 * `buses: false` leaves the buses as they are while a config field is being
 * edited: a port renamed key by key would lose its line half-way through.
 */
export function settle(
  before: Workflow | null,
  after: Workflow,
  swap?: SwapHint,
  { buses = true }: { buses?: boolean } = {}
): Workflow {
  let next = after;
  if (swap) {
    const { from, to, ports } = swap;
    next = followBusSwap(next, {
      edgesBefore: before?.edges,
      oldNodeId: from,
      newNodeId: to,
      portMappings: ports
    });
    next = followSwimlaneSwap(next, { from, to });
  }
  next = withoutWorkflowEdgeDrawing(next);
  if (buses) next = reconcileBuses(next, before);
  return reconcileSwimlanes(next);
}
