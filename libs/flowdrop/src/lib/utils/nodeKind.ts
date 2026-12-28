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

// Options are objects, so that `nodes.map(nodeKindOf)` does not take an index for one.
export interface NodeKindOptions {
  /** The type as the backend lists it now: newer than the copy saved with a node, so its `executable` counts. */
  type?: NodeMetadata;
}

/**
 * The kind of a node type drawn as `look`. The type's own `executable`
 * decides whether it is a step; without it, a note and a caption are not and
 * everything else is.
 *
 * @param metadata - The node type, if known
 */
export function nodeKind(
  metadata: NodeMetadata | null | undefined,
  options: NodeKindOptions & {
    /** The look it is drawn with. Default: the type's first look. */
    look?: string;
  } = {}
): NodeKind {
  const look = options.look ?? (metadata ? getPrimaryNodeType(metadata) : '');
  const executable = options.type?.executable ?? metadata?.executable;
  if (executable === true) return 'step';
  if (look === 'note' || look === 'caption') return look;
  return executable === false ? 'item' : 'step';
}

interface RegistryOption {
  /**
   * The instance's node component registry (e.g. `fd.nodes`). With it the look is
   * the one on the canvas; without it, the configured one is trusted.
   */
  registry?: NodeComponentRegistry;
}

/**
 * The kind of a node in a workflow.
 *
 * @param node - The node
 */
export function nodeKindOf(
  node: Pick<WorkflowNode, 'data'>,
  { registry, type }: NodeKindOptions & RegistryOption = {}
): NodeKind {
  const metadata = node.data?.metadata;
  const configured = node.data?.config?.nodeType;
  const look = typeof configured === 'string' && configured ? configured : undefined;
  if (!metadata) return nodeKind(undefined, { look, type });
  return nodeKind(metadata, {
    look: registry ? resolveComponentName(registry, metadata, look) : look,
    type
  });
}

/** How many nodes of each kind there are. */
export function countNodeKinds(
  nodes: Iterable<Pick<WorkflowNode, 'data'>>,
  options: RegistryOption = {}
): NodeKindCounts {
  const counts: NodeKindCounts = {};
  for (const node of nodes) {
    const kind = nodeKindOf(node, options);
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}
