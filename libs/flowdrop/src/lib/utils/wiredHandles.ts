/**
 * The handle ids of a node that have an edge on them. The zoom tiers draw a
 * wired port as a stub on the card edge and hide an open one.
 */
export function wiredHandleIds(
  edges: readonly {
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }[],
  nodeId: string
): Set<string> {
  const set = new Set<string>();
  for (const edge of edges) {
    if (edge.source === nodeId && edge.sourceHandle) set.add(edge.sourceHandle);
    if (edge.target === nodeId && edge.targetHandle) set.add(edge.targetHandle);
  }
  return set;
}

/** {@link wiredHandleIds} of every node with a wire, in one pass over the edges. */
export function indexWiredHandles(
  edges: Parameters<typeof wiredHandleIds>[0]
): Map<string, Set<string>> {
  const byNode = new Map<string, Set<string>>();
  const add = (nodeId: string, handle: string) => {
    const set = byNode.get(nodeId);
    if (set) set.add(handle);
    else byNode.set(nodeId, new Set([handle]));
  };
  for (const edge of edges) {
    if (edge.sourceHandle) add(edge.source, edge.sourceHandle);
    if (edge.targetHandle) add(edge.target, edge.targetHandle);
  }
  return byNode;
}
