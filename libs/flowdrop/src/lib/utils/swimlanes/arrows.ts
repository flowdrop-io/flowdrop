/**
 * Where the arrow keys take the selected cards. A step up or down that would
 * leave a lane goes to the next one, and a loose card that steps onto a set goes
 * into it: by small steps a card would otherwise only make its lane grow.
 *
 * @module utils/swimlanes/arrows
 */

import type { Box } from '../../layout/arrange.js';
import { LAYOUT_GRID } from '../../layout/types.js';
import type { Workflow } from '../../types/index.js';
import { cardBox, draftOf, laneOf, type Draft, type SizeOf } from './draft.js';
import {
  laneBoxes,
  LANE_PADDING,
  LANE_STRIP,
  overlaps,
  swimlanesBox,
  type Point
} from './geometry.js';

/** The top for a card that enters a lane: inside it, its centre too. */
function enter(lane: Box, height: number, from: 'above' | 'below'): number {
  const top = lane.top + LANE_PADDING;
  return from === 'above'
    ? Math.min(top, lane.bottom - height / 2 - 1)
    : Math.max(top, lane.bottom - LANE_PADDING - height);
}

/** A card in a lane: on to the next lane, or out of the set, once it leaves its room. */
function leaving(draft: Draft, leadId: string, to: Box, dy: number): Point | null {
  const on = laneOf(draft, leadId);
  const set = on && draft.sets.get(on.setId);
  if (!on || !set || !dy) return null;
  const boxes = [...laneBoxes(set).values()];
  const i = set.lanes.findIndex((lane) => lane.id === on.laneId);
  const room = boxes[i];
  const out = dy < 0 ? to.top < room.top + LANE_PADDING : to.bottom > room.bottom - LANE_PADDING;
  if (!out) return null;
  const height = to.bottom - to.top;
  const next = boxes[i + Math.sign(dy)];
  if (next) return { x: to.left, y: enter(next, height, dy < 0 ? 'below' : 'above') };
  const all = swimlanesBox(set);
  return { x: to.left, y: dy < 0 ? all.top - LAYOUT_GRID - height : all.bottom + LAYOUT_GRID };
}

/** A loose card that steps onto a set: into the lane it comes to. */
function entering(draft: Draft, leadId: string, from: Box, to: Box, by: Point): Point | null {
  if (laneOf(draft, leadId)) return null;
  const set = [...draft.sets.values()].find(
    (candidate) => overlaps(to, swimlanesBox(candidate)) && !overlaps(from, swimlanesBox(candidate))
  );
  if (!set) return null;
  const all = swimlanesBox(set);
  const boxes = [...laneBoxes(set).values()];
  const height = to.bottom - to.top;
  if (by.y > 0) return { x: to.left, y: enter(boxes[0], height, 'above') };
  if (by.y < 0) return { x: to.left, y: enter(boxes[boxes.length - 1], height, 'below') };
  const x =
    by.x > 0
      ? all.left + LANE_STRIP + LANE_PADDING
      : all.right - LANE_PADDING - (to.right - to.left);
  return { x, y: to.top };
}

/**
 * The new places of the selected cards after one arrow. The lead card decides;
 * the others keep their arrangement with it.
 */
export function arrowMoves(
  workflow: Workflow,
  args: { ids: string[]; leadId: string; by: Point; sizeOf: SizeOf }
): { id: string; at: Point }[] {
  const { by, leadId } = args;
  const draft = draftOf(workflow, args.sizeOf);
  const ids = args.ids.filter((id) => draft.positions.has(id));
  if (!ids.includes(leadId)) return [];
  const from = cardBox(draft, leadId);
  const to = {
    left: from.left + by.x,
    top: from.top + by.y,
    right: from.right + by.x,
    bottom: from.bottom + by.y
  };
  const jump = leaving(draft, leadId, to, by.y) ?? entering(draft, leadId, from, to, by);
  const dx = by.x + (jump ? jump.x - to.left : 0);
  const dy = by.y + (jump ? jump.y - to.top : 0);
  return ids.map((id) => {
    const at = draft.positions.get(id)!;
    return { id, at: { x: at.x + dx, y: at.y + dy } };
  });
}
