/**
 * The box of a new set while it is drawn.
 *
 * @module utils/swimlanes/pen
 */

import type { Box } from '../../layout/arrange.js';
import type { Workflow } from '../../types/index.js';
import type { SizeOf } from './draft.js';
import { addSwimlanes } from './edits.js';
import { gridRound, swimlanesBox, type Point } from './geometry.js';
import { swimlanesId } from './names.js';
import { readSwimlanes, storedSwimlanes } from './read.js';

/** Smaller than this, in flow units, is a slip of the hand. */
const MIN_WIDTH = 100;
const MIN_HEIGHT = 60;

export interface PenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The box between two corners, on the grid. */
export function penBox(a: Point, b: Point): PenBox {
  const [left, right] = [gridRound(a.x), gridRound(b.x)].sort((m, n) => m - n);
  const [top, bottom] = [gridRound(a.y), gridRound(b.y)].sort((m, n) => m - n);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export const tooSmall = ({ width, height }: PenBox) => width < MIN_WIDTH || height < MIN_HEIGHT;

/**
 * The set this box would make, which may be larger, and the cards that would
 * join it. Null when it is refused.
 */
export function penPreview(
  workflow: Workflow,
  box: PenBox,
  sizeOf: SizeOf
): { box: Box; joins: string[] } | null {
  const setId = swimlanesId(Object.keys(storedSwimlanes(workflow)));
  const lane = { id: 'lane', label: '' };
  const next = addSwimlanes(workflow, { setId, label: '', lane, box, sizeOf });
  const set = next === workflow ? undefined : readSwimlanes(next).get(setId);
  return set ? { box: swimlanesBox(set), joins: set.lanes[0].nodes } : null;
}
