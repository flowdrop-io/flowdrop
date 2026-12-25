/**
 * Where the wires between ports and a bus run.
 *
 * Every wire goes to the spot on the bus that gives the shortest, straightest
 * route; a pinned one stays at its pin. The wires nearest to the bus go first and
 * each keeps off those before it, so wires that must turn a corner beside a card
 * nest: the port nearest to the bus gets the column nearest to the card. A wire
 * meets the bus at a slant, in the direction its data runs.
 *
 * @module utils/bus/route
 */

import type { BusPoint } from '../../types/index.js';
import { segmentCrossing } from '../../layout/geometry.js';
import { BUS_GRID, nearestOnPath, pathLength } from './path.js';

/** A card a wire should not cross. */
export interface BusObstacle {
  nodeId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BusEndpoint {
  /** Unique among the endpoints of one call. */
  key: string;
  nodeId: string;
  /** Where the port is. */
  port: BusPoint;
  /** An output leaves its card to the right, anything else to the left. */
  direction: 'input' | 'output';
  /** A cable is wider, so wires keep further off it. */
  cable?: boolean;
  /** The lines it carries: they decide which way its joint slants. Without any it meets the bus square. */
  lines?: readonly string[];
  pin?: BusPoint;
}

export interface BusRoute {
  /** Where the wire meets the bus. */
  at: BusPoint;
  /** From the port to `at`. */
  points: BusPoint[];
}

const BEND_COST = 30;
const CARD_COST = 400;
/** Lying on or right beside another wire, and crossing one. */
const OVERLAP_COST = 120;
const CROSSING_COST = 50;
/** Wires closer than this look like one; a cable needs more room. */
const WIRE_GAP = 8;
const CABLE_GAP = 13;
const OWN_CARD_GAP = 8;
/** How far a wire leaves a port before it bends, and the step to the next column. */
const LEAD = 20;
const COLUMN = 10;
/** How many columns past those in use are tried on a wire that bends twice. */
const MAX_COLUMNS = 12;
/** How many grid steps either side of the straight spot are tried on each piece. */
const SEARCH_STEPS = 8;
/** The length of a slanted joint, along the bus and off it. */
const SLANT = 14;

/** The square wire from a port to the spot `at` of a piece of the bus. */
function wire(
  at: BusPoint,
  vertical: boolean,
  port: BusPoint,
  out: boolean,
  lead: number
): BusPoint[] {
  const k = out ? lead : -lead;
  const forward = out ? at[0] > port[0] : at[0] < port[0];
  if (at[1] === port[1] && (!vertical || forward)) return [port, at];
  if (!vertical && (out ? at[0] >= port[0] + LEAD : at[0] <= port[0] - LEAD)) {
    return [port, [at[0], port[1]], at];
  }
  if (vertical) return [port, [port[0] + k, port[1]], [port[0] + k, at[1]], at];
  const y = at[1] + (port[1] < at[1] ? -lead : lead);
  return [port, [port[0] + k, port[1]], [port[0] + k, y], [at[0], y], at];
}

/** The wire with its last bit slanted, to meet the bus at `joint` instead of right across. */
function slanted(points: BusPoint[], joint: BusPoint): BusPoint[] {
  const foot = points[points.length - 1];
  const before = points[points.length - 2];
  const length = Math.abs(foot[0] - before[0]) + Math.abs(foot[1] - before[1]);
  const along = Math.abs(joint[0] - foot[0]) + Math.abs(joint[1] - foot[1]);
  if (!along || length <= along) return points;
  const turn: BusPoint = [
    foot[0] - Math.sign(foot[0] - before[0]) * along,
    foot[1] - Math.sign(foot[1] - before[1]) * along
  ];
  return [...points.slice(0, -1), turn, joint];
}

/** The box around a wire: left, top, right, bottom. */
function boxOf(points: readonly BusPoint[]): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    if (x < box[0]) box[0] = x;
    if (y < box[1]) box[1] = y;
    if (x > box[2]) box[2] = x;
    if (y > box[3]) box[3] = y;
  }
  return box;
}

/** What it costs to run where another wire already runs. */
function clash(points: BusPoint[], other: BusPoint[], gap: number): number {
  let cost = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    for (let k = 1; k < other.length; k++) {
      const [c, d] = [other[k - 1], other[k]];
      if (segmentCrossing(a, b, c, d)) cost += CROSSING_COST;
      // Side by side: both level or both upright, too close, over some length.
      for (const axis of [0, 1] as const) {
        const across = axis ? 0 : 1;
        if (a[across] !== b[across] || c[across] !== d[across]) continue;
        const shared =
          Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis])) -
          Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis]));
        if (shared > 0 && Math.abs(a[across] - c[across]) < gap) cost += OVERLAP_COST;
      }
    }
  }
  return cost;
}

/**
 * Whether a wire runs over a card. The first piece starts on its own card's
 * edge; every later one keeps clear of that card, so it never reads as a border.
 */
function crosses(points: BusPoint[], nodeId: string, obstacles: readonly BusObstacle[]): boolean {
  return obstacles.some((card) => {
    const own = card.nodeId === nodeId;
    return points.slice(1).some((to, i) => {
      const from = points[i];
      const margin = own ? (i === 0 ? -2 : OWN_CARD_GAP) : 4;
      return (
        Math.max(from[0], to[0]) > card.x - margin &&
        Math.min(from[0], to[0]) < card.x + card.width + margin &&
        Math.max(from[1], to[1]) > card.y - margin &&
        Math.min(from[1], to[1]) < card.y + card.height + margin
      );
    });
  });
}

/** How far along the bus a spot is. */
function along(path: readonly BusPoint[], point: BusPoint): number {
  const { at, index } = nearestOnPath(path, point);
  return pathLength([...path.slice(0, index + 1), at]);
}

/**
 * Which way each joint leans: 1 towards the end of the path, -1 towards its
 * start. It leans to the other end of its lines, so an output's wire turns the
 * way its data goes on and an input's comes from where its data was. The wires on
 * one side of a card lean together: leaning to each other, their joints would
 * meet. Worked out from where the ports are, so it does not depend on the routes.
 */
function leans(path: readonly BusPoint[], endpoints: readonly BusEndpoint[]): Map<string, 1 | -1> {
  const middle = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const spots = endpoints
    .filter((end) => end.lines?.length)
    .map((end) => ({ end, at: along(path, end.pin ?? end.port) }));
  // A pinned wire is wherever it was put, so it leans by itself.
  const groups = new Map<string, typeof spots>();
  for (const spot of spots) {
    const { key, nodeId, direction, pin } = spot.end;
    const group = JSON.stringify(pin ? [key] : [nodeId, direction]);
    groups.set(group, [...(groups.get(group) ?? []), spot]);
  }
  const result = new Map<string, 1 | -1>();
  for (const group of groups.values()) {
    const { direction } = group[0].end;
    const lines = new Set(group.flatMap(({ end }) => end.lines!));
    const others = spots.filter(
      ({ end }) => end.direction !== direction && end.lines!.some((line) => lines.has(line))
    );
    const here = middle(group.map(({ at }) => at));
    const there = others.length ? middle(others.map(({ at }) => at)) : here;
    const ahead = there === here ? direction === 'output' : there > here;
    for (const { end } of group) result.set(end.key, ahead ? 1 : -1);
  }
  return result;
}

/** A route for every endpoint, by its key. `path` has two points or more. */
export function routeBus(
  path: readonly BusPoint[],
  endpoints: readonly BusEndpoint[],
  obstacles: readonly BusObstacle[] = []
): Map<string, BusRoute> {
  return busRoutes(path, endpoints, obstacles).routes;
}

/** `routeBus`, with what the routes cost together: lower is shorter, straighter and clearer. */
export function busRoutes(
  path: readonly BusPoint[],
  endpoints: readonly BusEndpoint[],
  obstacles: readonly BusObstacle[] = []
): { routes: Map<string, BusRoute>; cost: number } {
  const routes = new Map<string, BusRoute>();
  /** Of each route: all of it, and the part for running into other wires. */
  const costs = new Map<string, { total: number; clash: number }>();
  const lean = leans(path, endpoints);

  function place(end: BusEndpoint): void {
    const out = end.direction === 'output';
    const placed = endpoints.flatMap((other) => {
      const route = other === end ? undefined : routes.get(other.key);
      // Two lines into one input lie on each other all the way.
      if (!route || (other.port[0] === end.port[0] && other.port[1] === end.port[1])) return [];
      return [
        {
          points: route.points,
          box: boxOf(route.points),
          gap: other.cable || end.cable ? CABLE_GAP : WIRE_GAP
        }
      ];
    });
    const steps = SEARCH_STEPS + placed.length;
    const columns = Math.min(MAX_COLUMNS, placed.length + 1);
    let best = Infinity;
    let bestClash = 0;

    const attempt = (foot: BusPoint, joint: BusPoint, vertical: boolean, extra: number) => {
      for (let column = 0; column < columns; column++) {
        const square = wire(foot, vertical, end.port, out, LEAD + column * COLUMN);
        let total = pathLength(square) + BEND_COST * (square.length - 2) + extra + column;
        // The rest is only looked at for a route that could still win.
        if (total < best) {
          const points = slanted(square, joint);
          let clashes = 0;
          const [left, top, right, bottom] = boxOf(points);
          for (const { points: theirs, box, gap } of placed) {
            // Most wires are nowhere near each other.
            if (box[0] - gap > right || box[2] + gap < left) continue;
            if (box[1] - gap > bottom || box[3] + gap < top) continue;
            clashes += clash(points, theirs, gap);
            if (total + clashes >= best) break;
          }
          total += clashes;
          if (total < best && crosses(square, end.nodeId, obstacles)) total += CARD_COST;
          if (total < best) {
            best = total;
            bestClash = clashes;
            routes.set(end.key, { at: points[points.length - 1], points });
          }
        }
        // Only a wire that bends twice has a column of its own to choose.
        if (square.length < 4) break;
      }
    };

    for (let i = 0; i < path.length - 1; i++) {
      const [a, b] = [path[i], path[i + 1]];
      const pin = end.pin && nearestOnPath(path, end.pin);
      if (pin && pin.index !== i) continue;
      const vertical = a[0] === b[0];
      const axis = vertical ? 1 : 0;
      const low = Math.min(a[axis], b[axis]);
      const high = Math.max(a[axis], b[axis]);
      const clamp = (value: number) => Math.min(high, Math.max(low, value));
      const on = (value: number): BusPoint => (vertical ? [a[0], value] : [value, a[1]]);
      // The way the joint leans, as a step along this piece.
      const step = SLANT * (lean.get(end.key) ?? 0) * Math.sign(b[axis] - a[axis]);
      if (pin) {
        const joint = pin.at[axis];
        attempt(on(clamp(joint - step)), pin.at, vertical, 0);
        continue;
      }
      const straight = clamp(vertical ? end.port[1] : end.port[0] + (out ? LEAD : -LEAD));
      for (let k = 0; k <= steps; k++) {
        // Every further spot costs more than this one, and none can win any more.
        if (k * 4 >= best) break;
        for (const sign of k ? [1, -1] : [1]) {
          const foot = clamp(straight + sign * k * BUS_GRID);
          const spot = on(foot);
          // No way there is shorter than this.
          const least = Math.abs(spot[0] - end.port[0]) + Math.abs(spot[1] - end.port[1]) + k * 4;
          if (least < best) attempt(spot, on(clamp(foot + step)), vertical, k * 4);
        }
      }
    }
    costs.set(end.key, { total: best, clash: bestClash });
  }

  // Pinned wires cannot give way, so they go first; then the ports nearest to the bus.
  const order = endpoints
    .map((end) => ({ end, distance: nearestOnPath(path, end.port).distance }))
    .sort((a, b) => Number(!!b.end.pin) - Number(!!a.end.pin) || a.distance - b.distance)
    .map(({ end }) => end);
  for (const end of order) place(end);
  // A wire that clashes may have a better way now that all the others are known.
  for (const end of order) if (costs.get(end.key)?.clash) place(end);
  return { routes, cost: [...costs.values()].reduce((sum, { total }) => sum + total, 0) };
}
