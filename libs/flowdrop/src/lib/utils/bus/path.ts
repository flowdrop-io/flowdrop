/**
 * Geometry of a bus path: horizontal and vertical pieces on a grid.
 *
 * @module utils/bus/path
 */

import type { BusPoint } from '../../types/index.js';

/** Grid the points of a bus sit on, in flow pixels. */
export const BUS_GRID = 10;

/** A path shorter than this is not worth keeping. */
export const BUS_MIN_LENGTH = 40;

export function snap(value: number): number {
  return Math.round(value / BUS_GRID) * BUS_GRID;
}

export function snapPoint(point: BusPoint): BusPoint {
  return [snap(point[0]), snap(point[1])];
}

export function samePoint(a: BusPoint, b: BusPoint): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

export function pathLength(path: readonly BusPoint[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]);
  }
  return total;
}

/** The path without repeated points and without points in the middle of a straight run. */
export function tidyPath(path: readonly BusPoint[]): BusPoint[] {
  let result = [...path];
  let before: number;
  do {
    before = result.length;
    result = result.filter((point, i) => i === 0 || !samePoint(point, result[i - 1]));
    result = result.filter((point, i) => {
      if (i === 0 || i === result.length - 1) return true;
      const prev = result[i - 1];
      const next = result[i + 1];
      return ![0, 1].some((axis) => prev[axis] === point[axis] && point[axis] === next[axis]);
    });
  } while (result.length < before);
  return result;
}

export interface PathSpot {
  /** The spot on the path, on the grid along its piece. */
  at: BusPoint;
  /** Distance from the asked point to the path. */
  distance: number;
  /** Whether the piece the spot is on is vertical. */
  vertical: boolean;
  /** Index of that piece: it runs from point `index` to point `index + 1`. */
  index: number;
}

/** The spot of a path (two points or more) nearest to a point. */
export function nearestOnPath(path: readonly BusPoint[], point: BusPoint): PathSpot {
  let best: PathSpot | undefined;
  for (let index = 0; index < path.length - 1; index++) {
    const a = path[index];
    const b = path[index + 1];
    const vertical = a[0] === b[0];
    const along = vertical ? 1 : 0;
    const clamp = (value: number) =>
      Math.min(Math.max(value, Math.min(a[along], b[along])), Math.max(a[along], b[along]));
    const closest: BusPoint = [a[0], a[1]];
    closest[along] = clamp(point[along]);
    const distance = Math.hypot(closest[0] - point[0], closest[1] - point[1]);
    if (best && distance >= best.distance) continue;
    const at: BusPoint = [a[0], a[1]];
    at[along] = clamp(snap(point[along]));
    best = { at, distance, vertical, index };
  }
  if (!best) throw new Error('A bus path has at least two points');
  return best;
}

/** The shortest part of a path that passes all the given spots on it. */
export function pathThrough(path: readonly BusPoint[], spots: readonly BusPoint[]): BusPoint[] {
  const found = spots
    .map((spot) => {
      const { at, index } = nearestOnPath(path, spot);
      return { at: spot, index, far: pathLength([path[index], at]) };
    })
    .sort((a, b) => a.index - b.index || a.far - b.far);
  if (found.length < 2) return [];
  const [first, last] = [found[0], found[found.length - 1]];
  return [first.at, ...path.slice(first.index + 1, last.index + 1), last.at];
}

/** Move a straight piece sideways to the point. Returns the path itself when it stays. */
export function movePiece(path: BusPoint[], index: number, to: BusPoint): BusPoint[] {
  if (index < 0 || index >= path.length - 1) return path;
  const across = path[index][0] === path[index + 1][0] ? 0 : 1;
  const value = snap(to[across]);
  if (path[index][across] === value) return path;
  const next = path.map((point): BusPoint => [point[0], point[1]]);
  next[index][across] = value;
  next[index + 1][across] = value;
  return tidyPath(next);
}

/**
 * Take the last point of a path one step: along the last piece it gets longer
 * or shorter, sideways it turns a corner. A path of one point starts its first
 * piece.
 */
export function stepLast(path: readonly BusPoint[], dx: number, dy: number): BusPoint[] {
  const last = path[path.length - 1];
  if (!last) return [];
  const to: BusPoint = [last[0] + dx * BUS_GRID, last[1] + dy * BUS_GRID];
  const prev = path[path.length - 2];
  const along = prev !== undefined && (dx !== 0) === (prev[1] === last[1]);
  return tidyPath([...(along ? path.slice(0, -1) : path), to]);
}

/**
 * Move one end of a bus (0 the first, 1 the last) by grid steps. Returns the
 * path itself when the result would be too short.
 */
export function stepEnd(path: BusPoint[], end: 0 | 1, dx: number, dy: number): BusPoint[] {
  const oriented = end === 1 ? path : [...path].reverse();
  const next = stepLast(oriented, dx, dy);
  if (next.length < 2 || pathLength(next) < BUS_MIN_LENGTH) return path;
  return end === 1 ? next : next.reverse();
}
