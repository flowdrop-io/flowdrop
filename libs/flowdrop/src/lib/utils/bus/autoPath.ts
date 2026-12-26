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
import { busRoutes, type BusBudget, type BusEndpoint, type BusObstacle } from './route.js';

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
/**
 * What finding the paths of all buses may cost, about half a second. A workflow of ordinary size
 * needs a small part of it; past it, a bus gets the best path found so far.
 */
export const BUS_BUDGET = 40_000_000;
/** How many distances from a port to a shape a first look at the shapes may take. */
const FIRST_LOOK = 3_000_000;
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

/** The middles of the lanes between the columns. */
const middlesOf = (cards: readonly BusObstacle[]): Set<number> =>
  new Set(free(cards.map((card): Span => [card.x, card.x + card.width])).map((s) => lanes(s)[0]));

/** What a path costs for uprights that are not in the middle of a lane. */
function aside(path: readonly BusPoint[], middles: ReadonlySet<number>, wires: number): number {
  const off = path.slice(1).some(([x], i) => x === path[i][0] && !middles.has(x));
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

/** At most `most` of the lanes, from the first to the last; the middles before those beside them. */
function thinned(all: number[], middles: ReadonlySet<number>, most: number): number[] {
  if (all.length <= most) return all;
  const some = all.filter((at) => middles.has(at));
  if (some.length <= most) return some;
  return Array.from(
    { length: most },
    (_, i) => some[Math.round((i * (some.length - 1)) / (most - 1))]
  );
}

/** Every shape worth a look, from left to right and longer than it needs to be. */
function shapes(ends: readonly BusEndpoint[], cards: readonly BusObstacle[]): BusPoint[][] {
  const top = Math.min(...cards.map((card) => card.y));
  const bottom = Math.max(...cards.map((card) => card.y + card.height));
  // Six shapes for each pair of uprights, and each is held against every port.
  const uprights = thinned(
    free(cards.map((card): Span => [card.x, card.x + card.width])).flatMap(lanes),
    middlesOf(cards),
    Math.max(8, Math.floor(Math.sqrt(FIRST_LOOK / (3 * ends.length))))
  );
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
 * has none. `taken` are the paths of other buses, to keep off. When the budget
 * runs out it is the best one found by then.
 */
export function autoBusPath(
  ends: readonly BusEndpoint[],
  cards: readonly BusObstacle[],
  taken: ReadonlyArray<readonly BusPoint[]> = [],
  budget: BusBudget = { left: BUS_BUDGET }
): BusPoint[] | null {
  if (ends.length === 0 || cards.length === 0) return null;
  // A pin belongs to the path that goes.
  const loose = ends.map(({ pin: _pin, ...end }) => end);
  const middles = middlesOf(cards);
  /** What a path costs without its wires. */
  const own = (path: BusPoint[]) =>
    pathLength(path) +
    taken.filter((other) => lieTogether(path, other)).length * TAKEN_COST +
    aside(path, middles, ends.length);

  const most = Math.max(4, Math.min(SHORTLIST, Math.round(WIRES_TRIED / ends.length)));
  /** The best at first sight, best first. */
  const shortlist: { path: BusPoint[]; short: BusPoint[]; wires: number; guess: number }[] = [];
  for (const path of shapes(loose, cards)) {
    const limit = shortlist.length < most ? Infinity : shortlist[most - 1].guess;
    const spots: BusPoint[] = [];
    let wires = 0;
    for (const { port } of loose) {
      const { at, distance } = nearestOnPath(path, port);
      wires += distance;
      // Its wires alone make it worse than the others.
      if (wires >= limit) break;
      spots.push(at);
    }
    if (wires >= limit) continue;
    const short = trimmed(path, spots);
    const guess = wires + own(short);
    if (guess >= limit) continue;
    // Many shapes come down to the same one once they are cut.
    const twin = shortlist.findIndex((other) => String(other.short) === String(short));
    if (twin >= 0) {
      if (shortlist[twin].guess <= guess) continue;
      shortlist.splice(twin, 1);
    }
    const after = shortlist.findIndex((other) => other.guess > guess);
    shortlist.splice(after < 0 ? shortlist.length : after, 0, { path, short, wires, guess });
    shortlist.length = Math.min(shortlist.length, most);
  }

  let best: { path: BusPoint[]; cost: number } | undefined;
  for (const { path, wires } of shortlist) {
    // No wire is shorter than the way straight to the bus.
    if (best && wires >= best.cost) continue;
    const joints = (on: BusPoint[]) => {
      const found = busRoutes(on, loose, cards, budget);
      return found && { cost: found.cost, at: [...found.routes.values()].map(({ at }) => at) };
    };
    const whole = joints(path);
    if (!whole) break;
    const short = trimmed(path, whole.at);
    const wired = joints(short);
    if (!wired) break;
    const cost = wired.cost + own(short) + cramped(short, wired.at);
    if (!best || cost < best.cost) best = { path: short, cost };
  }
  return best?.path ?? shortlist[0]?.short ?? null;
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
