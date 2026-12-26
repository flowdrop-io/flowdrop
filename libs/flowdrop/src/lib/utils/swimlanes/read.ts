/**
 * Reading the drawn lanes out of a workflow.
 *
 * Saved data may come from anywhere (an import, an agent, a PHP backend that
 * turns `{}` into `[]`), so everything here reads defensively and nothing here
 * changes the document.
 *
 * @module utils/swimlanes/read
 */

import type { Workflow, WorkflowLane, WorkflowSwimlanes } from '../../types/index.js';
import { isRecord } from '../bus/read.js';

function isSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** One lane, or null when it cannot be read. */
function readLane(value: unknown): WorkflowLane | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !isSize(value.size)) return null;
  const nodes = Array.isArray(value.nodes) ? value.nodes : [];
  return {
    id: value.id,
    label: text(value.label),
    size: value.size,
    nodes: [...new Set(nodes.filter((id): id is string => typeof id === 'string'))]
  };
}

/** One set, or null when it cannot be read: then it is not drawn and no edit touches it. */
export function readSwimlaneSet(value: unknown): WorkflowSwimlanes | null {
  if (!isRecord(value)) return null;
  const { at, length } = value;
  if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite)) return null;
  if (!isSize(length) || !Array.isArray(value.lanes) || value.lanes.length === 0) return null;
  const lanes: WorkflowLane[] = [];
  for (const entry of value.lanes) {
    const lane = readLane(entry);
    if (!lane || lanes.some((other) => other.id === lane.id)) return null;
    lanes.push(lane);
  }
  return { label: text(value.label), at: [at[0], at[1]], length, lanes };
}

/** Whether something else than a map of sets is stored where the sets go. */
export function unreadableSwimlanes(workflow: Workflow): boolean {
  const sets: unknown = workflow.metadata?.swimlanes;
  // PHP saves an empty map as `[]`: that one is empty, not unreadable.
  const empty = Array.isArray(sets) && sets.length === 0;
  return sets !== undefined && sets !== null && !empty && !isRecord(sets);
}

/** The stored set entries as they are, readable or not. */
export function storedSwimlanes(workflow: Workflow): Record<string, unknown> {
  const sets: unknown = workflow.metadata?.swimlanes;
  return isRecord(sets) ? sets : {};
}

/**
 * The readable sets of a workflow, by id, in the order of their ids: the order
 * of the map may change with a save.
 */
export function readSwimlanes(workflow: Workflow): Map<string, WorkflowSwimlanes> {
  const stored = storedSwimlanes(workflow);
  const result = new Map<string, WorkflowSwimlanes>();
  for (const id of Object.keys(stored).sort()) {
    const set = readSwimlaneSet(stored[id]);
    if (set) result.set(id, set);
  }
  return result;
}

/** Each node in one lane only: the first that lists it, among the nodes `keep` accepts. */
export function ownNodes(
  sets: ReadonlyMap<string, WorkflowSwimlanes>,
  keep: (nodeId: string) => boolean = () => true
): Map<string, WorkflowSwimlanes> {
  const seen = new Set<string>();
  const first = (id: string) => {
    if (seen.has(id) || !keep(id)) return false;
    seen.add(id);
    return true;
  };
  return new Map(
    [...sets].map(([setId, set]) => [
      setId,
      { ...set, lanes: set.lanes.map((lane) => ({ ...lane, nodes: lane.nodes.filter(first) })) }
    ])
  );
}
