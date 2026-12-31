/**
 * @module engine/core/nodeIds
 */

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
