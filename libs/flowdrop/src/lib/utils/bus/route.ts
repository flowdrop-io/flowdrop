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

/** A level or upright bit of a wire that has its route: where it is across, and from where to where. */
interface Bit {
  /** Which endpoint's wire it is, by its place in the list. */
  owner: number;
  at: number;
  low: number;
  high: number;
}

/** The slanted bit at a joint; `at` is its top, `low` and `high` its left and right. */
interface Slant extends Bit {
  from: BusPoint;
  to: BusPoint;
}

/** The place of the first bit of a list sorted by `at` that is not before `at`. */
function firstFrom(bits: readonly Bit[], at: number): number {
  let low = 0;
  let high = bits.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (bits[middle].at < at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The wires that have a route, by where they run: a new wire is only held against those near it. */
class PlacedWires {
  /** Level bits sorted by y and upright ones by x. */
  private level: Bit[] = [];
  private upright: Bit[] = [];
  /** Slanted ones, sorted by their top. */
  private slant: Slant[] = [];
  /** Bits looked at so far. */
  looked = 0;

  constructor(private readonly endpoints: readonly BusEndpoint[]) {}

  add(points: readonly BusPoint[], owner: number): void {
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const axis = from[1] === to[1] ? 0 : 1;
      const low = Math.min(from[axis], to[axis]);
      const high = Math.max(from[axis], to[axis]);
      if (from[1 - axis] !== to[1 - axis]) {
        const at = low;
        const [left, right] = from[0] < to[0] ? [from[0], to[0]] : [to[0], from[0]];
        const slant = { owner, at, low: left, high: right, from, to };
        this.slant.splice(firstFrom(this.slant, at), 0, slant);
      } else if (low < high) {
        // Without a length it would meet nothing.
        const at = from[1 - axis];
        const bits = axis ? this.upright : this.level;
        bits.splice(firstFrom(bits, at), 0, { owner, at, low, high });
      }
    }
  }

  remove(owner: number): void {
    const others = (bit: Bit) => bit.owner !== owner;
    this.level = this.level.filter(others);
    this.upright = this.upright.filter(others);
    this.slant = this.slant.filter(others);
  }

  /**
   * What it costs the wire of endpoint `me` to run where others already run. The count stops at
   * `enough`: the route has lost then.
   */
  clash(points: readonly BusPoint[], me: number, enough: number): number {
    let cost = 0;
    for (let i = 1; i < points.length && cost < enough; i++) {
      const a = points[i - 1];
      const b = points[i];
      const level = a[1] === b[1];
      if (level || a[0] === b[0]) {
        const at = level ? a[1] : a[0];
        const from = level ? a[0] : a[1];
        const to = level ? b[0] : b[1];
        const low = from < to ? from : to;
        const high = from < to ? to : from;
        if (low === high) continue;
        cost += this.beside(level ? this.level : this.upright, at, low, high, me);
        if (cost >= enough) break;
        cost += this.across(level ? this.upright : this.level, at, low, high, me, enough - cost);
      } else {
        cost +=
          this.throughSlant(this.level, 0, a, b, me) + this.throughSlant(this.upright, 1, a, b, me);
      }
      if (cost < enough) cost += this.overSlants(a, b, me);
    }
    return cost;
  }

  /** Two lines into one input lie on each other all the way, which costs nothing. */
  private together(owner: number, me: number): boolean {
    const mine = this.endpoints[me].port;
    const { port } = this.endpoints[owner];
    return port[0] === mine[0] && port[1] === mine[1];
  }

  /** Side by side: both level or both upright, too close, over some length. */
  private beside(bits: readonly Bit[], at: number, low: number, high: number, me: number) {
    let cost = 0;
    const { cable } = this.endpoints[me];
    for (let i = firstFrom(bits, at - CABLE_GAP); i < bits.length; i++) {
      const bit = bits[i];
      if (bit.at >= at + CABLE_GAP) break;
      this.looked++;
      if (bit.low >= high || bit.high <= low) continue;
      const gap = cable || this.endpoints[bit.owner].cable ? CABLE_GAP : WIRE_GAP;
      if (Math.abs(bit.at - at) < gap && !this.together(bit.owner, me)) cost += OVERLAP_COST;
    }
    return cost;
  }

  private across(
    bits: readonly Bit[],
    at: number,
    low: number,
    high: number,
    me: number,
    enough: number
  ) {
    let cost = 0;
    for (let i = firstFrom(bits, low); i < bits.length && cost < enough; i++) {
      const bit = bits[i];
      if (bit.at >= high) break;
      this.looked++;
      if (bit.at === low || bit.low >= at || bit.high <= at) continue;
      if (!this.together(bit.owner, me)) cost += CROSSING_COST;
    }
    return cost;
  }

  /** Level (axis 0) or upright (axis 1) bits that cross the slanted one from a to b. */
  private throughSlant(bits: readonly Bit[], axis: 0 | 1, a: BusPoint, b: BusPoint, me: number) {
    let cost = 0;
    const other = axis ? 0 : 1;
    const low = Math.min(a[other], b[other]);
    const high = Math.max(a[other], b[other]);
    for (let i = firstFrom(bits, low); i < bits.length && bits[i].at < high; i++) {
      const { owner, at, low: start, high: stop } = bits[i];
      this.looked++;
      const from: BusPoint = axis ? [at, start] : [start, at];
      const to: BusPoint = axis ? [at, stop] : [stop, at];
      if (segmentCrossing(a, b, from, to) && !this.together(owner, me)) cost += CROSSING_COST;
    }
    return cost;
  }

  private overSlants(a: BusPoint, b: BusPoint, me: number) {
    let cost = 0;
    const left = Math.min(a[0], b[0]);
    const right = Math.max(a[0], b[0]);
    const top = Math.min(a[1], b[1]);
    const bottom = Math.max(a[1], b[1]);
    for (let i = firstFrom(this.slant, top - SLANT); i < this.slant.length; i++) {
      const { owner, at, low, high, from, to } = this.slant[i];
      if (at >= bottom) break;
      this.looked++;
      if (high <= left || low >= right) continue;
      if (segmentCrossing(a, b, from, to) && !this.together(owner, me)) cost += CROSSING_COST;
    }
    return cost;
  }
}

/** How wide a strip of the card index is, in flow pixels. */
const STRIP = 200;
const strip = (value: number) => Math.floor(value / STRIP);

/** The cards by the strips of the canvas they reach into, down (by x) and across (by y). */
class CardStrips {
  private readonly down = new Map<number, BusObstacle[]>();
  private readonly across = new Map<number, BusObstacle[]>();
  /** Cards looked at so far. */
  looked = 0;

  constructor(cards: readonly BusObstacle[]) {
    const put = (
      strips: Map<number, BusObstacle[]>,
      card: BusObstacle,
      from: number,
      to: number
    ) => {
      for (let key = strip(from - OWN_CARD_GAP); key <= strip(to + OWN_CARD_GAP); key++) {
        const there = strips.get(key);
        if (there) there.push(card);
        else strips.set(key, [card]);
      }
    };
    for (const card of cards) {
      put(this.down, card, card.x, card.x + card.width);
      put(this.across, card, card.y, card.y + card.height);
    }
  }

  /**
   * Whether a square wire runs over a card. The first piece starts on its own card's
   * edge; every later one keeps clear of that card, so it never reads as a border.
   */
  crossed(points: readonly BusPoint[], nodeId: string): boolean {
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const left = Math.min(from[0], to[0]);
      const right = Math.max(from[0], to[0]);
      const top = Math.min(from[1], to[1]);
      const bottom = Math.max(from[1], to[1]);
      const cards = left === right ? this.down.get(strip(left)) : this.across.get(strip(top));
      if (!cards) continue;
      this.looked += cards.length;
      for (const card of cards) {
        const margin = card.nodeId === nodeId ? (i === 1 ? -2 : OWN_CARD_GAP) : 4;
        if (
          right > card.x - margin &&
          left < card.x + card.width + margin &&
          bottom > card.y - margin &&
          top < card.y + card.height + margin
        )
          return true;
      }
    }
    return false;
  }
}

/** How far along the bus a spot is. */
function farAlong(path: readonly BusPoint[], point: BusPoint): number {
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
    .map((end) => ({ end, at: farAlong(path, end.pin ?? end.port) }));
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

/** The work that finding routes may still take, counted in wires and cards looked at, never timed. */
export interface BusBudget {
  left: number;
}

/** What drawing one bus may take: the canvas draws it again at every step of a card drag. */
export const DRAW_BUDGET = 10_000_000;

/**
 * A route for every endpoint, by its key. `path` has two points or more. Wires that are left when
 * the budget is spent take the straightest way.
 */
export function routeBus(
  path: readonly BusPoint[],
  endpoints: readonly BusEndpoint[],
  obstacles: readonly BusObstacle[] = [],
  budget: BusBudget = { left: DRAW_BUDGET }
): Map<string, BusRoute> {
  return busRoutes(path, endpoints, obstacles, budget, true)!.routes;
}

/**
 * `routeBus`, with what the routes cost together: lower is shorter, straighter and clearer. Null
 * when the budget is spent before every endpoint has a route, unless it has to `finish`.
 */
export function busRoutes(
  path: readonly BusPoint[],
  endpoints: readonly BusEndpoint[],
  obstacles: readonly BusObstacle[] = [],
  budget?: BusBudget,
  finish = false
): { routes: Map<string, BusRoute>; cost: number } | null {
  const routes = new Map<string, BusRoute>();
  /** Of each route: all of it, and the part for running into other wires. */
  const costs = new Map<string, { total: number; clash: number }>();
  const lean = leans(path, endpoints);

  const wires = new PlacedWires(endpoints);
  const cards = new CardStrips(obstacles);
  /** How many wires come from the same spot, by that spot. */
  const together = new Map<string, number>();
  let work = 0;

  function place(me: number, straightOnly = false): void {
    const end = endpoints[me];
    const out = end.direction === 'output';
    const spot = String(end.port);
    const before = routes.get(end.key);
    if (before) wires.remove(me);
    else together.set(spot, (together.get(spot) ?? 0) + 1);
    const placed = routes.size - (together.get(spot)! - (before ? 0 : 1));
    const steps = straightOnly ? 0 : SEARCH_STEPS + placed;
    const columns = straightOnly ? 1 : Math.min(MAX_COLUMNS, placed + 1);
    let best = Infinity;
    let bestClash = 0;

    const attempt = (foot: BusPoint, joint: BusPoint, vertical: boolean, extra: number) => {
      for (let column = 0; column < columns; column++) {
        const square = wire(foot, vertical, end.port, out, LEAD + column * COLUMN);
        let total = pathLength(square) + BEND_COST * (square.length - 2) + extra + column;
        // The rest is only looked at for a route that could still win.
        if (total < best) {
          const points = slanted(square, joint);
          const clashes = wires.clash(points, me, best - total);
          total += clashes;
          if (total < best && cards.crossed(square, end.nodeId)) total += CARD_COST;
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

    const pin = end.pin && nearestOnPath(path, end.pin);
    /** Try the spots on a piece of the bus, from the straight one to `far` steps off it. */
    const along = (i: number, far: number) => {
      const [a, b] = [path[i], path[i + 1]];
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
        return;
      }
      const straight = clamp(vertical ? end.port[1] : end.port[0] + (out ? LEAD : -LEAD));
      for (let k = 0; k <= far; k++) {
        // Every further spot costs more than this one, and none can win any more.
        if (k * 4 >= best) break;
        // Past both ends there are no other spots.
        const off = (k - 1) * BUS_GRID;
        if (k > 1 && straight - off <= low && straight + off >= high) break;
        for (const sign of k ? [1, -1] : [1]) {
          const foot = clamp(straight + sign * k * BUS_GRID);
          const to = on(foot);
          // No way there is shorter than this.
          const least = Math.abs(to[0] - end.port[0]) + Math.abs(to[1] - end.port[1]) + k * 4;
          work++;
          if (least < best) attempt(to, on(clamp(foot + step)), vertical, k * 4);
        }
      }
    };

    if (pin) along(pin.index, 0);
    else {
      const pieces = path.slice(1).map((_, i) => i);
      if (pieces.length > 1) {
        // What the straight spots cost is a limit for all the others. The first of equals wins,
        // so they are tried once more in their turn.
        for (const i of pieces) along(i, 0);
        best += 1e-6;
      }
      for (const i of pieces) along(i, steps);
    }
    costs.set(end.key, { total: best, clash: bestClash });
    const route = routes.get(end.key);
    if (route) wires.add(route.points, me);
  }

  // Pinned wires cannot give way, so they go first; then the ports nearest to the bus.
  const order = endpoints
    .map((end, me) => ({ end, me, distance: nearestOnPath(path, end.port).distance }))
    .sort((a, b) => Number(!!b.end.pin) - Number(!!a.end.pin) || a.distance - b.distance);
  const first = budget?.left ?? Infinity;
  const spent = () => {
    if (budget) budget.left = first - work - wires.looked - cards.looked;
    return !!budget && budget.left <= 0;
  };
  for (const { me } of order) {
    place(me, spent());
    if (spent() && !finish) return null;
  }
  // A wire that clashes may have a better way now that all the others are known.
  for (const { end, me } of order) {
    if (finish && spent()) break;
    if (costs.get(end.key)?.clash) place(me);
    if (spent() && !finish) return null;
  }
  return { routes, cost: [...costs.values()].reduce((sum, { total }) => sum + total, 0) };
}
