/**
 * @module engine/core/nodeIds
 */

import type { CoreWorkflow } from './types.js';

/** Minimal node shape required for ID generation. */
interface NodeWithMetadata {
  id: string;
  data?: { metadata?: { node_type_id?: string } };
}

/**
 * Generate a unique node ID based on node type and existing nodes.
 * Format: <node_type>.<number>
 * Example: boolean_gateway.1, calculator.2
 */
export function generateNodeId(nodeTypeId: string, existingNodes: NodeWithMetadata[]): string {
  // Count how many nodes of this type already exist
  const existingNodeIds = existingNodes
    .filter((node) => node.data?.metadata?.node_type_id === nodeTypeId)
    .map((node) => node.id);

  // Extract the numbers from existing IDs with the same prefix
  const escaped = String(nodeTypeId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingNumbers = existingNodeIds
    .map((id) => {
      const match = id.match(new RegExp(`^${escaped}\\.(\\d+)$`));
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter((num) => num > 0);

  // Find the next available number (highest + 1)
  const nextNumber = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 1;

  return `${nodeTypeId}.${nextNumber}`;
}

/**
 * Whether a stored value names the node: by its id, or by one of its handles.
 * Read without knowing the shape, as the drawing is not core's to know.
 */
function names(value: unknown, id: string): boolean {
  if (typeof value === 'string') {
    return value === id || value.startsWith(`${id}-input-`) || value.startsWith(`${id}-output-`);
  }
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, entry]) => names(key, id) || names(entry, id));
}

/** Whether anything besides the nodes and edges still points at this id. */
function isNamed(workflow: CoreWorkflow, id: string): boolean {
  const { inputs = [], outputs = [] } = workflow.interface ?? {};
  const bound = [...inputs, ...outputs].some((entry) =>
    entry.bindings?.some((binding) => binding.nodeId === id)
  );
  if (bound) return true;
  if (workflow.playground?.chat?.replies?.some((reply) => reply.node_id === id)) return true;
  const metadata = workflow.metadata as { swimlanes?: unknown; buses?: unknown } | undefined;
  return names(metadata?.swimlanes, id) || names(metadata?.buses, id);
}

/**
 * {@link generateNodeId}, passing over ids the workflow still names: a new node
 * must not take over what was said about one that is gone.
 */
export function generateUnnamedNodeId(nodeTypeId: string, workflow: CoreWorkflow): string {
  const first = generateNodeId(nodeTypeId, workflow.nodes);
  let number = Number(first.slice(nodeTypeId.length + 1));
  const taken = (id: string) =>
    workflow.nodes.some((node) => node.id === id) || isNamed(workflow, id);
  while (taken(`${nodeTypeId}.${number}`)) number++;
  return `${nodeTypeId}.${number}`;
}
