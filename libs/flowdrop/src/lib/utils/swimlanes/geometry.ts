/**
 * Where lanes and the cards on them are, in flow units. No DOM: card sizes come
 * from the caller.
 *
 * @module utils/swimlanes/geometry
 */

import type { WorkflowSwimlanes } from '../../types/index.js';
import type { Box } from '../../layout/arrange.js';
import { LAYOUT_GRID } from '../../layout/types.js';

/** The strip with the lane names, left of the cards. */
export const LANE_STRIP = 120;
/** The bar with the name of the set, above the lanes. */
export const LANE_TITLE = 40;
/** The air between the edge of a lane and its cards. */
export const LANE_PADDING = 20;
export const MIN_LANE_SIZE = 100;
/** The shortest a set can be made. */
export const MIN_SET_LENGTH = LANE_STRIP + MIN_LANE_SIZE;
/** Air between a set and what lies below it. */
export const SET_GAP = 40;

export const gridUp = (value: number) => Math.ceil(value / LAYOUT_GRID) * LAYOUT_GRID;
export const gridDown = (value: number) => Math.floor(value / LAYOUT_GRID) * LAYOUT_GRID;
export const gridRound = (value: number) => Math.round(value / LAYOUT_GRID) * LAYOUT_GRID;

export interface Point {
  x: number;
  y: number;
}

/** The whole set, title bar included. */
export function swimlanesBox(set: WorkflowSwimlanes): Box {
  const [left, top] = set.at;
  const height = set.lanes.reduce((sum, lane) => sum + lane.size, LANE_TITLE);
  return { left, top, right: left + set.length, bottom: top + height };
}

/** The rows of a set by lane id, name strip included. */
export function laneBoxes(set: WorkflowSwimlanes): Map<string, Box> {
  const [left, setTop] = set.at;
  let top = setTop + LANE_TITLE;
  return new Map(
    set.lanes.map((lane) => {
      const box = { left, top, right: left + set.length, bottom: top + lane.size };
      top = box.bottom;
      return [lane.id, box];
    })
  );
}

export interface LaneRef {
  setId: string;
  laneId: string;
}

/**
 * The lane a point is on, over all sets; the line between two lanes belongs to
 * the lower one. A card is on a lane when its centre is.
 */
export function laneAt(sets: ReadonlyMap<string, WorkflowSwimlanes>, point: Point): LaneRef | null {
  for (const [setId, set] of sets) {
    for (const [laneId, { left, top, right, bottom }] of laneBoxes(set)) {
      if (point.x >= left && point.x < right && point.y >= top && point.y < bottom) {
        return { setId, laneId };
      }
    }
  }
  return null;
}

export const centreOf = (box: Box): Point => ({
  x: (box.left + box.right) / 2,
  y: (box.top + box.bottom) / 2
});

/** Whether two boxes share some area; touching does not count. */
export const overlaps = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * How far to move a block straight up or down so that it has a grid step of air
 * to every other box: the shortest way, down on a tie, its top not above
 * `minTop`. Zero when nothing lies on it, as coming close is fine.
 */
export function clearDy(block: readonly Box[], others: readonly Box[], minTop: number): number {
  if (!block.some((a) => others.some((b) => overlaps(a, b)))) return 0;
  const top = Math.min(...block.map((a) => a.top));
  const near = others.map((b) => ({
    left: b.left - LAYOUT_GRID,
    right: b.right + LAYOUT_GRID,
    top: b.top - LAYOUT_GRID,
    bottom: b.bottom + LAYOUT_GRID
  }));
  const free = (dy: number) =>
    block.every((a) =>
      near.every((b) => !overlaps({ ...a, top: a.top + dy, bottom: a.bottom + dy }, b))
    );
  const ways = block.flatMap((a) =>
    near.flatMap((b) => [
      gridUp(top + b.bottom - a.top) - top,
      gridDown(top + b.top - a.bottom) - top
    ])
  );
  ways.sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
  // Below the lowest box there is always room.
  return ways.find((dy) => top + dy >= minTop && free(dy)) ?? 0;
}
