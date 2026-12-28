/**
 * Accessible name for a canvas node. It goes on xyflow's focusable node
 * wrapper (`Node.ariaLabel`), the only element that is focusable and carries a
 * role; the visual node components inside stay unnamed.
 */

import type { NodeKind } from './nodeKind.js';
import { defaultTerms, type Terms } from '../messages/terms.js';
import type { Messages } from '../messages/types.js';

/**
 * @param graph - The `nodes.graph` branch of the active messages
 * @param componentName - Resolved node component name (e.g. `gatewayNode`)
 * @param title - The node's display title
 * @param kind - What the node is; a step unless given
 * @param terms - What the host calls it
 */
export function nodeAriaLabel(
  graph: Messages['nodes']['graph'],
  componentName: string,
  title: string,
  kind: NodeKind = 'step',
  terms: Terms = defaultTerms
): string {
  if (componentName === 'gatewayNode') return graph.gatewayNode({ title });
  if (componentName === 'ideaNode') return graph.ideaNode({ title });
  // A host's own tree from before 2.22 has no `otherNode`.
  if (kind !== 'step' && graph.otherNode) {
    return graph.otherNode({ kind: terms[kind].one, name: title });
  }
  return graph.workflowNode({ name: title });
}
