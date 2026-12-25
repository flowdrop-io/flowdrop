/**
 * Finding a path for a bus by itself, for a set of cards that stand where they
 * will stay.
 *
 * A bus runs where no card is: upright in the lanes between the columns, level
 * over, under or between the rows. The shapes that make sense there (one
 * upright, one level, or two uprights joined by a level piece) are wired up by
 * the canvas's own router, and the one with the shortest, straightest wires wins.
 *
 * @module utils/bus/autoPath
 */

import type { BusPoint } from '../../types/index.js';
import { nearestOnPath, pathLength, samePoint, snap, tidyPath } from './path.js';
import { busRoutes, type BusEndpoint, type BusObstacle } from './route.js';

/** How far a bus stays from the cards it runs over, under or beside. */
const CLEAR = 60;
/** How far it goes on past its outermost joints. */
const TAIL = 40;
/** The room between two buses in one lane. */
const APART = 40;
/** Shapes that look good at first sight and are wired up to compare them. */
const SHORTLIST = 16;
/** Fewer for a bus with many wires, so that finding a path never takes long. */
const WIRES_TRIED = 320;
/** What it costs to lie on a bus that is already there. */
const TAKEN_COST = 2000;

/** What it costs to join at a corner or an end, and how near counts. */
const CORNER_COST = 200;
const CORNER = 20;
/** What each wire costs on a bus beside the middle of its lane, where arrows and names get tight. */
const ASIDE_COST = 40;

type Span = [low: number, high: number];

/** The spans that nothing covers, with one outside each end. */
function free(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const result: Span[] = [[sorted[0][0] - 2 * CLEAR, sorted[0][0]]];
  let end = sorted[0][1];
  for (const [low, high] of sorted) {
    if (low > end) result.push([end, low]);
    end = Math.max(end, high);
  }
  result.push([end, end + 2 * CLEAR]);
  return result;
}

/** Where a bus fits across a free span: its middle, and beside it for a second bus. */
function lanes([low, high]: Span): number[] {
  const middle = snap((low + high) / 2);
  return [middle, middle - APART, middle + APART].filter(
    (at) => at === middle || (at - low >= APART && high - at >= APART)
  );
}

/** What a path costs for uprights that are not in the middle of a lane. */
function aside(path: readonly BusPoint[], cards: readonly BusObstacle[], wires: number): number {
  const middles = free(cards.map((card): Span => [card.x, card.x + card.width])).map(
    (span) => lanes(span)[0]
  );
  const off = path.slice(1).some(([x], i) => x === path[i][0] && !middles.includes(x));
  return off ? ASIDE_COST * wires : 0;
}

/** What it costs that joints sit at a corner or an end of the path. */
function cramped(path: readonly BusPoint[], joints: readonly BusPoint[]): number {
  const near = joints.filter((joint) => path.some((point) => pathLength([point, joint]) < CORNER));
  return near.length * CORNER_COST;
}

/** Whether two paths lie on or right beside each other somewhere. */
function lieTogether(a: readonly BusPoint[], b: readonly BusPoint[]): boolean {
  return a.slice(1).some((to, i) =>
    b.slice(1).some((end, k) => {
      const [from, start] = [a[i], b[k]];
      const axis = from[0] === to[0] ? 0 : 1;
      if (start[axis] !== end[axis] || Math.abs(from[axis] - start[axis]) >= APART) return false;
      const along = axis ? 0 : 1;
      return (
        Math.max(Math.min(from[along], to[along]), Math.min(start[along], end[along])) <
        Math.min(Math.max(from[along], to[along]), Math.max(start[along], end[along]))
      );
    })
  );
}

/** Every shape worth a look, from left to right and longer than it needs to be. */
function shapes(ends: readonly BusEndpoint[], cards: readonly BusObstacle[]): BusPoint[][] {
  const top = Math.min(...cards.map((card) => card.y));
  const bottom = Math.max(...cards.map((card) => card.y + card.height));
  const uprights = free(cards.map((card): Span => [card.x, card.x + card.width])).flatMap(lanes);
  const levels = free(cards.map((card): Span => [card.y, card.y + card.height])).flatMap(lanes);
  const portX = ends.map((end) => end.port[0]);
  const portY = ends.map((end) => end.port[1]);
  const [left, right] = [Math.min(...portX) - 2 * CLEAR, Math.max(...portX) + 2 * CLEAR].map(snap);
  const [high, low] = [Math.min(...portY) - 2 * CLEAR, Math.max(...portY) + 2 * CLEAR].map(snap);

  const result: BusPoint[][] = [];
  for (const x of uprights) {
    result.push([
      [x, high],
      [x, low]
    ]);
  }
  for (const y of levels) {
    result.push([
      [left, y],
      [right, y]
    ]);
  }
  for (const from of uprights) {
    for (const to of uprights) {
      if (to - from <= 2 * APART) continue;
      // Only the cards between the two uprights are in the way of the level piece.
      const between = cards.filter((card) => card.x < to && card.x + card.width > from);
      const under = between.length ? Math.max(...between.map((c) => c.y + c.height)) : bottom;
      const over = between.length ? Math.min(...between.map((c) => c.y)) : top;
      // Close to those cards, a lane further out, and past every port.
      const depths = [under, under + APART, Math.max(under, ...portY)];
      const heights = [over, over - APART, Math.min(over, ...portY)];
      for (const [i, depth] of depths.entries()) {
        const below = snap(depth + CLEAR);
        const above = snap(heights[i] - CLEAR);
        result.push(
          [
            [from, Math.min(high, below - CLEAR)],
            [from, below],
            [to, below],
            [to, Math.min(high, below - CLEAR)]
          ],
          [
            [from, Math.max(low, above + CLEAR)],
            [from, above],
            [to, above],
            [to, Math.max(low, above + CLEAR)]
          ]
        );
      }
    }
  }
  return result;
}

/** The path cut off a little past its first and last joint. */
function trimmed(path: BusPoint[], joints: readonly BusPoint[]): BusPoint[] {
  // Each joint, with where its straight piece starts and stops: a loose end turns no corner.
  const spots = joints.map((joint) => {
    const { at, index } = nearestOnPath(path, joint);
    const start = pathLength(path.slice(0, index + 1));
    return {
      start,
      at: start + pathLength([path[index], at]),
      stop: pathLength(path.slice(0, index + 2))
    };
  });
  const first = spots.reduce((a, b) => (b.at < a.at ? b : a));
  const last = spots.reduce((a, b) => (b.at > a.at ? b : a));
  const from = Math.max(first.start, first.at - TAIL);
  const to = Math.min(last.stop, last.at + TAIL);
  const result: BusPoint[] = [];
  let gone = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const length = pathLength([a, b]);
    const point = (far: number): BusPoint => {
      const part = Math.min(Math.max(far - gone, 0), length) / length;
      return [snap(a[0] + (b[0] - a[0]) * part), snap(a[1] + (b[1] - a[1]) * part)];
    };
    if (length && gone + length > from && gone < to) {
      for (const next of [point(from), point(to)]) {
        const last = result[result.length - 1];
        if (!last || !samePoint(last, next)) result.push(next);
      }
    }
    gone += length;
  }
  return tidyPath(result);
}

/**
 * The best path for a bus with these ends around these cards, or null when it
 * has none. `taken` are the paths of other buses, to keep off.
 */
export function autoBusPath(
  ends: readonly BusEndpoint[],
  cards: readonly BusObstacle[],
  taken: ReadonlyArray<readonly BusPoint[]> = []
): BusPoint[] | null {
  if (ends.length === 0 || cards.length === 0) return null;
  // A pin belongs to the path that goes.
  const loose = ends.map(({ pin: _pin, ...end }) => end);
  const penalty = (path: BusPoint[]) =>
    taken.filter((other) => lieTogether(path, other)).length * TAKEN_COST;

  const seen = new Set<string>();
  const shortlist = shapes(loose, cards)
    .map((path) => {
      const reach = loose.map((end) => nearestOnPath(path, end.port));
      const short = trimmed(
        path,
        reach.map(({ at }) => at)
      );
      const wires = reach.reduce((sum, { distance }) => sum + distance, 0);
      const guess = wires + pathLength(short) + penalty(short) + aside(short, cards, ends.length);
      return { path, guess, short: String(short) };
    })
    .sort((a, b) => a.guess - b.guess)
    // Many shapes come down to the same one once they are cut.
    .filter(({ short }) => !seen.has(short) && seen.add(short))
    .slice(0, Math.max(4, Math.min(SHORTLIST, Math.round(WIRES_TRIED / ends.length))));

  let best: { path: BusPoint[]; cost: number } | undefined;
  for (const { path } of shortlist) {
    const joints = (on: BusPoint[]) => {
      const { routes, cost } = busRoutes(on, loose, cards);
      return { cost, at: [...routes.values()].map((route) => route.at) };
    };
    const short = trimmed(path, joints(path).at);
    const wired = joints(short);
    const cost =
      wired.cost +
      pathLength(short) +
      penalty(short) +
      aside(short, cards, ends.length) +
      cramped(short, wired.at);
    if (!best || cost < best.cost) best = { path: short, cost };
  }
  return best?.path ?? null;
}

/** The same shape moved under all cards and buses, for a bus with nothing on it. */
export function parkedPath(
  path: readonly BusPoint[],
  cards: readonly BusObstacle[],
  taken: ReadonlyArray<readonly BusPoint[]> = []
): BusPoint[] {
  const bottom = Math.max(
    ...cards.map((card) => card.y + card.height),
    ...taken.flat().map((point) => point[1])
  );
  const left = Math.min(...cards.map((card) => card.x));
  if (!Number.isFinite(bottom + left)) return [...path];
  const dx = snap(left - Math.min(...path.map((point) => point[0])));
  const dy = snap(bottom + CLEAR - Math.min(...path.map((point) => point[1])));
  return path.map(([x, y]): BusPoint => [x + dx, y + dy]);
}
