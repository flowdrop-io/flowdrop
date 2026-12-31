/**
 * @module engine/core/interface
 */

import type { CoreInterface, CorePortMapping } from './types.js';

/**
 * Rewrite `workflow.interface` bindings through a node swap, using the same
 * port mapping the swap already computed for edges. Every binding pointing at
 * `oldNodeId` is moved to `newNodeId`; a binding whose port the cascade has no
 * mapping for (the port was dropped) is left exactly as it was — it becomes a
 * dangling binding pointing at a node that no longer exists, which the
 * interface's status surfaces as `missing-node`. That is the same treatment
 * as any other dangling binding — no silent pruning.
 *
 * Pure: returns a new `WorkflowInterface`, never mutates its argument.
 * Returns the input unchanged when there is no interface to rewrite.
 */
export function rewriteInterfaceBindings<I extends CoreInterface>(
  workflowInterface: I | undefined,
  oldNodeId: string,
  newNodeId: string,
  portMappings: ReadonlyArray<CorePortMapping>
): I | undefined {
  if (!workflowInterface) return workflowInterface;

  const rewriteEntries = (entries: I['inputs'], direction: 'input' | 'output'): I['inputs'] => {
    if (!entries) return entries;
    return entries.map((entry) => ({
      ...entry,
      bindings: entry.bindings.map((binding) => {
        if (binding.nodeId !== oldNodeId) return binding;
        const mapping = portMappings.find(
          (candidate) => candidate.direction === direction && candidate.oldPortId === binding.portId
        );
        return mapping ? { nodeId: newNodeId, portId: mapping.newPortId } : binding;
      })
    }));
  };

  return {
    inputs: rewriteEntries(workflowInterface.inputs, 'input'),
    outputs: rewriteEntries(workflowInterface.outputs, 'output')
  } as I;
}
