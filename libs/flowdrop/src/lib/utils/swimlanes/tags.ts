/**
 * Where the names of a set go when its own are out of view. Positions are in
 * screen px from the canvas's top-left corner: the tags keep their size at any
 * zoom.
 *
 * @module utils/swimlanes/tags
 */

import type { WorkflowSwimlanes } from '../../types/index.js';
import { LANE_PADDING, LANE_TITLE, laneBoxes, swimlanesBox } from './geometry.js';

export const TAG_HEIGHT = 22;
const TAG_MIN_WIDTH = 32;
const TAG_MAX_WIDTH = 200;

export interface TagView {
  /** The viewport of the canvas. */
  x: number;
  y: number;
  zoom: number;
  width: number;
  height: number;
}

/** What covers the canvas at its edges, which tags keep clear of. */
export interface TagInset {
  left: number;
  top: number;
  bottom: number;
  /** How far the toolbar in the top left corner reaches, when there is one. */
  toolbar?: { right: number; bottom: number };
}

export interface TagSpot {
  x: number;
  y: number;
  maxWidth: number;
}

export interface SetTags {
  title: TagSpot | null;
  /** By lane id; a lane without a label has none. */
  lanes: Map<string, TagSpot>;
}

export function swimlaneTags(set: WorkflowSwimlanes, view: TagView, inset: TagInset): SetTags {
  const sx = (x: number) => x * view.zoom + view.x;
  const sy = (y: number) => y * view.zoom + view.y;
  const box = swimlanesBox(set);
  const [left, right, top, bottom] = [sx(box.left), sx(box.right), sy(box.top), sy(box.bottom)];
  const floor = view.height - inset.bottom;
  const result: SetTags = { title: null, lanes: new Map() };
  if (right <= inset.left || left >= view.width || bottom <= inset.top || top >= floor) {
    return result;
  }

  // Out of view: where the name starts is past the left edge, the bar above the
  // top one, or the name behind the toolbar.
  const start = left + (LANE_PADDING / 2) * view.zoom;
  const middle = top + (LANE_TITLE / 2) * view.zoom;
  const under = (x: number, y: number) =>
    !!inset.toolbar && x < inset.toolbar.right && y < inset.toolbar.bottom;
  /** The first row free at `x`. */
  const ceiling = (x: number) =>
    under(x, inset.top) ? inset.toolbar!.bottom + (inset.top || 0) : inset.top;
  const nameGone = start < inset.left;
  const barGone = middle < inset.top;
  const hidden = under(Math.max(start, inset.left), middle);
  const spot = (x: number, y: number): TagSpot | null => {
    const maxWidth = Math.min(TAG_MAX_WIDTH, right - x);
    return maxWidth < TAG_MIN_WIDTH ? null : { x, y, maxWidth };
  };

  if (nameGone || barGone || hidden) {
    const x = Math.max(inset.left, left);
    const centred = top + (LANE_TITLE * view.zoom - TAG_HEIGHT) / 2;
    const y = barGone || hidden ? ceiling(x) : centred;
    if (y + TAG_HEIGHT <= bottom) result.title = spot(x, y);
  }
  if (!nameGone) return result;

  const below = result.title ? result.title.y + TAG_HEIGHT + 2 : ceiling(inset.left);
  const boxes = laneBoxes(set);
  for (const lane of set.lanes) {
    if (!lane.label) continue;
    const rows = boxes.get(lane.id)!;
    const from = Math.max(sy(rows.top), below);
    const to = Math.min(sy(rows.bottom), floor);
    if (to - from < TAG_HEIGHT) continue;
    const at = spot(inset.left, (from + to - TAG_HEIGHT) / 2);
    if (at) result.lanes.set(lane.id, at);
  }
  return result;
}
