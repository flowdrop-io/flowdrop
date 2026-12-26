/**
 * The edits of the cards on lanes, with the same contract as `edits.ts`.
 *
 * @module utils/swimlanes/cards
 */

import type { Workflow } from '../../types/index.js';
import {
  assign,
  cardBox,
  commit,
  copyDraft,
  draftOf,
  findLane,
  laneOf,
  laneUnder,
  looseNodes,
  moveNode,
  NO_SIZES,
  type Draft,
  type SizeOf
} from './draft.js';
import {
  clearDy,
  gridDown,
  gridUp,
  laneBoxes,
  LANE_PADDING,
  LANE_STRIP,
  swimlanesBox,
  type LaneRef,
  type Point
} from './geometry.js';
import { settle } from './settle.js';

const sameLane = (a: LaneRef | null, b: LaneRef | null) =>
  a?.setId === b?.setId && a?.laneId === b?.laneId;

/** Cards that were put somewhere: where each is now, and which one leads. */
export interface Drop {
  moves: { id: string; at: Point }[];
  leadId: string;
  sizeOf: SizeOf;
}

/** The lane cards go to; `to` is null for outside every lane. */
export interface Landing {
  to: LaneRef | null;
}

/** Node ids from top to bottom, then left to right. */
function inReadingOrder(draft: Draft, ids: readonly string[]): string[] {
  const at = (id: string) => draft.positions.get(id)!;
  return [...ids].sort((a, b) => at(a).y - at(b).y || at(a).x - at(b).x);
}

/**
 * Where moved cards go, with the draft holding their new positions. Null when
 * every one is still where it belongs; else all go where the lead card is.
 */
function landing(draft: Draft, ids: readonly string[], leadId: string): Landing | null {
  if (ids.every((id) => sameLane(laneOf(draft, id), laneUnder(draft, id)))) return null;
  return { to: laneUnder(draft, leadId) };
}

/** A draft with the moved cards at their new places; null when the lead is not among them. */
function moved(workflow: Workflow, args: Drop): { draft: Draft; ids: string[] } | null {
  const draft = draftOf(workflow, args.sizeOf);
  const moves = args.moves.filter(
    ({ id, at }) => draft.positions.has(id) && Number.isFinite(at.x) && Number.isFinite(at.y)
  );
  if (!moves.some(({ id }) => id === args.leadId)) return null;
  for (const { id, at } of moves) draft.positions.set(id, { x: at.x, y: at.y });
  return { draft, ids: moves.map(({ id }) => id) };
}

/**
 * What a drop here would do to the lanes: the lane the cards would go to (null
 * for outside), or null when no card would change lanes. For drag feedback, with
 * the same rule as {@link dropCards}.
 */
export function previewDrop(workflow: Workflow, args: Drop): Landing | null {
  const found = moved(workflow, args);
  if (!found) return null;
  const { draft, ids } = found;
  const land = landing(draft, ids, args.leadId);
  return land && !ids.every((id) => sameLane(laneOf(draft, id), land.to)) ? land : null;
}

/**
 * After a drag. When every moved card is still where it belongs, nobody changes
 * lanes. Else all go where the lead card is, and keep their arrangement.
 */
export function dropCards(workflow: Workflow, args: Drop): Workflow {
  const found = moved(workflow, args);
  if (!found) return workflow;
  const { draft, ids } = found;
  const before = draftOf(workflow, args.sizeOf);
  const land = landing(draft, ids, args.leadId);
  if (land) assign(draft, ids, land.to);
  const touched = ids.flatMap((id) => laneOf(draft, id)?.setId ?? []);
  settle(draft, before, touched, new Set(ids));
  return commit(workflow, draft);
}

/**
 * For a menu or an agent: the top of the lane, x kept where the set is long
 * enough, the nearest free place.
 */
export function putInLane(
  workflow: Workflow,
  args: { nodeIds: string[]; setId: string; laneId: string; sizeOf: SizeOf }
): Workflow {
  const draft = draftOf(workflow, args.sizeOf);
  const set = draft.sets.get(args.setId);
  const lane = findLane(draft, args);
  if (!set || !lane) return workflow;
  const ids = [...new Set(args.nodeIds)].filter(
    (id) => draft.positions.has(id) && !lane.nodes.includes(id)
  );
  if (ids.length === 0) return workflow;
  const before = copyDraft(draft);
  const [x] = set.at;
  const left = gridUp(x + LANE_STRIP + LANE_PADDING);
  const top = gridUp(laneBoxes(set).get(args.laneId)!.top + LANE_PADDING);

  for (const id of inReadingOrder(draft, ids)) {
    const others = lane.nodes
      .filter((other) => draft.positions.has(other))
      .map((other) => cardBox(draft, other));
    const right = gridDown(x + set.length - LANE_PADDING - args.sizeOf(id).width);
    const at = draft.positions.get(id)!;
    draft.positions.set(id, { x: Math.max(left, Math.min(at.x, right)), y: top });
    moveNode(draft, id, 0, clearDy([cardBox(draft, id)], others, top));
    assign(draft, [id], args);
  }
  settle(draft, before, [args.setId]);
  return commit(workflow, draft);
}

/** For a menu or an agent: just below the set the card was in, x kept. */
export function takeOutOfLanes(
  workflow: Workflow,
  args: { nodeIds: string[]; sizeOf: SizeOf }
): Workflow {
  const draft = draftOf(workflow, args.sizeOf);
  const ids = [...new Set(args.nodeIds)].filter(
    (id) => draft.positions.has(id) && laneOf(draft, id)
  );
  for (const id of inReadingOrder(draft, ids)) {
    const set = draft.sets.get(laneOf(draft, id)!.setId)!;
    const top = gridUp(swimlanesBox(set).bottom + LANE_PADDING);
    const others = [
      ...[...draft.sets.values()].map(swimlanesBox),
      ...looseNodes(draft).map((other) => cardBox(draft, other))
    ];
    assign(draft, [id], null);
    draft.positions.set(id, { x: draft.positions.get(id)!.x, y: top });
    moveNode(draft, id, 0, clearDy([cardBox(draft, id)], others, top));
  }
  return commit(workflow, draft);
}

/**
 * Cards that became larger where they are: their lanes grow to hold them. No
 * card changes lanes. `grown` names those that were on the canvas smaller: one
 * of them in no lane moves off the lanes it now covers.
 */
export function growLanes(
  workflow: Workflow,
  args: { nodeIds: string[]; sizeOf: SizeOf; grown?: string[] }
): Workflow {
  const draft = draftOf(workflow, args.sizeOf);
  const before = copyDraft(draft);
  const touched = args.nodeIds.flatMap((id) => laneOf(draft, id)?.setId ?? []);
  settle(draft, before, touched, new Set(), new Set(args.grown));
  return commit(workflow, draft);
}

/**
 * On load, position wins over the lists: every card joins the lane its centre is
 * on, or leaves. No position or size changes.
 */
export function adoptPositions(workflow: Workflow, args: { sizeOf: SizeOf }): Workflow {
  const draft = draftOf(workflow, args.sizeOf);
  for (const id of draft.positions.keys()) {
    const on = laneUnder(draft, id);
    if (!sameLane(laneOf(draft, id), on)) assign(draft, [id], on);
  }
  return commit(workflow, draft);
}

/** A swapped node takes the old one's place in its lane. */
export function followSwimlaneSwap(
  workflow: Workflow,
  args: { from: string; to: string }
): Workflow {
  const draft = draftOf(workflow, NO_SIZES);
  const { from, to } = args;
  const on = laneOf(draft, from);
  if (!on || from === to) return workflow;
  assign(draft, [to], null);
  const lane = findLane(draft, on)!;
  lane.nodes = lane.nodes.map((id) => (id === from ? to : id));
  return commit(workflow, draft);
}

/**
 * For a layout: cards at new places and lanes at new sizes, all at once, then
 * settled. No card changes lanes.
 */
export function placeCards(
  workflow: Workflow,
  args: {
    moves: { id: string; at: Point }[];
    sets: { id: string; length: number; lanes: { id: string; size: number }[] }[];
    sizeOf: SizeOf;
  }
): Workflow {
  const draft = draftOf(workflow, args.sizeOf);
  const before = copyDraft(draft);
  for (const { id, length, lanes } of args.sets) {
    const set = draft.sets.get(id);
    if (!set) continue;
    set.length = length;
    for (const lane of set.lanes) {
      lane.size = lanes.find((entry) => entry.id === lane.id)?.size ?? lane.size;
    }
  }
  const moved = new Set<string>();
  for (const { id, at } of args.moves) {
    const was = draft.positions.get(id);
    if (!was || (was.x === at.x && was.y === at.y)) continue;
    draft.positions.set(id, { x: at.x, y: at.y });
    moved.add(id);
  }
  const touched = args.sets.map(({ id }) => id).filter((id) => draft.sets.has(id));
  settle(draft, before, touched, moved);
  return commit(workflow, draft);
}
