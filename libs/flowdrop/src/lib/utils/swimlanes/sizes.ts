/**
 * The card sizes lane edits work with.
 *
 * @module utils/swimlanes/sizes
 */

import type { WorkflowNode } from '../../types/index.js';
import { fromWorkflow, type FromWorkflowOptions } from '../../layout/fromWorkflow.js';
import type { SizeOf } from './draft.js';

/** The measured size of a card, else the size node layout assumes for it. */
export function cardSizes(
  nodes: readonly WorkflowNode[],
  options: Pick<FromWorkflowOptions, 'measured' | 'showDescriptions'> = {}
): SizeOf {
  const cards = new Map(fromWorkflow(nodes, [], options).cards.map((card) => [card.id, card]));
  return (nodeId) => {
    const card = cards.get(nodeId);
    return { width: card?.width ?? 0, height: card?.height ?? 0 };
  };
}
