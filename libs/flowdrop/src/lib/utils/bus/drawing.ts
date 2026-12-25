/**
 * Drawing a bus, as a reducer: a freehand drag that makes corners by itself,
 * clicking corner by corner, and arrow keys. Also used to drag an end of an
 * existing bus, which goes on drawing from there.
 *
 * @module utils/bus/drawing
 */

import type { BusPoint } from '../../types/index.js';
import { BUS_MIN_LENGTH, pathLength, samePoint, snapPoint, stepLast, tidyPath } from './path.js';

export interface BusDrawing {
  /** The corners placed so far. */
  points: BusPoint[];
  /** Axis of the piece a drag is making: 0 horizontal, 1 vertical. */
  axis: 0 | 1 | null;
  /** The loose end that follows the pointer. */
  cursor: BusPoint | null;
}

export type BusDrawingAction =
  /** The pointer went down; starts the path when there is none. */
  | { type: 'press'; at: BusPoint }
  /** The pointer moved while down. */
  | { type: 'drag'; at: BusPoint }
  /** The pointer came up after a drag. */
  | { type: 'release' }
  /** The pointer moved while up, between clicks. */
  | { type: 'hover'; at: BusPoint }
  /** A click places the next corner. */
  | { type: 'click'; at: BusPoint }
  /** An arrow key, in grid steps. */
  | { type: 'step'; dx: number; dy: number };

export const EMPTY_DRAWING: BusDrawing = { points: [], axis: null, cursor: null };

/** Distances, in flow pixels, that decide what a drag means. */
const BACK_AT_CORNER = 15;
const FIRST_PIECE = 20;
const TURN = 30;

/** The point straight along the longer axis from the last corner towards `at`. */
function orthogonal(last: BusPoint, at: BusPoint): BusPoint {
  const to = snapPoint(at);
  return Math.abs(to[0] - last[0]) >= Math.abs(to[1] - last[1])
    ? [to[0], last[1]]
    : [last[0], to[1]];
}

function along(from: BusPoint, to: BusPoint, axis: 0 | 1): BusPoint {
  const point: BusPoint = [from[0], from[1]];
  point[axis] = to[axis];
  return point;
}

/** Follow the pointer; moving well off the current piece makes a corner. */
function drag(state: BusDrawing, at: BusPoint): BusDrawing {
  if (state.points.length === 0) return state;
  const to = snapPoint(at);
  let points = state.points;
  let axis = state.axis;
  let last = points[points.length - 1];
  const distance = () => [Math.abs(to[0] - last[0]), Math.abs(to[1] - last[1])];
  let d = distance();

  // Back at the last corner: take it away again.
  if (points.length > 1 && axis !== null && d[0] < BACK_AT_CORNER && d[1] < BACK_AT_CORNER) {
    points = points.slice(0, -1);
    axis = axis === 0 ? 1 : 0;
    last = points[points.length - 1];
    d = distance();
  }

  if (axis === null) {
    const longer = d[0] >= d[1] ? 0 : 1;
    if (d[longer] < FIRST_PIECE) return { points, axis, cursor: along(last, to, longer) };
    axis = longer;
  }

  const other = axis === 0 ? 1 : 0;
  if (d[other] >= TURN && d[axis] >= FIRST_PIECE) {
    const corner = along(last, to, axis);
    return { points: [...points, corner], axis: other, cursor: along(corner, to, other) };
  }
  if (d[other] >= TURN) return { points, axis: other, cursor: along(last, to, other) };
  return { points, axis, cursor: along(last, to, axis) };
}

/** The corners with `point` added, unless it is where the path already ends. */
function place(points: BusPoint[], point: BusPoint | null): BusPoint[] {
  return point && !samePoint(point, points[points.length - 1]) ? [...points, point] : points;
}

export function drawBus(state: BusDrawing, action: BusDrawingAction): BusDrawing {
  const last = state.points[state.points.length - 1];
  switch (action.type) {
    case 'press':
      return last ? state : { ...EMPTY_DRAWING, points: [snapPoint(action.at)] };
    case 'drag':
      return drag(state, action.at);
    case 'release':
      return last ? { points: place(state.points, state.cursor), axis: null, cursor: null } : state;
    case 'hover':
      return last ? { ...state, cursor: orthogonal(last, action.at) } : state;
    case 'click':
      return {
        points: last ? place(state.points, orthogonal(last, action.at)) : [snapPoint(action.at)],
        axis: null,
        cursor: null
      };
    case 'step':
      return last
        ? { points: stepLast(state.points, action.dx, action.dy), axis: null, cursor: null }
        : state;
  }
}

/** The finished path, or null when what was drawn is too short. */
export function finishDrawing(points: readonly BusPoint[]): BusPoint[] | null {
  const path = tidyPath(points);
  return path.length >= 2 && pathLength(path) >= BUS_MIN_LENGTH ? path : null;
}

/** A drawing that goes on from one end of a path (0 the first, 1 the last). */
export function drawingFromEnd(path: readonly BusPoint[], end: 0 | 1): BusDrawing {
  const points = end === 1 ? [...path] : [...path].reverse();
  const cursor = points.pop() ?? null;
  const prev = points[points.length - 1];
  if (!cursor || !prev) return EMPTY_DRAWING;
  return { points, cursor, axis: cursor[1] === prev[1] ? 0 : 1 };
}

/** The path while an end is dragged, in its original direction; null when too short. */
export function endPath(state: BusDrawing, end: 0 | 1): BusPoint[] | null {
  const path = finishDrawing(state.cursor ? [...state.points, state.cursor] : state.points);
  return path && end === 0 ? path.reverse() : path;
}
