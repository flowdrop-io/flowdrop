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
/** Running over a cable, where a wire looks as if it were joined to it. */
const CABLE_COST = 200;
const CABLE_GAP = 9;
/** A cable bends further out than a wire, which leaves room for the wires of its card. */
const CABLE_LEAD = 40;
const OWN_CARD_GAP = 8;
/** How far a wire leaves a port before it bends, and the stagger of bent wires. */
const LEAD = 20;
const STAGGER = 7;
const STAGGER_STEPS = 4;
/** How many grid steps either side of the straight spot are tried on each piece. */
const SEARCH_STEPS = 8;

/** The orthogonal wire from a port to the spot `at` of a piece of the bus. */
function wire(
  at: BusPoint,
  vertical: boolean,
  port: BusPoint,
  out: boolean,
  lead: number,
  clear = 8
) {
  const k = out ? lead : -lead;
  const forward = out ? at[0] > port[0] : at[0] < port[0];
  if (at[1] === port[1] && (!vertical || forward)) return [port, at];
  if (!vertical && (out ? at[0] >= port[0] + clear : at[0] <= port[0] - clear)) {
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

/** Whether a wire touches a cable anywhere but where the cable meets the bus. */
function touchesCable(points: BusPoint[], cables: readonly BusPoint[][]): boolean {
  return cables.some((cable) =>
    cable.slice(1).some((to, i) => {
      const from = cable[i];
      // From the port to the bus: the last piece stops short of the bus itself.
      const short = i === cable.length - 2 ? CABLE_GAP + 1 : 0;
      const end: BusPoint = [
        to[0] - Math.sign(to[0] - from[0]) * short,
        to[1] - Math.sign(to[1] - from[1]) * short
      ];
      return points.slice(1).some((b, k) => {
        const a = points[k];
        return (
          Math.max(a[0], b[0]) > Math.min(from[0], end[0]) - CABLE_GAP &&
          Math.min(a[0], b[0]) < Math.max(from[0], end[0]) + CABLE_GAP &&
          Math.max(a[1], b[1]) > Math.min(from[1], end[1]) - CABLE_GAP &&
          Math.min(a[1], b[1]) < Math.max(from[1], end[1]) + CABLE_GAP
        );
      });
    })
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
  const cables: BusPoint[][] = [];
  let bent = 0;

  for (const end of [...endpoints].sort((a, b) => Number(!!b.cable) - Number(!!a.cable))) {
    const out = end.direction === 'output';
    const lead = end.cable ? CABLE_LEAD : LEAD + (bent % STAGGER_STEPS) * STAGGER;
    // Beside a cable a wire may also bend outside it.
    const leads = cables.length && !end.cable ? [lead, lead + CABLE_LEAD] : [lead];
    const first = end.cable ? CABLE_LEAD : LEAD;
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
        const straight = clamp(vertical ? end.port[1] : end.port[0] + (out ? first : -first));
        for (let k = 0; k <= SEARCH_STEPS; k++) {
          for (const sign of k ? [1, -1] : [1]) {
            const value = clamp(straight + sign * k * BUS_GRID);
            const at: BusPoint = vertical ? [a[0], value] : [value, a[1]];
            for (const reach of leads) {
              const points = wire(
                at,
                vertical,
                end.port,
                out,
                reach,
                end.cable ? CABLE_LEAD : undefined
              );
              let total =
                pathLength(points) +
                BEND_COST * (points.length - 2) +
                k * 4 +
                (points.length > 2 && used.has(at.join()) ? SHARED_SPOT_COST : 0);
              // The cards are only looked at for a route that could still win.
              if (total >= best) continue;
              if (touchesCable(points, cables)) total += CABLE_COST;
              if (total >= best) continue;
              if (crosses(points, end.nodeId, obstacles)) total += CROSSING_COST;
              if (total < best) {
                best = total;
                route = { at, points };
              }
            }
          }
        }
      }
    }

    if (!route) continue;
    if (end.cable) cables.push(route.points);
    if (route.points.length > 2) bent++;
    used.add(route.at.join());
    routes.set(end.key, route);
  }
  return routes;
}
