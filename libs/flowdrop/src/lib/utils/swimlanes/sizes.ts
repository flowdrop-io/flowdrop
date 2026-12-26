/**
 * The card sizes lane edits work with.
 *
 * @module utils/swimlanes/sizes
 */

import type { WorkflowNode } from '../../types/index.js';
import { fromWorkflow, type FromWorkflowOptions } from '../../layout/fromWorkflow.js';
import type { SizeOf } from './draft.js';

/**
 * The measured size of a card, else the size node layout assumes for it. A card
 * is sized when first asked for: most edits place only a few.
 */
export function cardSizes(
  nodes: readonly WorkflowNode[],
  options: Pick<FromWorkflowOptions, 'measured' | 'showDescriptions'> = {}
): SizeOf {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const sized = new Map<string, { width: number; height: number }>();
  return (nodeId) => {
    let size = sized.get(nodeId);
    if (!size) {
      const node = byId.get(nodeId);
      const card = node && fromWorkflow([node], [], options).cards[0];
      size = { width: card?.width ?? 0, height: card?.height ?? 0 };
      sized.set(nodeId, size);
    }
    return { ...size };
  };
}
