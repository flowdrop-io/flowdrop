/**
 * Compare two versions of a workflow: yours and the saved one.
 *
 * Pure. Steps (nodes) match by id, wires (edges) by their four endpoints.
 */

import { isRecord } from './bus/read.js';
import { reconcileBuses } from './bus/reconcile.js';
import { nodeCanvasLabel } from './workflowInterface.js';
import type { Workflow, WorkflowNode, WorkflowEdge } from '$lib/types/index.js';

export interface WorkflowComparison {
  name?: { mine: string; theirs: string };
  description?: { mine: string | undefined; theirs: string | undefined };
  // `kind` is the term of what the node is ("note"), when `compareWorkflows` was given `termFor`.
  nodesOnlyMine: { id: string; label: string; kind?: string }[];
  nodesOnlyTheirs: { id: string; label: string; kind?: string }[];
  nodesChanged: {
    id: string;
    label: string;
    kind?: string;
    what: ('settings' | 'label' | 'position')[];
  }[];
  edgesOnlyMine: number;
  edgesOnlyTheirs: number;
  interfaceChanged: boolean;
  chatChanged: boolean;
  /** The drawn buses, which list the wires that run through them, differ. */
  busesChanged: boolean;
  /** The drawn lanes, which list the nodes in them, differ. */
  swimlanesChanged: boolean;
  same: boolean;
}

/** JSON with object keys sorted at every depth, so key order never counts as a change. */
function stable(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.keys(v as Record<string, unknown>)
          .sort()
          .map((k) => [k, (v as Record<string, unknown>)[k]])
      );
    }
    return v;
  });
}

function nodeLabel(node: WorkflowNode): string {
  return nodeCanvasLabel(node);
}

function edgeKey(edge: WorkflowEdge): string {
  return [edge.source, edge.sourceHandle ?? '', edge.target, edge.targetHandle ?? ''].join(
    '\u0000'
  );
}

function countOnlyIn(from: WorkflowEdge[], other: WorkflowEdge[]): number {
  const keys = new Set(other.map(edgeKey));
  return from.filter((e) => !keys.has(edgeKey(e))).length;
}

/** A set of lanes with each lane's list in one order: which steps count, not how they are listed. */
function unordered(set: unknown): unknown {
  if (!isRecord(set) || !Array.isArray(set.lanes)) return set;
  const lanes = set.lanes.map((lane: unknown) =>
    isRecord(lane) && Array.isArray(lane.nodes) ? { ...lane, nodes: [...lane.nodes].sort() } : lane
  );
  return { ...set, lanes };
}

/**
 * One kind of drawing; a workflow without it gives the same as any other. Buses
 * are cleaned first: an editor that does not know them leaves wires listed that
 * it has deleted.
 */
function drawing(saved: Workflow, kind: 'buses' | 'swimlanes'): string {
  const whole = { ...saved, nodes: saved.nodes ?? [], edges: saved.edges ?? [] };
  const workflow = kind === 'buses' ? reconcileBuses(whole, null) : saved;
  const entries = Object.entries(workflow.metadata?.[kind] ?? {});
  return stable(
    Object.fromEntries(
      kind === 'swimlanes' ? entries.map(([id, set]) => [id, unordered(set)]) : entries
    )
  );
}

/** @param termFor - What a node is called, as `fd.words.termFor` */
export function compareWorkflows(
  mine: Workflow,
  theirs: Workflow,
  termFor?: (node: WorkflowNode) => string
): WorkflowComparison {
  const named = (n: WorkflowNode) => ({
    id: n.id,
    label: nodeLabel(n),
    ...(termFor && { kind: termFor(n) })
  });
  const myNodes = new Map((mine.nodes ?? []).map((n) => [n.id, n]));
  const theirNodes = new Map((theirs.nodes ?? []).map((n) => [n.id, n]));

  const nodesOnlyMine = [...myNodes.values()].filter((n) => !theirNodes.has(n.id)).map(named);
  const nodesOnlyTheirs = [...theirNodes.values()].filter((n) => !myNodes.has(n.id)).map(named);

  const nodesChanged: WorkflowComparison['nodesChanged'] = [];
  for (const [id, a] of myNodes) {
    const b = theirNodes.get(id);
    if (!b) continue;
    const what: ('settings' | 'label' | 'position')[] = [];
    if (stable(a.data?.config) !== stable(b.data?.config)) what.push('settings');
    if ((a.data?.label ?? '') !== (b.data?.label ?? '')) what.push('label');
    if (
      Math.abs((a.position?.x ?? 0) - (b.position?.x ?? 0)) > 1 ||
      Math.abs((a.position?.y ?? 0) - (b.position?.y ?? 0)) > 1
    ) {
      what.push('position');
    }
    if (what.length > 0) nodesChanged.push({ ...named(a), what });
  }

  const edgesOnlyMine = countOnlyIn(mine.edges ?? [], theirs.edges ?? []);
  const edgesOnlyTheirs = countOnlyIn(theirs.edges ?? [], mine.edges ?? []);
  const interfaceChanged = stable(mine.interface) !== stable(theirs.interface);
  const chatChanged = stable(mine.playground) !== stable(theirs.playground);
  const busesChanged = drawing(mine, 'buses') !== drawing(theirs, 'buses');
  const swimlanesChanged = drawing(mine, 'swimlanes') !== drawing(theirs, 'swimlanes');

  const result: WorkflowComparison = {
    nodesOnlyMine,
    nodesOnlyTheirs,
    nodesChanged,
    edgesOnlyMine,
    edgesOnlyTheirs,
    interfaceChanged,
    chatChanged,
    busesChanged,
    swimlanesChanged,
    same: false
  };
  if (mine.name !== theirs.name) result.name = { mine: mine.name, theirs: theirs.name };
  if ((mine.description ?? '') !== (theirs.description ?? '')) {
    result.description = { mine: mine.description, theirs: theirs.description };
  }
  result.same =
    !result.name &&
    !result.description &&
    nodesOnlyMine.length === 0 &&
    nodesOnlyTheirs.length === 0 &&
    nodesChanged.length === 0 &&
    edgesOnlyMine === 0 &&
    edgesOnlyTheirs === 0 &&
    !interfaceChanged &&
    !chatChanged &&
    !busesChanged &&
    !swimlanesChanged;
  return result;
}
