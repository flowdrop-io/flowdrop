/**
 * What a node is to the person reading: a step, a note, a caption, or an item.
 *
 * "Node" is the word of the graph and the engine. A step is a node whose type can
 * run. A note and a caption cannot, and an item is a host's own type that cannot.
 */

import type { NodeMetadata, WorkflowNode } from '../types/index.js';
import type { NodeComponentRegistry } from '../registry/nodeComponentRegistry.js';
import { getPrimaryNodeType, resolveComponentName } from './nodeTypes.js';

export type NodeKind = 'step' | 'note' | 'caption' | 'item';

/** How many of each kind; a kind that is absent counts as none. */
export type NodeKindCounts = Partial<Record<NodeKind, number>>;

/**
 * The kind of a node type drawn as `visualType`. The type's own `executable`
 * decides whether it is a step; without it, a note and a caption are not and
 * everything else is.
 *
 * @param metadata - The node type, if known
 * @param visualType - The look it is drawn with; default: the type's first look
 */
export function nodeKind(
  metadata: NodeMetadata | null | undefined,
  visualType: string = metadata ? getPrimaryNodeType(metadata) : ''
): NodeKind {
  if (metadata?.executable === true) return 'step';
  if (visualType === 'note' || visualType === 'caption') return visualType;
  return metadata?.executable === false ? 'item' : 'step';
}

/**
 * The kind of a node in a workflow.
 *
 * @param node - The node
 * @param registry - The instance's node component registry (e.g. `fd.nodes`). With
 *   it the look is the one on the canvas; without it, the configured one is trusted.
 */
export function nodeKindOf(
  node: Pick<WorkflowNode, 'data'>,
  registry?: NodeComponentRegistry
): NodeKind {
  const metadata = node.data?.metadata;
  const configured = node.data?.config?.nodeType;
  const look = typeof configured === 'string' && configured ? configured : undefined;
  if (!metadata) return nodeKind(undefined, look);
  return nodeKind(metadata, registry ? resolveComponentName(registry, metadata, look) : look);
}

/** How many nodes of each kind there are. */
export function countNodeKinds(
  nodes: Iterable<Pick<WorkflowNode, 'data'>>,
  registry?: NodeComponentRegistry
): NodeKindCounts {
  const counts: NodeKindCounts = {};
  for (const node of nodes) {
    const kind = nodeKindOf(node, registry);
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}
