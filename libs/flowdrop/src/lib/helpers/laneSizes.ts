/**
 * The card sizes of the canvas, for lane edits.
 *
 * @module helpers/laneSizes
 */

import type { FlowDropInstance } from '../stores/instanceContainer.svelte.js';
import { getEditorSettings } from '../stores/settingsStore.svelte.js';
import type { WorkflowNode } from '../types/index.js';
import type { SizeOf } from '../utils/swimlanes/draft.js';
import { cardSizes } from '../utils/swimlanes/sizes.js';

/** The measured size of each card, else the size node layout assumes for it. */
export function canvasCardSizes(
  fd: Pick<FlowDropInstance, 'measureNode'>,
  nodes: readonly WorkflowNode[]
): SizeOf {
  return cardSizes(nodes, {
    measured: fd.measureNode ?? undefined,
    showDescriptions: getEditorSettings().showNodeDescriptions
  });
}
