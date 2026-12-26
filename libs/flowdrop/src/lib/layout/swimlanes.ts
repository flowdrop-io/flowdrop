/**
 * Node layout: workflows with drawn swimlanes.
 *
 * Lanes hold cards, so a card may move anywhere inside its lane and never out of it. That is kept
 * by construction and not by a check: the cards of a lane are arranged first, and the lane then
 * takes the height they need.
 *
 * 1. Columns come from the whole workflow and are shared by all lanes.
 * 2. Every lane is arranged by itself, with only the wires between its own cards.
 * 3. The lanes are stacked, each as high as its cards need.
 * 4. The cards outside are arranged around the lanes, which count as one block.
 *
 * `tidyWithLanes` leaves the lanes where they are, and cards outside too unless they are in the
 * way. `arrangeWithLanes` starts over: what feeds the lanes goes left of them, what they feed goes
 * right, and what does both goes under them, in the same columns.
 *
 * @module layout/swimlanes
 */

import {
  LANE_PADDING,
  LANE_STRIP,
  LANE_TITLE,
  MIN_LANE_SIZE
} from '../utils/swimlanes/geometry.js';
import { arrangeGraph, boundsOf, boxOf, cardsOf, tidyGraph, wayOut, withLanes } from './arrange.js';
import type { Box } from './arrange.js';
import { columnRanks, propose, type LayoutProposal } from './primitives.js';
import { columnsOf, layoutCost, settle } from './settle.js';
import {
  boxOf as pathBox,
  cardIndex,
  firstSegmentAt,
  isRising,
  loopbackLanes,
  type WirePath
} from './geometry.js';
import { measure } from './measure.js';
import {
  cardSpanX,
  LAYOUT_GRID,
  MAX_SWEEP_CARDS,
  type LayoutCard,
  type LayoutGraph,
  type LayoutOptions,
  type LayoutWire
} from './types.js';

/** Rounds of arranging the lanes and ordering the ports, and of ordering the cards. */
const MAX_ROUNDS = 4;
const ORDER_ROUNDS = 6;
/** What a pixel of lane height is worth in pixels of wire. */
const HEIGHT_COST = 1;
/** What a wire behind a card costs. */
const BEHIND_COST = 200;

export interface LayoutLane {
  id: string;
  size: number;
  cards: string[];
  /** The lane that is not drawn: the cards under the last set, in the same columns. */
  under?: true;
}

export interface LayoutLaneSet {
  id: string;
  x: number;
  y: number;
  length: number;
  lanes: LayoutLane[];
}

export interface LaneLayout {
  graph: LayoutGraph;
  sets: LayoutLaneSet[];
  /** The port orders that changed. */
  steps: LayoutProposal[];
}

const snap = (value: number) => Math.round(value / LAYOUT_GRID) * LAYOUT_GRID;
const up = (value: number) => Math.ceil(value / LAYOUT_GRID) * LAYOUT_GRID;

export const setBox = (set: LayoutLaneSet): Box => ({
  left: set.x,
  top: set.y,
  right: set.x + set.length,
  bottom: set.y + LANE_TITLE + set.lanes.reduce((sum, lane) => sum + lane.size, 0)
});

/** Where the cards of every lane may be, in flow units. */
export function laneBoxes(set: LayoutLaneSet): Map<string, Box> {
  let top = set.y + LANE_TITLE;
  return new Map(
    set.lanes.map((lane) => {
      const box = {
        left: set.x + LANE_STRIP,
        right: set.x + set.length,
        top,
        bottom: top + lane.size
      };
      top = box.bottom;
      return [lane.id, box];
    })
  );
}

export const placedIn = (graph: LayoutGraph, places: ReadonlyMap<string, Partial<LayoutCard>>) => ({
  ...graph,
  cards: graph.cards.map((c) => (places.has(c.id) ? { ...c, ...places.get(c.id) } : c))
});

// ---- 1. columns ----

/**
 * The column of every card in `ids`, counted from the left without empty ones. Cards with wires
 * take the place the whole workflow gives them, and so do the cards `between`: outside, but on the
 * way from one card in the lanes to another, so they need their column free. The rest, notes too, stay in the column they are
 * nearest to; with no wires at all, the columns are the ones the person made.
 */
function sharedColumns(
  graph: LayoutGraph,
  ids: ReadonlySet<string>,
  lanes: readonly (readonly string[])[],
  between: ReadonlySet<string>,
  anew: boolean
): Map<string, number> {
  const mine = graph.cards.filter((c) => ids.has(c.id) || between.has(c.id));
  const wired = new Set(
    graph.wires.filter((w) => w.source !== w.target).flatMap((w) => [w.source, w.target])
  );
  // By the wires among these: a node outside that feeds a lane takes no column in it.
  const own = new Set(mine.map((c) => c.id));
  const ranks = columnRanks({
    cards: mine,
    wires: graph.wires.filter((w) => own.has(w.source) && own.has(w.target))
  });
  const rank = new Map<string, number>();
  for (const c of mine) if (c.kind === 'card' && wired.has(c.id)) rank.set(c.id, ranks.get(c.id)!);
  if (rank.size === 0) {
    columnsOf(mine).forEach((column, i) => column.forEach((c) => rank.set(c.id, i)));
    return rank;
  }
  const used = [...new Set(rank.values())].sort((a, b) => a - b);
  for (const [id, r] of rank) rank.set(id, used.indexOf(r));

  const middle = used.map((_, i) => {
    const xs = mine
      .filter((c) => rank.get(c.id) === i)
      .map((c) => c.x + c.width / 2)
      .sort((a, b) => a - b);
    return xs[Math.floor(xs.length / 2)];
  });
  for (const lane of lanes) {
    const count = used.map((_, i) => lane.filter((id) => rank.get(id) === i).length);
    for (const c of mine.filter((one) => lane.includes(one.id) && !rank.has(one.id))) {
      const key = (i: number) => (anew ? count[i] : Math.abs(middle[i] - c.x - c.width / 2));
      const best = used.map((_, i) => i).reduce((a, b) => (key(b) < key(a) ? b : a));
      rank.set(c.id, best);
      count[best]++;
    }
  }
  return rank;
}

/** The x of every column, the first at `left`: as wide as its widest card, tags included. */
function columnXs(
  cards: readonly LayoutCard[],
  column: ReadonlyMap<string, number>,
  left: number,
  gapX: number
): number[] {
  const xs: number[] = [];
  let edge = left;
  for (let i = 0; i <= Math.max(-1, ...column.values()); i++) {
    const own = cards.filter((c) => column.get(c.id) === i);
    xs[i] = up(edge + Math.max(0, ...own.map((c) => c.tags?.left ?? 0)));
    edge = xs[i] + Math.max(0, ...own.map((c) => c.width + (c.tags?.right ?? 0))) + gapX;
  }
  return xs;
}

// ---- 2. one lane ----

/**
 * The parts of a lane that hang together, each moved up as far as the parts above it allow. In a
 * column the cards keep their order.
 */
function closeUp(cards: LayoutCard[], wires: readonly LayoutWire[], gapY: number): LayoutCard[] {
  const part = new Map(cards.map((c) => [c.id, c.id]));
  const root = (id: string): string => {
    let at = id;
    while (part.get(at) !== at) at = part.get(at)!;
    return at;
  };
  for (const w of wires) part.set(root(w.source), root(w.target));
  const parts = new Map<string, LayoutCard[]>();
  for (const c of cards) {
    const id = root(c.id);
    if (!parts.has(id)) parts.set(id, []);
    parts.get(id)!.push(c);
  }
  const was = new Map(cards.map((c) => [c.id, c.y]));
  const done: LayoutCard[] = [];
  const topOf = (own: LayoutCard[]) => Math.min(...own.map((c) => c.y));
  for (const own of [...parts.values()].sort((a, b) => topOf(a) - topOf(b))) {
    // What each card already placed rules out, as ranges of the shift.
    const taken = own.flatMap((a) => {
      const [left, right] = cardSpanX(a);
      return done.flatMap((b): Array<[number, number]> => {
        const [from, to] = cardSpanX(b);
        if (right <= from || to <= left) return [];
        const below = b.y + b.height + gapY - a.y;
        return [[was.get(b.id)! <= a.y ? -Infinity : b.y - gapY - a.height - a.y, below]];
      });
    });
    let dy = -topOf(own);
    for (const [from, to] of taken.sort((a, b) => a[0] - b[0])) {
      if (from < dy && dy < to) dy = up(to);
    }
    done.push(...own.map((c) => ({ ...c, y: c.y + dy })));
  }
  return done;
}

/** The cards of one lane, top at 0, in the order given for each column. */
function arrangeLane(
  cards: readonly LayoutCard[],
  wires: readonly LayoutWire[],
  order: (card: LayoutCard) => number,
  options: LayoutOptions
): LayoutCard[] {
  const ends = new Map<number, number>();
  const stacked = [...cards]
    .sort((a, b) => order(a) - order(b))
    .map((c) => {
      const y = ends.get(c.x) ?? 0;
      ends.set(c.x, up(y + c.height + options.gapY));
      return { ...c, y, kind: 'card' as const };
    });
  const settled = settle({ cards: stacked, wires: [...wires] }, options).cards;
  const kind = new Map(cards.map((c) => [c.id, c.kind]));
  return closeUp(settled, wires, options.gapY).map((c) => ({ ...c, kind: kind.get(c.id)! }));
}

// ---- 3. fit and stack ----

export const laneKey = (setId: string, laneId: string) => `${setId}\u0000${laneId}`;

/**
 * The height the lanes need, by {@link laneKey}, for the return wires of loops: a loop comes back
 * under its cards, and that is still inside the lane of the lowest of them.
 */
export function loopRoom(graph: LayoutGraph, sets: readonly LayoutLaneSet[]): Map<string, number> {
  const loops = [...loopbackLanes(graph).values()];
  const room = new Map<string, number>();
  if (!loops.length) return room;
  const cards = cardIndex(graph);
  for (const { laneY, body } of loops) {
    const own = [...body].map((id) => cards.get(id)!).filter((c) => c?.kind === 'card');
    if (!own.length) continue;
    const lowest = own.reduce((a, b) => (b.y + b.height > a.y + a.height ? b : a));
    for (const set of sets) {
      const boxes = laneBoxes(set);
      for (const lane of set.lanes.filter((l) => l.cards.includes(lowest.id))) {
        const need = laneY + LANE_PADDING - boxes.get(lane.id)!.top;
        const key = laneKey(set.id, lane.id);
        room.set(key, Math.max(room.get(key) ?? 0, need));
      }
    }
  }
  return room;
}

interface Placed {
  graph: LayoutGraph;
  sets: LayoutLaneSet[];
}

/** Every set with its lanes arranged and stacked, each as high as its cards and loops need. */
function stackSets(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  order: (card: LayoutCard) => number,
  options: LayoutOptions
): Placed {
  const byId = cardIndex(graph);
  const arranged = new Map<LayoutLane, LayoutCard[]>();
  for (const lane of sets.flatMap((s) => s.lanes)) {
    const ids = new Set(lane.cards);
    const wires = graph.wires.filter(
      (w) => !w.loopback && w.source !== w.target && ids.has(w.source) && ids.has(w.target)
    );
    const cards = lane.cards.map((id) => byId.get(id)!);
    arranged.set(lane, arrangeLane(cards, wires, order, options));
  }
  const stack = (room: ReadonlyMap<string, number>): Placed => {
    const places = new Map<string, LayoutCard>();
    const next = sets.map((set): LayoutLaneSet => {
      let top = set.y + LANE_TITLE;
      const lanes = set.lanes.map((lane) => {
        const cards = arranged.get(lane)!;
        const height = cards.length ? boundsOf(cards).bottom : 0;
        const size = up(
          Math.max(
            MIN_LANE_SIZE,
            height + 2 * LANE_PADDING,
            room.get(laneKey(set.id, lane.id)) ?? 0
          )
        );
        for (const c of cards) places.set(c.id, { ...c, y: top + LANE_PADDING + c.y });
        top += size;
        return { ...lane, size };
      });
      return { ...set, lanes };
    });
    return { graph: placedIn(graph, places), sets: next };
  };

  let placed = stack(new Map());
  const room = loopRoom(placed.graph, placed.sets);
  if (room.size) placed = stack(room);
  const ends = [...loopbackLanes(placed.graph)];
  const cards = cardIndex(placed.graph);
  return {
    ...placed,
    sets: placed.sets.map((set) => {
      const ids = new Set(set.lanes.flatMap((l) => (l.under ? [] : l.cards)));
      if (!ids.size) return set;
      const xs = ends.flatMap(([id, { points }]) => {
        const wire = graph.wires.find((w) => w.id === id)!;
        return ids.has(wire.source) && ids.has(wire.target) ? points.map(([x]) => x) : [];
      });
      const right = Math.max(...xs, boundsOf([...ids].map((id) => cards.get(id)!)).right);
      return { ...set, length: up(right + LANE_PADDING - set.x) };
    })
  };
}

/** What it costs when wires run behind cards they have nothing to do with. */
function behindCost(graph: LayoutGraph, paths: readonly WirePath[]): number {
  let count = 0;
  for (const { wire, points } of paths) {
    for (const c of graph.cards) {
      if (c.id !== wire.source && c.id !== wire.target && runsBehind(points, c)) count++;
    }
  }
  return count * BEHIND_COST;
}

/** Whether a path crosses a card, more than along its edge. */
function runsBehind(points: ReadonlyArray<readonly [number, number]>, c: LayoutCard): boolean {
  const left = c.x + 4;
  const right = c.x + c.width - 4;
  const top = c.y + 4;
  const bottom = c.y + c.height - 4;
  // Most paths are nowhere near most cards.
  const box = pathBox(points);
  if (box[0] > right || box[2] < left || box[1] > bottom || box[3] < top) return false;
  const rising = isRising(points);
  for (let i = firstSegmentAt(points, left); i < points.length - 1; i++) {
    const [px, py] = points[i];
    const [x, y] = points[i + 1];
    if (rising && px > right) return false;
    if (Math.max(x, px) < left || Math.min(x, px) > right) continue;
    if (Math.max(y, py) < top || Math.min(y, py) > bottom) continue;
    if (x === px) return true;
    // The part of the piece between the sides of the card.
    const at = (t: number) => py + ((t - px) / (x - px)) * (y - py);
    const a = at(Math.max(left, Math.min(x, px)));
    const b = at(Math.min(right, Math.max(x, px)));
    if (Math.max(a, b) >= top && Math.min(a, b) <= bottom) return true;
  }
  return false;
}

/** How far the lanes reach down, all sets together. */
const heightOf = (sets: readonly LayoutLaneSet[]) =>
  sets.reduce((sum, set) => sum + setBox(set).bottom - set.y, 0);

/**
 * The cards of all lanes in their columns, ordered so that wires are short and rarely cross. The
 * order the person made is where it starts, and it stays unless another is better.
 */
function arrangeSets(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  options: LayoutOptions,
  anew: boolean,
  between: ReadonlySet<string> = new Set()
): LaneLayout & { columns: Map<string, number> } {
  /** The x of the cards between, for the caller. */
  const columns = new Map<string, number>();
  const inLanes = new Set(sets.flatMap((s) => s.lanes.flatMap((l) => l.cards)));
  let start: LayoutGraph = graph;
  const places = new Map<string, Partial<LayoutCard>>();
  for (const set of sets) {
    const lanes = set.lanes.map((l) => l.cards);
    const ids = new Set(lanes.flat());
    const cards = graph.cards.filter((c) => ids.has(c.id));
    const column = sharedColumns(graph, ids, lanes, between, anew);
    const all = graph.cards.filter((c) => column.has(c.id));
    const xs = columnXs(all, column, set.x + LANE_STRIP + LANE_PADDING, options.gapX);
    for (const c of cards) places.set(c.id, { x: xs[column.get(c.id)!] });
    for (const c of all) if (between.has(c.id)) columns.set(c.id, xs[column.get(c.id)!]);
  }
  start = placedIn(graph, places);

  const inner = (g: LayoutGraph): LayoutGraph => ({
    ...g,
    cards: g.cards.filter((c) => inLanes.has(c.id)),
    wires: g.wires.filter((w) => inLanes.has(w.source) && inLanes.has(w.target))
  });
  // The same places come up again and again once the order settles, so each is measured once.
  const costs = new Map<string, number>();
  const cost = (p: Placed) => {
    const own = inner(p.graph);
    const key = own.cards
      .map(
        (c) => `${c.x},${c.y},${c.outputs.map((h) => h.portId)},${c.inputs.map((h) => h.portId)}`
      )
      .join(';');
    let wired = costs.get(key);
    if (wired === undefined) {
      const metrics = measure(own, options);
      wired = layoutCost(own, options, metrics) + behindCost(own, metrics.wires);
      costs.set(key, wired);
    }
    return wired + HEIGHT_COST * heightOf(p.sets);
  };

  const steps: LayoutProposal[] = [];
  const was = new Map(graph.cards.map((c, i) => [c.id, anew ? i : c.y + c.height / 2]));
  let best = stackSets(start, sets, (c) => was.get(c.id)!, options);
  // As many cards as the sweep takes; more than that stay in the order they had.
  if (inLanes.size > MAX_SWEEP_CARDS) return { ...best, steps: [], columns };
  let bestCost = cost(best);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let better = false;
    // The order of the cards: by the middle of what they are wired to, in any lane.
    let current = best;
    for (let i = 0; i < ORDER_ROUNDS; i++) {
      const at = new Map(current.graph.cards.map((c) => [c.id, c]));
      const key = new Map(
        [...inLanes].map((id) => {
          const c = at.get(id)!;
          const pulls = current.graph.wires.flatMap((w) => {
            if (w.loopback || w.source === w.target || (w.source !== id && w.target !== id))
              return [];
            const other = at.get(w.source === id ? w.target : w.source);
            if (!other || !inLanes.has(other.id)) return [];
            if (i % 3 === 0 && other.x > c.x) return [];
            if (i % 3 === 1 && other.x < c.x) return [];
            const out = at.get(w.source)!.outputs.find((h) => h.portId === w.sourcePort);
            const into = at.get(w.target)!.inputs.find((h) => h.portId === w.targetPort);
            const offset = out && into ? into.dy - out.dy : 0;
            return [other.y + (w.source === id ? offset : -offset) + c.height / 2];
          });
          const mean = pulls.reduce((sum, y) => sum + y, 0) / pulls.length;
          return [id, pulls.length ? mean : c.y + c.height / 2];
        })
      );
      current = stackSets(best.graph, sets, (c) => key.get(c.id)!, options);
      const now = cost(current);
      if (now < bestCost) {
        [best, bestCost, better] = [current, now, true];
      }
    }
    // The order of the ports, with every wire in view; then the cards again.
    let ported = best.graph;
    const found: LayoutProposal[] = [];
    let metrics = measure(ported, options);
    for (const id of inLanes) {
      const step = propose(ported, id, 'ports', options, { before: metrics });
      if (!step.accepted) continue;
      ported = step.graph;
      metrics = step.after;
      found.push(step);
    }
    if (found.length) {
      const middle = new Map(best.graph.cards.map((c) => [c.id, c.y]));
      const next = stackSets(ported, sets, (c) => middle.get(c.id)!, options);
      const now = cost(next);
      if (now < bestCost) {
        [best, bestCost, better] = [next, now, true];
        steps.push(...found);
      }
    }
    if (!better) break;
  }
  return { ...best, steps, columns };
}

// ---- 4. outside ----

/** The lanes as something the other cards cannot be on: a note as large as the set. */
export const asBlock = (set: LayoutLaneSet): LayoutCard => {
  const box = setBox(set);
  return {
    id: `/lanes/${set.id}`,
    kind: 'note',
    x: box.left,
    y: box.top,
    width: box.right - box.left,
    height: box.bottom - box.top,
    inputs: [],
    outputs: []
  };
};

function moveSet(placed: Placed, set: LayoutLaneSet, dx: number, dy: number): Placed {
  const ids = new Set(set.lanes.flatMap((l) => l.cards));
  return {
    graph: {
      ...placed.graph,
      cards: placed.graph.cards.map((c) => (ids.has(c.id) ? { ...c, x: c.x + dx, y: c.y + dy } : c))
    },
    sets: placed.sets.map((s) => (s.id === set.id ? { ...s, x: s.x + dx, y: s.y + dy } : s))
  };
}

/** Tidy up: the lanes stay where they are and take the size their cards need. */
export function tidyWithLanes(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  options: LayoutOptions
): LaneLayout {
  let result = tidyOnce(graph, sets, options);
  // Closer columns or a new port order can leave more to tidy.
  for (let round = 1; round < MAX_ROUNDS; round++) {
    const next = tidyOnce(result.graph, result.sets, options);
    const same = next.graph.cards.every((c, i) => {
      const was = result.graph.cards[i];
      return c.x === was.x && c.y === was.y;
    });
    if (same && next.steps.length === 0) break;
    result = { ...next, steps: [...result.steps, ...next.steps] };
  }
  return result;
}

function tidyOnce(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  options: LayoutOptions
): LaneLayout {
  const inLanes = new Set(sets.flatMap((s) => s.lanes.flatMap((l) => l.cards)));
  const onGrid = sets.map((s) => ({ ...s, x: snap(s.x), y: snap(s.y) }));
  const feeds = reached(graph, inLanes, true);
  const between = new Set([...reached(graph, inLanes, false)].filter((id) => feeds.has(id)));
  const arranged = arrangeSets(graph, onGrid, options, false, between);
  const columns = new Map([...arranged.columns].map(([id, x]) => [id, { x }]));
  let placed: Placed = { ...arranged, graph: placedIn(arranged.graph, columns) };
  if (graph.bus) {
    // One shift for each column, so the columns stay shared.
    const own = (g: LayoutGraph) => ({ ...g, cards: g.cards.filter((c) => inLanes.has(c.id)) });
    const moved = withLanes(own(placed.graph), own(graph));
    const next = placedIn(placed.graph, new Map(moved.cards.map((c) => [c.id, c])));
    placed = {
      graph: next,
      sets: placed.sets.map((s) => {
        const ids = new Set(s.lanes.flatMap((l) => l.cards));
        const cards = next.cards.filter((c) => ids.has(c.id));
        if (!cards.length) return s;
        const box = boundsOf(cards);
        const x = Math.min(s.x, box.left - LANE_STRIP - LANE_PADDING);
        return { ...s, x, length: up(box.right + LANE_PADDING - x) };
      })
    };
  }
  // A set that grew into the one below it.
  const done: Box[] = [];
  for (const { id } of [...placed.sets].sort((a, b) => a.y - b.y)) {
    const set = placed.sets.find((s) => s.id === id)!;
    const { dy } = wayOut([setBox(set)], done, options, false);
    const down = dy < 0 ? up(Math.max(...done.map((b) => b.bottom)) + options.gapY - set.y) : dy;
    if (down) placed = moveSet(placed, set, 0, down);
    done.push(setBox(placed.sets.find((s) => s.id === id)!));
  }
  // The rest as today, with the lanes in the way.
  const outside = tidyGraph(
    {
      ...placed.graph,
      cards: [...placed.graph.cards.filter((c) => !inLanes.has(c.id)), ...placed.sets.map(asBlock)],
      wires: placed.graph.wires.filter((w) => !inLanes.has(w.source) && !inLanes.has(w.target))
    },
    options
  );
  let next = placedIn(placed.graph, new Map(outside.graph.cards.map((c) => [c.id, c])));
  // A note that is not in a lane stays, unless a lane has grown over it.
  const taken = [...placed.sets.map(setBox), ...cardsOf(next).map(boxOf)];
  for (const note of next.cards.filter((c) => c.kind !== 'card' && !inLanes.has(c.id))) {
    const { dx, dy } = wayOut([boxOf(note)], placed.sets.map(setBox), options);
    if (!dx && !dy) continue;
    const off = wayOut([boxOf(note)], taken, options);
    next = placedIn(
      next,
      new Map([[note.id, { x: snap(note.x) + off.dx, y: snap(note.y) + off.dy }]])
    );
    taken.push(boxOf(next.cards.find((c) => c.id === note.id)!));
  }
  return { graph: next, sets: placed.sets, steps: [...arranged.steps, ...outside.steps] };
}

/** Every card reached from `from` along the wires, or against them. */
function reached(graph: LayoutGraph, from: ReadonlySet<string>, back: boolean): Set<string> {
  const found = new Set<string>();
  const queue = [...from];
  for (const id of queue) {
    for (const w of graph.wires) {
      if (w.loopback) continue;
      const [a, b] = back ? [w.target, w.source] : [w.source, w.target];
      if (a === id && !from.has(b) && !found.has(b)) {
        found.add(b);
        queue.push(b);
      }
    }
  }
  return found;
}

/** Auto layout: everything anew, the sets below each other. */
export function arrangeWithLanes(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  options: LayoutOptions,
  origin: { x: number; y: number }
): LaneLayout {
  const inLanes = new Set(sets.flatMap((s) => s.lanes.flatMap((l) => l.cards)));
  const feeds = reached(graph, inLanes, true);
  const fed = reached(graph, inLanes, false);
  // Fed by the lanes and feeding them: no side is right, so under the lanes, in their columns.
  const under = new Set([...feeds].filter((id) => fed.has(id)));
  const before = new Set([...feeds].filter((id) => !fed.has(id)));
  const after = new Set([...fed].filter((id) => !feeds.has(id)));
  // So goes what those feed, or its wires would run across the lanes, and every other branch.
  for (let changed = true; changed; ) {
    changed = false;
    for (const w of graph.wires) {
      if (!w.loopback && under.has(w.source) && after.delete(w.target)) {
        under.add(w.target);
        changed = true;
      }
      const known = (id: string) =>
        inLanes.has(id) || before.has(id) || after.has(id) || under.has(id);
      if (known(w.source) === known(w.target)) continue;
      const [from, to] = known(w.source) ? [w.source, w.target] : [w.target, w.source];
      (after.has(from) ? after : under).add(to);
      changed = true;
    }
  }

  // The cards under the lanes share their columns: a lane like the others, only not drawn.
  const last = sets.at(-1)!;
  const all = sets.map(
    (s): LayoutLaneSet => ({
      ...s,
      lanes:
        s === last && under.size
          ? [...s.lanes, { id: '/under', size: 0, cards: [...under], under: true }]
          : [...s.lanes]
    })
  );
  const arranged = arrangeSets(
    graph,
    all.map((s) => ({ ...s, x: 0, y: 0 })),
    options,
    true
  );
  let placed: Placed = {
    graph: arranged.graph,
    sets: arranged.sets.map((s) => ({ ...s, lanes: s.lanes.filter((l) => !l.under) }))
  };
  if (under.size) {
    // Room for the edge of the lanes.
    const places = new Map(
      placed.graph.cards
        .filter((c) => under.has(c.id))
        .map((c) => [c.id, { y: c.y + options.gapY }])
    );
    placed = { ...placed, graph: placedIn(placed.graph, places) };
  }

  const steps = [...arranged.steps];
  // Left and right of the lanes: columns counted away from them, each card level with its wires.
  const beside = (ids: ReadonlySet<string>, side: 'left' | 'right', x: number): number => {
    if (ids.size === 0) return x;
    const cards = placed.graph.cards.filter((c) => ids.has(c.id));
    const wires = placed.graph.wires.filter((w) => ids.has(w.source) && ids.has(w.target));
    const own: LayoutGraph = { cards, wires };
    const ranks = columnRanks(own);
    if (side === 'left') {
      // As near to the lanes as what they feed allows.
      const max = Math.max(...ranks.values());
      const late = new Map<string, number>();
      const order = [...cards].sort((a, b) => ranks.get(b.id)! - ranks.get(a.id)!);
      for (const c of order) {
        const next = wires.filter((w) => !w.loopback && w.source === c.id && late.has(w.target));
        late.set(c.id, Math.min(max, ...next.map((w) => late.get(w.target)! - 1)));
      }
      const min = Math.min(...late.values());
      for (const [id, r] of late) ranks.set(id, r - min);
    }
    const xs = columnXs(cards, ranks, 0, options.gapX);
    const width = Math.max(
      ...cards.map((c) => xs[ranks.get(c.id)!] + c.width + (c.tags?.right ?? 0))
    );
    const left = side === 'left' ? x - up(width) : x;
    const ends = new Map<number, number>();
    const level = (c: LayoutCard): number => {
      const ys = placed.graph.wires.flatMap((w) => {
        if (w.loopback || (w.source !== c.id && w.target !== c.id)) return [];
        const id = w.source === c.id ? w.target : w.source;
        if (!inLanes.has(id)) return [];
        const other = placed.graph.cards.find((o) => o.id === id)!;
        const port = [...other.inputs, ...other.outputs].find(
          (h) => h.portId === (w.source === c.id ? w.targetPort : w.sourcePort)
        );
        return [other.y + (port?.dy ?? 0)];
      });
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
    };
    const pull = new Map(cards.map((c) => [c.id, level(c)]));
    const stacked = [...cards]
      .sort((a, b) => pull.get(a.id)! - pull.get(b.id)!)
      .map((c) => {
        const r = ranks.get(c.id)!;
        const y = Math.max(ends.get(r) ?? 0, 0);
        ends.set(r, up(y + c.height + options.gapY));
        return { ...c, x: left + xs[r], y };
      });
    const held = placed.graph.cards
      .filter((c) => inLanes.has(c.id))
      .map((c) => ({ ...c, kind: 'note' as const }));
    const settled = settle({ cards: [...stacked, ...held], wires: placed.graph.wires }, options);
    placed = {
      ...placed,
      graph: placedIn(
        placed.graph,
        new Map(settled.cards.filter((c) => ids.has(c.id)).map((c) => [c.id, { x: c.x, y: c.y }]))
      )
    };
    return left;
  };

  // The sets below each other, the cards under the lanes with the last one.
  let y = 0;
  for (const { id } of [...placed.sets]) {
    const set = placed.sets.find((s) => s.id === id)!;
    const withUnder = id === last.id && under.size > 0;
    placed = moveSet(placed, set, 0, y);
    if (withUnder) {
      const places = new Map(
        placed.graph.cards.filter((c) => under.has(c.id)).map((c) => [c.id, { y: c.y + y }])
      );
      placed = { ...placed, graph: placedIn(placed.graph, places) };
    }
    y = up(setBox(placed.sets.find((s) => s.id === id)!).bottom + 2 * options.gapY);
  }
  beside(before, 'left', -options.gapX);
  beside(after, 'right', up(Math.max(...placed.sets.map((s) => setBox(s).right)) + options.gapX));

  // What has nothing to do with the lanes, and the notes, below all that.
  const known = new Set([...inLanes, ...before, ...after, ...under]);
  const main = placed.graph.cards.filter((c) => known.has(c.id));
  const boxes = [...placed.sets.map(setBox), ...main.map(boxOf)];
  const left = Math.min(...boxes.map((b) => b.left));
  const top = Math.min(...boxes.map((b) => b.top));
  const [dx, dy] = [snap(origin.x - left), snap(origin.y - top)];
  const shift = new Map(main.map((c) => [c.id, { x: c.x + dx, y: c.y + dy }]));
  const moved = placedIn(placed.graph, shift);
  const nextSets = placed.sets.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy }));
  const bottom = Math.max(...boxes.map((b) => b.bottom)) + dy;
  const rest = moved.cards.filter((c) => !known.has(c.id));
  if (rest.some((c) => c.kind === 'card')) {
    const ids = new Set(rest.filter((c) => c.kind === 'card').map((c) => c.id));
    const found = arrangeGraph(
      {
        cards: rest.filter((c) => ids.has(c.id)),
        wires: graph.wires.filter((w) => ids.has(w.source) && ids.has(w.target))
      },
      options,
      { x: origin.x, y: up(bottom + 2 * options.gapY) }
    );
    steps.push(...found.steps);
    for (const c of found.graph.cards) shift.set(c.id, c);
  }
  let next = placedIn(moved, shift);
  // Notes beside the card they were beside.
  const taken = [
    ...nextSets.map(setBox),
    ...next.cards.filter((c) => c.kind === 'card').map(boxOf)
  ];
  const old = new Map(graph.cards.map((c) => [c.id, c]));
  for (const note of rest.filter((c) => c.kind !== 'card')) {
    const apart = (c: LayoutCard) =>
      Math.hypot(c.x + c.width / 2 - note.x - note.width / 2, c.y - note.y);
    const cards = graph.cards.filter((c) => c.kind === 'card');
    if (!cards.length) break;
    const near = cards.reduce((a, b) => (apart(b) < apart(a) ? b : a));
    const now = next.cards.find((c) => c.id === near.id)!;
    const to = {
      ...note,
      x: snap(note.x + now.x - old.get(near.id)!.x),
      y: snap(note.y + now.y - old.get(near.id)!.y)
    };
    const off = wayOut([boxOf(to)], taken, { gapX: LAYOUT_GRID, gapY: LAYOUT_GRID });
    const at = { ...to, x: to.x + off.dx, y: to.y + off.dy };
    next = placedIn(next, new Map([[note.id, at]]));
    taken.push(boxOf(at));
  }
  return { graph: next, sets: nextSets, steps };
}
