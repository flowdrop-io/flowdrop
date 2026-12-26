/**
 * The edits of the lanes themselves. Each is one user action:
 * `(workflow, args) => workflow`, returning the workflow itself when there is
 * nothing to do or the edit is refused. The edits of the cards on them are in
 * `cards.ts`. Edits that place cards take `sizeOf`, the size of each card.
 *
 * @module utils/swimlanes/edits
 */

import type { Box } from '../../layout/arrange.js';
import type { Workflow, WorkflowLane, WorkflowSwimlanes } from '../../types/index.js';
import { isConfigKey } from '../bus/names.js';
import {
  assign,
  cardBox,
  commit,
  copyDraft,
  draftOf,
  findLane,
  laneUnder,
  looseNodes,
  moveNode,
  NO_SIZES,
  setNodes,
  type Draft,
  type SizeOf
} from './draft.js';
import {
  centreOf,
  gridDown,
  gridRound,
  gridUp,
  laneBoxes,
  LANE_PADDING,
  LANE_STRIP,
  LANE_TITLE,
  MIN_LANE_SIZE,
  MIN_SET_LENGTH,
  overlaps,
  swimlanesBox
} from './geometry.js';
import { storedSwimlanes } from './read.js';
import { settle } from './settle.js';
import { putSwimlanes } from './write.js';

/** Change one set in a draft, settle and write. `change` returns false to refuse. */
function edit(
  workflow: Workflow,
  setId: string,
  sizeOf: SizeOf,
  change: (draft: Draft, set: WorkflowSwimlanes) => boolean
): Workflow {
  const draft = draftOf(workflow, sizeOf);
  const set = draft.sets.get(setId);
  if (!set) return workflow;
  const before = copyDraft(draft);
  if (!change(draft, set)) return workflow;
  settle(draft, before, [setId]);
  return commit(workflow, draft);
}

/** Change the rows of a set; the cards of each row go where it goes. */
function restack(draft: Draft, set: WorkflowSwimlanes, change: () => void): void {
  const before = laneBoxes(set);
  change();
  const after = laneBoxes(set);
  for (const lane of set.lanes) {
    const was = before.get(lane.id);
    if (!was) continue;
    const dy = after.get(lane.id)!.top - was.top;
    for (const id of lane.nodes) moveNode(draft, id, 0, dy);
  }
}

/** Loose cards whose centre is now on a lane of the set join it. */
function capture(draft: Draft, setId: string): void {
  for (const id of looseNodes(draft)) {
    const on = laneUnder(draft, id);
    if (on?.setId === setId) assign(draft, [id], on);
  }
}

/** A set with one lane around the loose cards whose centre is in the box. */
export function addSwimlanes(
  workflow: Workflow,
  args: {
    setId: string;
    label: string;
    lane: { id: string; label: string };
    box: { x: number; y: number; width: number; height: number };
    sizeOf: SizeOf;
  }
): Workflow {
  const { setId, lane } = args;
  const { x, y, width, height } = args.box;
  if (!isConfigKey(setId) || Object.hasOwn(storedSwimlanes(workflow), setId)) return workflow;
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return workflow;
  if (!lane.id) return workflow;

  const draft = draftOf(workflow, args.sizeOf);
  const box: Box = { left: x, top: y, right: x + width, bottom: y + height };
  if ([...draft.sets.values()].some((set) => overlaps(swimlanesBox(set), box))) return workflow;
  const before = copyDraft(draft);

  const joining = looseNodes(draft).filter((id) => {
    const centre = centreOf(cardBox(draft, id));
    return (
      centre.x >= box.left && centre.x < box.right && centre.y >= box.top && centre.y < box.bottom
    );
  });
  // The set takes the box, and more where its cards need it: they do not move.
  const cards = joining.map((id) => cardBox(draft, id));
  const left = gridDown(Math.min(x, ...cards.map((card) => card.left - LANE_PADDING - LANE_STRIP)));
  const top = gridDown(Math.min(y, ...cards.map((card) => card.top - LANE_PADDING - LANE_TITLE)));
  const right = Math.max(box.right, ...cards.map((card) => card.right + LANE_PADDING));
  const bottom = Math.max(box.bottom, ...cards.map((card) => card.bottom + LANE_PADDING));
  draft.sets.set(setId, {
    label: args.label,
    at: [left, top],
    length: gridUp(Math.max(MIN_SET_LENGTH, right - left)),
    lanes: [
      {
        id: lane.id,
        label: lane.label,
        size: gridUp(Math.max(MIN_LANE_SIZE, bottom - top - LANE_TITLE)),
        nodes: joining
      }
    ]
  });
  settle(draft, before, [setId]);
  return commit(workflow, draft);
}

/** A new lane, at the bottom unless `index` says where. */
export function addLane(
  workflow: Workflow,
  args: { setId: string; lane: { id: string; label: string }; index?: number; sizeOf: SizeOf }
): Workflow {
  return edit(workflow, args.setId, args.sizeOf, (draft, set) => {
    const { id, label } = args.lane;
    const index = args.index ?? set.lanes.length;
    if (!id || set.lanes.some((lane) => lane.id === id)) return false;
    if (!Number.isInteger(index) || index < 0 || index > set.lanes.length) return false;
    const lane: WorkflowLane = { id, label, size: MIN_LANE_SIZE, nodes: [] };
    restack(draft, set, () => set.lanes.splice(index, 0, lane));
    return true;
  });
}

/** Its space and cards go to the lane above, or below for the first one. No card moves. */
export function removeLane(workflow: Workflow, args: { setId: string; laneId: string }): Workflow {
  const draft = draftOf(workflow, NO_SIZES);
  const set = draft.sets.get(args.setId);
  const index = set?.lanes.findIndex((lane) => lane.id === args.laneId) ?? -1;
  if (!set || index < 0) return workflow;
  if (set.lanes.length === 1) return removeSwimlanes(workflow, args);
  const [gone] = set.lanes.splice(index, 1);
  const heir = set.lanes[Math.max(0, index - 1)];
  heir.size += gone.size;
  heir.nodes.push(...gone.nodes);
  // No node moved, so no bus does: the lane that takes the room grows over it.
  return commit(workflow, draft, 'stay');
}

export function removeSwimlanes(workflow: Workflow, args: { setId: string }): Workflow {
  return draftOf(workflow, NO_SIZES).sets.has(args.setId)
    ? putSwimlanes(workflow, args.setId, undefined)
    : workflow;
}

export function renameSwimlanes(
  workflow: Workflow,
  args: { setId: string; label: string }
): Workflow {
  const draft = draftOf(workflow, NO_SIZES);
  const set = draft.sets.get(args.setId);
  const label = args.label.trim();
  if (!set || !label) return workflow;
  set.label = label;
  return commit(workflow, draft);
}

export function renameLane(
  workflow: Workflow,
  args: { setId: string; laneId: string; label: string }
): Workflow {
  const draft = draftOf(workflow, NO_SIZES);
  const lane = findLane(draft, args);
  const label = args.label.trim();
  if (!lane || !label) return workflow;
  lane.label = label;
  return commit(workflow, draft);
}

/** Lanes swap places with their cards. */
export function reorderLane(
  workflow: Workflow,
  args: { setId: string; laneId: string; index: number; sizeOf: SizeOf }
): Workflow {
  return edit(workflow, args.setId, args.sizeOf, (draft, set) => {
    const { index } = args;
    const from = set.lanes.findIndex((lane) => lane.id === args.laneId);
    if (from < 0 || index === from) return false;
    if (!Number.isInteger(index) || index < 0 || index >= set.lanes.length) return false;
    restack(draft, set, () => set.lanes.splice(index, 0, ...set.lanes.splice(from, 1)));
    return true;
  });
}

/** Put a set's corner somewhere else, its cards along. */
function shift(draft: Draft, set: WorkflowSwimlanes, at: [number, number]): void {
  const [x, y] = set.at;
  set.at = at;
  for (const id of setNodes(draft, set)) moveNode(draft, id, at[0] - x, at[1] - y);
}

/**
 * A set and its cards moved, whatever lies there: to show a move that
 * {@link moveSwimlanes} refuses. Not for saving.
 */
export function slideSwimlanes(
  workflow: Workflow,
  args: { setId: string; by: { x: number; y: number }; sizeOf: SizeOf }
): Workflow {
  const draft = draftOf(workflow, args.sizeOf);
  const set = draft.sets.get(args.setId);
  if (!set) return workflow;
  shift(draft, set, [gridRound(set.at[0] + args.by.x), gridRound(set.at[1] + args.by.y)]);
  return commit(workflow, draft);
}

/** Move a set; its cards go along and loose cards now covered join. */
export function moveSwimlanes(
  workflow: Workflow,
  args: { setId: string; by: { x: number; y: number }; sizeOf: SizeOf }
): Workflow {
  return edit(workflow, args.setId, args.sizeOf, (draft, set) => {
    const { by } = args;
    // A move of nothing must not snap a set that is off the grid.
    if (!by.x && !by.y) return false;
    const [x, y] = set.at;
    const at: [number, number] = [gridRound(x + by.x), gridRound(y + by.y)];
    if (!at.every(Number.isFinite) || (at[0] === x && at[1] === y)) return false;
    shift(draft, set, at);
    const box = swimlanesBox(set);
    const others = [...draft.sets].filter(([id]) => id !== args.setId);
    if (others.some(([, other]) => overlaps(box, swimlanesBox(other)))) return false;
    capture(draft, args.setId);
    return true;
  });
}

/** Never smaller than the cards of the lane need; the lanes below move with it. */
export function resizeLane(
  workflow: Workflow,
  args: { setId: string; laneId: string; size: number; sizeOf: SizeOf }
): Workflow {
  return edit(workflow, args.setId, args.sizeOf, (draft, set) => {
    const lane = set.lanes.find((candidate) => candidate.id === args.laneId);
    if (!lane || !Number.isFinite(args.size) || args.size === lane.size) return false;
    const { top } = laneBoxes(set).get(lane.id)!;
    const need = lane.nodes
      .filter((id) => draft.positions.has(id))
      .map((id) => cardBox(draft, id).bottom + LANE_PADDING - top);
    const size = gridUp(Math.max(MIN_LANE_SIZE, args.size, ...need));
    if (size === lane.size) return false;
    restack(draft, set, () => (lane.size = size));
    capture(draft, args.setId);
    return true;
  });
}

/** The length of all lanes: never shorter than the cards need, and it stops at another set. */
export function resizeSwimlanes(
  workflow: Workflow,
  args: { setId: string; length: number; sizeOf: SizeOf }
): Workflow {
  return edit(workflow, args.setId, args.sizeOf, (draft, set) => {
    if (!Number.isFinite(args.length) || args.length === set.length) return false;
    const [x] = set.at;
    const need = setNodes(draft, set).map((id) => cardBox(draft, id).right + LANE_PADDING - x);
    let length = gridUp(Math.max(MIN_SET_LENGTH, args.length, ...need));
    if (length > set.length) {
      const box = swimlanesBox(set);
      const stops = [...draft.sets.values()]
        .map(swimlanesBox)
        .filter((other) => other.left >= box.right)
        .filter((other) => other.top < box.bottom && other.bottom > box.top)
        .map((other) => gridDown(other.left - x));
      length = Math.max(set.length, Math.min(length, ...stops));
    }
    if (length === set.length) return false;
    set.length = length;
    capture(draft, args.setId);
    return true;
  });
}
