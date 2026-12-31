/**
 * Sets and lanes as command messages name them.
 *
 * @module commands/laneText
 */

import type { Workflow, WorkflowSwimlanes } from '../types/index.js';
import { ownNodes, readSwimlanes } from '../utils/swimlanes/read.js';
import { listCapped, toShortId } from './helpers.js';

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const setsOf = (workflow: Workflow) => {
  const ids = new Set(workflow.nodes.map((node) => node.id));
  return [...ownNodes(readSwimlanes(workflow), (id) => ids.has(id))].sort(
    ([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0]
  );
};

export const setName = (setId: string, set: WorkflowSwimlanes) => set.label || setId;

/** A lane without a name is the set when it is alone in it, else it goes by its id. */
export const nameOfLane = (
  setId: string,
  set: WorkflowSwimlanes,
  lane: { id: string; label: string }
) => lane.label || (set.lanes.length === 1 ? setName(setId, set) : lane.id);

export interface NamedLane {
  setId: string;
  laneId: string;
  set: string;
  name: string;
  nodes: string[];
}

export function hasLanes(workflow: Workflow): boolean {
  return readSwimlanes(workflow).size > 0;
}

/** Every lane, in the order the sets lie. */
export const namedLanes = (workflow: Workflow): NamedLane[] =>
  setsOf(workflow).flatMap(([setId, set]) =>
    set.lanes.map((lane) => ({
      setId,
      laneId: lane.id,
      set: setName(setId, set),
      name: nameOfLane(setId, set, lane),
      nodes: lane.nodes
    }))
  );

/** A lane's name, with its set's when two sets have a lane of that name. */
export function titleOf(all: readonly NamedLane[], lane: NamedLane): string {
  const another = (other: NamedLane) => other.setId !== lane.setId || other.laneId !== lane.laneId;
  return all.some((other) => another(other) && same(other.name, lane.name))
    ? `${lane.set} / ${lane.name}`
    : lane.name;
}

/**
 * What changed for the cards and sets, in words: who is in another lane now,
 * who is in none, and which set was left empty. Empty when nothing did.
 */
export function laneChanges(before: Workflow, after: Workflow): string {
  const [then, now] = [namedLanes(before), namedLanes(after)];
  const where = (lanes: NamedLane[], id: string) => lanes.find((lane) => lane.nodes.includes(id));
  const key = (lane: NamedLane | undefined) => lane && `${lane.setId}/${lane.laneId}`;
  const joined = new Map<string, string[]>();
  const left: string[] = [];
  for (const { id } of after.nodes) {
    const [was, is] = [where(then, id), where(now, id)];
    if (key(was) === key(is)) continue;
    if (!is) left.push(toShortId(id));
    else {
      const title = titleOf(now, is);
      joined.set(title, [...(joined.get(title) ?? []), toShortId(id)]);
    }
  }
  const empty = setsOf(after).filter(([setId]) => {
    const holds = (lanes: NamedLane[]) =>
      lanes.some((lane) => lane.setId === setId && lane.nodes.length > 0);
    return holds(then) && !holds(now);
  });
  return [
    ...[...joined].map(
      ([title, ids]) => `${listCapped(ids)} ${ids.length === 1 ? 'is' : 'are'} now in "${title}".`
    ),
    ...(left.length ? [`No longer in a lane: ${listCapped(left)}.`] : []),
    ...empty.map(([id, set]) => `The set "${setName(id, set)}" has no nodes in it now.`)
  ].join(' ');
}

/** A sentence after a message that may not end in a full stop. */
export function andThen(message: string, more: string): string {
  if (!more) return message;
  return `${message}${/[.!?]$/.test(message) ? '' : '.'} ${more}`;
}
