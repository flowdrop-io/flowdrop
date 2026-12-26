/**
 * Editing lanes by their parts: what a drag or a key on a part asks for, and
 * what that would give. Nothing is saved here.
 *
 * @module utils/swimlanes/gesture
 */

import type { Workflow, WorkflowSwimlanes } from '../../types/index.js';
import type { SizeOf } from './draft.js';
import {
  moveSwimlanes,
  reorderLane,
  resizeLane,
  resizeSwimlanes,
  slideSwimlanes
} from './edits.js';
import { gridRound, laneBoxes, type Point } from './geometry.js';
import { readSwimlanes } from './read.js';

/** The part of a set that is held: its title bar, a lane's name or lower edge, the right edge. */
export type LaneGrab =
  | { kind: 'title'; setId: string }
  | { kind: 'name'; setId: string; laneId: string }
  | { kind: 'edge'; setId: string; laneId: string }
  | { kind: 'end'; setId: string };

/** One change of a set, as the store takes it. */
export type LaneAction =
  | { kind: 'move'; setId: string; by: Point }
  | { kind: 'order'; setId: string; laneId: string; index: number }
  | { kind: 'size'; setId: string; laneId: string; size: number }
  | { kind: 'length'; setId: string; length: number };

/** The change a drag by `delta` (flow units) asks for, of the set as it was. */
export function dragAction(set: WorkflowSwimlanes, grab: LaneGrab, delta: Point): LaneAction {
  const { setId } = grab;
  if (grab.kind === 'title') return { kind: 'move', setId, by: delta };
  if (grab.kind === 'end') return { kind: 'length', setId, length: set.length + delta.x };
  const { laneId } = grab;
  const i = set.lanes.findIndex((lane) => lane.id === laneId);
  if (grab.kind === 'edge') {
    return { kind: 'size', setId, laneId, size: set.lanes[i].size + delta.y };
  }
  // The lane goes after those whose middle its own has passed.
  const middles = [...laneBoxes(set).values()].map((box) => (box.top + box.bottom) / 2);
  const index = middles.filter((middle, k) => k !== i && middle < middles[i] + delta.y).length;
  return { kind: 'order', setId, laneId, index };
}

/** The workflow after an action, or itself when the store would refuse it. */
export function applyLaneAction(workflow: Workflow, action: LaneAction, sizeOf: SizeOf): Workflow {
  if (action.kind === 'move') return moveSwimlanes(workflow, { ...action, sizeOf });
  if (action.kind === 'order') return reorderLane(workflow, { ...action, sizeOf });
  if (action.kind === 'size') return resizeLane(workflow, { ...action, sizeOf });
  return resizeSwimlanes(workflow, { ...action, sizeOf });
}

export interface LanePreview {
  workflow: Workflow;
  /** A move onto another set, shown where it is held and not to be kept. */
  refused: boolean;
}

/** What to show while an action is being dragged. */
export function previewAction(workflow: Workflow, action: LaneAction, sizeOf: SizeOf): LanePreview {
  const next = applyLaneAction(workflow, action, sizeOf);
  if (action.kind !== 'move' || next !== workflow) return { workflow: next, refused: false };
  const at = readSwimlanes(workflow).get(action.setId)?.at;
  const moved =
    !!at && (gridRound(at[0] + action.by.x) !== at[0] || gridRound(at[1] + action.by.y) !== at[1]);
  return moved
    ? { workflow: slideSwimlanes(workflow, { ...action, sizeOf }), refused: true }
    : { workflow, refused: false };
}
