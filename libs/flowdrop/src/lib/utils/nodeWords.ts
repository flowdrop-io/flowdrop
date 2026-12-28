/**
 * What an editor calls the nodes in it, with its host's terms.
 */

import { countTerms, defaultTerms } from '../messages/terms.js';
import { getMessages } from '../messages/context.js';
import type { Messages } from '../messages/types.js';
import type { NodeComponentRegistry } from '../registry/nodeComponentRegistry.js';
import type { NodeMetadata, WorkflowNode } from '../types/index.js';
import { nodeKindOf, type NodeKind } from './nodeKind.js';

type SomeNode = Pick<WorkflowNode, 'data'>;

export interface NodeWords {
  /** Step, note, caption or item. */
  kindOf(node: SomeNode): NodeKind;
  /** The term of that kind, in the singular: "note". */
  termFor(node: SomeNode): string;
  /** What the gear on its card says: "Configure step", or "Configure item". */
  configure(node: SomeNode): string;
  /** The nodes that are steps: a note is on the canvas and is not counted. */
  stepsIn(nodes: Iterable<SomeNode>): number;
  /** These nodes, and as many wires, in words: "2 steps, 1 note and 1 wire". */
  count(nodes: Iterable<SomeNode>, wires?: number): string;
}

/**
 * The words of the texts a component stands under. Call it during initialisation.
 * `fd.words` is for code outside the component tree: two surfaces can share an instance.
 */
export function getNodeWords(
  fd: { nodes: NodeComponentRegistry; nodeTypes: { readonly current: readonly NodeMetadata[] } },
  messages: () => Messages = getMessages()
): NodeWords {
  return createNodeWords({ registry: fd.nodes, nodeTypes: () => fd.nodeTypes.current, messages });
}

export function createNodeWords(from: {
  registry: NodeComponentRegistry;
  /** The types the backend offers. Newer than the copy saved with a node. */
  nodeTypes: () => readonly NodeMetadata[];
  messages: () => Messages;
}): NodeWords {
  // One lookup table per list: the counts are read on every frame of a drag.
  const tables = new WeakMap<readonly NodeMetadata[], Map<string, NodeMetadata>>();
  const typeNow = (id: string): NodeMetadata | undefined => {
    const types = from.nodeTypes();
    let table = tables.get(types);
    if (!table) tables.set(types, (table = new Map(types.map((t) => [t.node_type_id, t]))));
    return table.get(id);
  };

  const kindOf = (node: SomeNode): NodeKind => {
    const saved = node.data?.metadata;
    const executable = saved && typeNow(saved.node_type_id)?.executable;
    return nodeKindOf(
      executable === undefined || executable === saved.executable
        ? node
        : { data: { ...node.data, metadata: { ...saved, executable } } },
      from.registry
    );
  };

  const termFor = (node: SomeNode) => (from.messages().terms ?? defaultTerms)[kindOf(node)].one;

  return {
    kindOf,
    termFor,
    configure: (node) => {
      const { configure, configureOther } = from.messages().nodes;
      return kindOf(node) === 'step' || !configureOther
        ? configure
        : configureOther({ kind: termFor(node) });
    },
    stepsIn: (nodes) => {
      let steps = 0;
      for (const node of nodes) if (kindOf(node) === 'step') steps++;
      return steps;
    },
    count: (nodes, wires = 0) => {
      const counts: Partial<Record<NodeKind | 'wire', number>> = { wire: wires };
      for (const node of nodes) {
        const kind = kindOf(node);
        counts[kind] = (counts[kind] ?? 0) + 1;
      }
      return countTerms(from.messages(), counts);
    }
  };
}
