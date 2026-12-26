/**
 * The working copy an edit changes: the readable sets and where the nodes are.
 * {@link commit} writes back only what differs.
 *
 * @module utils/swimlanes/draft
 */

import type { Box } from '../../layout/arrange.js';
import type { Workflow, WorkflowLane, WorkflowSwimlanes } from '../../types/index.js';
import { followSets } from './buses.js';
import { centreOf, laneAt, type LaneRef, type Point } from './geometry.js';
import { ownNodes, readSwimlanes } from './read.js';
import { putSwimlanes } from './write.js';

/** The size of a node's card, as drawn. */
export type SizeOf = (nodeId: string) => { width: number; height: number };

/** For edits that place no card. */
export const NO_SIZES: SizeOf = () => ({ width: 0, height: 0 });

export interface Draft {
  sets: Map<string, WorkflowSwimlanes>;
  /** Where every node is, by id. */
  positions: Map<string, Point>;
  sizeOf: SizeOf;
}

export function draftOf(workflow: Workflow, sizeOf: SizeOf): Draft {
  return {
    sets: ownNodes(readSwimlanes(workflow)),
    // A node without a position is nowhere: no lane takes it or lets it go.
    positions: new Map(
      workflow.nodes.flatMap((node) =>
        node.position ? [[node.id, { ...node.position }] as const] : []
      )
    ),
    sizeOf
  };
}

/** A copy that changes to the draft do not reach. */
export function copyDraft(draft: Draft): Draft {
  return {
    sets: new Map(
      [...draft.sets].map(([id, set]) => [
        id,
        {
          ...set,
          at: [set.at[0], set.at[1]],
          lanes: set.lanes.map((lane) => ({ ...lane, nodes: [...lane.nodes] }))
        }
      ])
    ),
    positions: new Map([...draft.positions].map(([id, at]) => [id, { ...at }])),
    sizeOf: draft.sizeOf
  };
}

/** The card of a node; it must be one of the draft's. */
export function cardBox(draft: Draft, nodeId: string): Box {
  const { x, y } = draft.positions.get(nodeId)!;
  const { width, height } = draft.sizeOf(nodeId);
  return { left: x, top: y, right: x + width, bottom: y + height };
}

/** The lane the centre of a node's card is on. */
export function laneUnder(draft: Draft, nodeId: string): LaneRef | null {
  return laneAt(draft.sets, centreOf(cardBox(draft, nodeId)));
}

export function findLane(draft: Draft, ref: LaneRef): WorkflowLane | undefined {
  return draft.sets.get(ref.setId)?.lanes.find((lane) => lane.id === ref.laneId);
}

/** The lane that lists a node. */
export function laneOf(draft: Draft, nodeId: string): LaneRef | null {
  for (const [setId, set] of draft.sets) {
    const lane = set.lanes.find((candidate) => candidate.nodes.includes(nodeId));
    if (lane) return { setId, laneId: lane.id };
  }
  return null;
}

/** The nodes of the workflow that are listed by a lane, per set. */
export function setNodes(draft: Draft, set: WorkflowSwimlanes): string[] {
  return set.lanes.flatMap((lane) => lane.nodes).filter((id) => draft.positions.has(id));
}

/** The nodes no lane lists. */
export function looseNodes(draft: Draft): string[] {
  const listed = new Set([...draft.sets.values()].flatMap((set) => setNodes(draft, set)));
  return [...draft.positions.keys()].filter((id) => !listed.has(id));
}

/** Put nodes into a lane, at the end of its list, or into none. Those in it keep their place. */
export function assign(draft: Draft, nodeIds: readonly string[], to: LaneRef | null): void {
  const moving = new Set(nodeIds);
  const target = to ? findLane(draft, to) : undefined;
  for (const set of draft.sets.values()) {
    for (const lane of set.lanes) {
      if (lane !== target) lane.nodes = lane.nodes.filter((id) => !moving.has(id));
    }
  }
  target?.nodes.push(...[...moving].filter((id) => !target.nodes.includes(id)));
}

export function moveNode(draft: Draft, nodeId: string, dx: number, dy: number): void {
  const at = draft.positions.get(nodeId);
  if (at) draft.positions.set(nodeId, { x: at.x + dx, y: at.y + dy });
}

/**
 * The workflow with what the draft changed, or the workflow itself when that is
 * nothing. Edges stay, and a node that did not move is the same object. A bus
 * on a set or lane that moved goes along, unless `buses` is 'stay'.
 */
export function commit(workflow: Workflow, draft: Draft, buses?: 'stay'): Workflow {
  let moved = false;
  const nodes = workflow.nodes.map((node) => {
    const at = draft.positions.get(node.id);
    if (!at || (at.x === node.position.x && at.y === node.position.y)) return node;
    moved = true;
    return { ...node, position: at };
  });
  let result = moved ? { ...workflow, nodes } : workflow;

  const before = ownNodes(readSwimlanes(workflow));
  for (const id of new Set([...before.keys(), ...draft.sets.keys()])) {
    const set = draft.sets.get(id);
    if (JSON.stringify(set) !== JSON.stringify(before.get(id))) {
      result = putSwimlanes(result, id, set);
    }
  }
  return buses ? result : followSets(result, before, draft.sets);
}
