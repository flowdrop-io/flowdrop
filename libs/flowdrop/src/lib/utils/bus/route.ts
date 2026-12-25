/**
 * Where the wires between ports and a bus run.
 *
 * Every wire goes to the spot on the bus that gives the shortest, straightest
 * route; a pinned one stays at its pin.
 *
 * @module utils/bus/route
 */

import type { BusPoint } from '../../types/index.js';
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
  /** A cable is routed before the single wires. */
  cable?: boolean;
  pin?: BusPoint;
}

export interface BusRoute {
  /** Where the wire meets the bus. */
  at: BusPoint;
  /** From the port to the bus. */
  points: BusPoint[];
}

const BEND_COST = 30;
const CROSSING_COST = 400;
const SHARED_SPOT_COST = 60;
const OWN_CARD_GAP = 8;
/** How far a wire leaves a port before it bends, and the stagger of bent wires. */
const LEAD = 20;
const STAGGER = 7;
const STAGGER_STEPS = 4;
/** How many grid steps either side of the straight spot are tried on each piece. */
const SEARCH_STEPS = 8;

/** The orthogonal wire from a port to the spot `at` of a piece of the bus. */
function wire(at: BusPoint, vertical: boolean, port: BusPoint, out: boolean, lead: number) {
  const k = out ? lead : -lead;
  const forward = out ? at[0] > port[0] : at[0] < port[0];
  if (at[1] === port[1] && (!vertical || forward)) return [port, at];
  if (!vertical && (out ? at[0] > port[0] + 8 : at[0] < port[0] - 8)) {
    return [port, [at[0], port[1]], at] as BusPoint[];
  }
  if (vertical) {
    return [port, [port[0] + k, port[1]], [port[0] + k, at[1]], at] as BusPoint[];
  }
  const y = at[1] + (port[1] < at[1] ? -lead : lead);
  return [port, [port[0] + k, port[1]], [port[0] + k, y], [at[0], y], at] as BusPoint[];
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

function cost(points: BusPoint[], nodeId: string, obstacles: readonly BusObstacle[]): number {
  return (
    pathLength(points) +
    BEND_COST * (points.length - 2) +
    (crosses(points, nodeId, obstacles) ? CROSSING_COST : 0)
  );
}

/** A route for every endpoint, by its key. `path` has two points or more. */
export function routeBus(
  path: readonly BusPoint[],
  endpoints: readonly BusEndpoint[],
  obstacles: readonly BusObstacle[] = []
): Map<string, BusRoute> {
  const routes = new Map<string, BusRoute>();
  const used = new Set<string>();
  let bent = 0;

  for (const end of [...endpoints].sort((a, b) => Number(!!b.cable) - Number(!!a.cable))) {
    const out = end.direction === 'output';
    const lead = LEAD + (bent % STAGGER_STEPS) * STAGGER;
    let route: BusRoute | undefined;

    if (end.pin) {
      const spot = nearestOnPath(path, end.pin);
      route = { at: spot.at, points: wire(spot.at, spot.vertical, end.port, out, lead) };
    } else {
      let best = Infinity;
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i];
        const b = path[i + 1];
        const vertical = a[0] === b[0];
        const axis = vertical ? 1 : 0;
        const low = Math.min(a[axis], b[axis]);
        const high = Math.max(a[axis], b[axis]);
        const clamp = (value: number) => Math.min(high, Math.max(low, value));
        const straight = clamp(vertical ? end.port[1] : end.port[0] + (out ? LEAD : -LEAD));
        for (let k = 0; k <= SEARCH_STEPS; k++) {
          for (const sign of k ? [1, -1] : [1]) {
            const value = clamp(straight + sign * k * BUS_GRID);
            const at: BusPoint = vertical ? [a[0], value] : [value, a[1]];
            const points = wire(at, vertical, end.port, out, lead);
            const total =
              cost(points, end.nodeId, obstacles) +
              k * 4 +
              (points.length > 2 && used.has(at.join()) ? SHARED_SPOT_COST : 0);
            if (total < best) {
              best = total;
              route = { at, points };
            }
          }
        }
      }
    }

    if (!route) continue;
    if (route.points.length > 2) bent++;
    used.add(route.at.join());
    routes.set(end.key, route);
  }
  return routes;
}
