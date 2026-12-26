/**
 * Node layout: whole workflows and selections.
 *
 * The sweep is good at one connected graph. A canvas holds more: several graphs, loose cards,
 * notes, a drawn bus, and sometimes only a selection is meant. This module takes the canvas apart
 * and gives the sweep one connected group at a time.
 *
 * `tidyGraph` (Tidy up) keeps what is there: every group stays where it is, loose cards stay in
 * their column unless something is on them, a bus keeps its place and gets a free lane between the columns.
 * `arrangeGraph` (`layout auto`) starts over: the groups below each other, the loose cards in rows
 * under them, every note beside the card it was beside.
 *
 * @module layout/arrange
 */

import { clearOfBus } from './keepClear.js';
import { measure } from './measure.js';
import { columnGrid, columnRanks } from './primitives.js';
import { columnsOf, layoutCost, settle } from './settle.js';
import { sweep, type SweepResult } from './sweep.js';
import {
  ARRANGE_BUDGET,
  BUS_CLEARANCE,
  cardSpanX,
  LAYOUT_GRID,
  MAX_SWEEP_CARDS,
  spent,
  TIDY_BUDGET,
  type LayoutCard,
  type LayoutGraph,
  type LayoutOptions
} from './types.js';

/** The sweep and `settle` in turn at most. */
const MAX_ROUNDS = 4;
/** A layout the sweep cannot better is pulled together only for a gain of this much (px and share). */
const LOOSE_GAIN = 600;
const LOOSE_SHARE = 0.4;
/** What it costs to move a card one pixel away from the others of its group. */
const MOVE_COST = 0.25;
/** The air a note needs beside it: people put notes close to what they are about. */
const NOTE_CLEARANCE = 20;
/** The room between two groups, in stacked gaps. */
const GROUP_GAPS = 2;
/** Rows of loose cards are at least this wide. */
const MIN_ROW = 1600;
/** Rounds of ordering the cards of each column by what they connect to. */
const ORDER_ROUNDS = 8;

const snap = (value: number) => Math.round(value / LAYOUT_GRID) * LAYOUT_GRID;
const up = (value: number) => Math.ceil(value / LAYOUT_GRID) * LAYOUT_GRID;

type Layout = Pick<SweepResult, 'graph' | 'steps' | 'phases'>;

/** The ids of the cards that hang together, in the order of the cards. */
function groupsOf(graph: LayoutGraph, ids: ReadonlySet<string>): string[][] {
  const next = new Map([...ids].map((id) => [id, new Set<string>()]));
  for (const { source, target } of graph.wires) {
    if (source === target || !ids.has(source) || !ids.has(target)) continue;
    next.get(source)!.add(target);
    next.get(target)!.add(source);
  }
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const group = [id];
    for (let i = 0; i < group.length; i++) {
      for (const other of next.get(group[i])!) {
        if (!seen.has(other)) {
          seen.add(other);
          group.push(other);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** The air it needs beside it, when that is less than a card needs. */
  clearance?: number;
}

export function boundsOf(cards: readonly LayoutCard[]): Box {
  const spans = cards.map(cardSpanX);
  return {
    left: Math.min(...spans.map(([left]) => left)),
    right: Math.max(...spans.map(([, right]) => right)),
    top: Math.min(...cards.map((c) => c.y)),
    bottom: Math.max(...cards.map((c) => c.y + c.height))
  };
}

export const boxOf = (card: LayoutCard): Box => ({
  ...boundsOf([card]),
  clearance: card.clearance
});

/**
 * The shortest way for a block of boxes to get off the others, on the grid: zero when nothing is
 * in the way, always found, since past the last box there is room.
 */
export function wayOut(
  block: readonly Box[],
  others: readonly Box[],
  { gapX, gapY }: Pick<LayoutOptions, 'gapX' | 'gapY'>,
  sideways = true
): { dx: number; dy: number } {
  const free = (dx: number, dy: number) =>
    block.every((a) =>
      others.every((b) => {
        const gx = Math.max(b.left - a.right - dx, a.left + dx - b.right);
        const gy = Math.max(b.top - a.bottom - dy, a.top + dy - b.bottom);
        const beside = Math.min(gapX, a.clearance ?? gapX, b.clearance ?? gapX);
        return !((gx < 0 && gy < gapY) || (gy < 0 && gx < beside));
      })
    );
  if (free(0, 0)) return { dx: 0, dy: 0 };
  const dxs = new Set<number>();
  const dys = new Set<number>();
  for (const a of block) {
    for (const b of others) {
      dys.add(up(b.bottom + gapY - a.top)).add(-up(a.bottom + gapY - b.top));
      const beside = Math.min(gapX, a.clearance ?? gapX, b.clearance ?? gapX);
      if (sideways) dxs.add(up(b.right + beside - a.left)).add(-up(a.right + beside - b.left));
    }
  }
  const ways = [
    ...[...dys].map((dy) => ({ dx: 0, dy })),
    ...[...dxs].map((dx) => ({ dx, dy: 0 }))
  ].sort((a, b) => Math.abs(a.dx + a.dy) - Math.abs(b.dx + b.dy) || b.dx + b.dy - (a.dx + a.dy));
  return ways.find(({ dx, dy }) => free(dx, dy)) ?? { dx: 0, dy: 0 };
}

function shifted(graph: LayoutGraph, dx: number, dy: number): LayoutGraph {
  if (!dx && !dy) return graph;
  return {
    ...graph,
    cards: graph.cards.map((c) => (c.kind === 'card' ? { ...c, x: c.x + dx, y: c.y + dy } : c))
  };
}

export const cardsOf = (graph: LayoutGraph) => graph.cards.filter((c) => c.kind === 'card');

// ---- the lane of a bus ----

/**
 * The columns moved apart where an upright piece of a bus runs, so that it has a lane of its own.
 * Every column stays on the side of the bus where most of its cards were.
 */
export function withLanes(graph: LayoutGraph, start: LayoutGraph): LayoutGraph {
  const uprights = [...new Set((graph.bus ?? []).filter((b) => b.height > 0).map((b) => b.x))].sort(
    (a, b) => a - b
  );
  if (uprights.length === 0) return graph;
  const was = new Map(
    start.cards.map((c) => {
      const [left, right] = cardSpanX(c);
      return [c.id, (left + right) / 2];
    })
  );
  const columns = columnsOf(cardsOf(graph));
  const shift = columns.map(() => 0);
  uprights.forEach((x, n) => {
    // How many columns stay left of the bus so that the fewest cards change sides.
    const wrong = (split: number) =>
      columns.reduce(
        (sum, column, i) =>
          sum + column.filter((c) => (i < split ? was.get(c.id)! > x : was.get(c.id)! <= x)).length,
        0
      );
    const splits = [...columns.keys(), columns.length];
    const split = splits.reduce((best, i) => (wrong(i) < wrong(best) ? i : best), 0);
    const boxes = columns.map(boundsOf);
    if (split > 0 && n === 0) {
      const over = Math.max(
        ...boxes.slice(0, split).map((b, i) => b.right + shift[i] + BUS_CLEARANCE - x)
      );
      if (over > 0) for (let i = 0; i < split; i++) shift[i] -= up(over);
    }
    if (split < columns.length) {
      const over = Math.max(
        ...boxes.slice(split).map((b, i) => x + BUS_CLEARANCE - b.left - shift[split + i])
      );
      if (over > 0) for (let i = split; i < columns.length; i++) shift[i] += up(over);
    }
  });
  const move = new Map(columns.flatMap((column, i) => column.map((c) => [c.id, shift[i]])));
  return {
    ...graph,
    cards: graph.cards.map((c) => (move.get(c.id) ? { ...c, x: c.x + move.get(c.id)! } : c))
  };
}

// ---- one connected group ----

/**
 * The sweep and `settle` in turn, as long as it gets better. `effort` is what a layout costs on
 * top, for how far it is from the one the person made.
 */
function polished(
  start: LayoutGraph,
  options: LayoutOptions,
  effort: (graph: LayoutGraph) => number = () => 0
): Layout & { cost: number } {
  const layout = (
    graph: LayoutGraph,
    steps: SweepResult['steps'] = [],
    phases: SweepResult['phases'] = []
  ) => ({ graph, steps, phases, cost: layoutCost(graph, options) + effort(graph) });
  let current = layout(start);
  let best = current;
  // The first round runs whatever is left: it gets the cards off each other and off the return lanes.
  const more = goOn(start, options, () => best.graph);
  for (let round = 0; round < MAX_ROUNDS && (round === 0 || more()); round++) {
    const swept = sweep(current.graph, options);
    if (!swept.accepted && round > 0) break;
    const steps = [...current.steps, ...swept.steps];
    const phases = [...current.phases, ...swept.phases];
    current = layout(settle(swept.graph, options), steps, phases);
    for (const next of [layout(swept.graph, steps, phases), current]) {
      if (next.cost < best.cost) best = next;
    }
  }
  return best;
}

/** How often a card is on or too close to another, or to a return lane. */
function crowding(graph: LayoutGraph, options: LayoutOptions): number {
  const { overlaps, spacing } = measure(graph, options);
  return overlaps + spacing;
}

/**
 * Whether another round is worth it: while there is budget, and after that as long as something is
 * too close and the last round made it less.
 */
function goOn(start: LayoutGraph, options: LayoutOptions, now: () => LayoutGraph): () => boolean {
  let last: number | undefined;
  return () => {
    if (!spent(options)) return true;
    const before = last ?? crowding(start, options);
    last = crowding(now(), options);
    return last > 0 && last < before;
  };
}

/** What moving the cards of a group costs: a little for every pixel up or down, as a group free. */
function effortFrom(start: LayoutGraph): (graph: LayoutGraph) => number {
  const was = new Map(cardsOf(start).map((c) => [c.id, c.y]));
  return (graph) => {
    const moves = cardsOf(graph)
      .map((c) => c.y - was.get(c.id)!)
      .sort((a, b) => a - b);
    const middle = moves[Math.floor(moves.length / 2)] ?? 0;
    return MOVE_COST * moves.reduce((sum, dy) => sum + Math.abs(dy - middle), 0);
  };
}

/** Back to the top-left corner the cards had, on the grid. */
function backTo(start: LayoutGraph, graph: LayoutGraph): LayoutGraph {
  const [was, now] = [boundsOf(cardsOf(start)), boundsOf(cardsOf(graph))];
  return shifted(graph, snap(was.left) - now.left, snap(was.top) - now.top);
}

/** The cards in their columns, in the order from top to bottom they have now. */
function inColumns(graph: LayoutGraph, options: LayoutOptions): LayoutGraph {
  const ranks = columnRanks(graph);
  const { columnX } = columnGrid(graph, { ...options, columnOrigin: 'left' });
  const at = new Map<string, { x: number; y: number }>();
  const ends = new Map<number, number>();
  for (const card of cardsOf(graph).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const rank = ranks.get(card.id)!;
    const y = Math.max(snap(card.y), ends.get(rank) ?? -Infinity);
    at.set(card.id, { x: columnX(rank), y });
    ends.set(rank, up(y + card.height + options.gapY));
  }
  const placed = { ...graph, cards: graph.cards.map((c) => ({ ...c, ...at.get(c.id) })) };
  return settle(placed, options);
}

/** One connected group tidied where it stands, or `null` when that would not make it better. */
function tidyGroup(start: LayoutGraph, options: LayoutOptions): Layout | null {
  const { bus, ...free } = start;
  const before = layoutCost(free, options);
  const effort = effortFrom(start);
  let found = polished(free, options, effort);
  if (found.steps.length > 0 && !spent(options)) {
    // There is something to tidy. The same with the cards in the order they have in their columns:
    // often as good, and closer to what the person drew.
    const ordered = polished(inColumns(free, options), options, effort);
    if (ordered.cost < found.cost) found = ordered;
  }
  if (found.steps.length === 0 && found.graph !== free) {
    // Only pulled together: the rows are the person's own, so not for a little.
    const gain = before - layoutCost(found.graph, options);
    if (gain < LOOSE_GAIN || gain < before * LOOSE_SHARE) return null;
  }
  if (found.graph === free) return null;
  const home = backTo(start, found.graph);
  // Notes stay where they are, so the way back can end on one.
  const graph = layoutCost(home, options) <= layoutCost(found.graph, options) ? home : found.graph;
  return { ...found, graph: withLanes({ ...graph, ...(bus && { bus }) }, start) };
}

// ---- Tidy up ----

/**
 * Loose cards of a selection: those that nearly share a column get the same x, those that nearly
 * share a row the same top.
 */
function lineUp(cards: readonly LayoutCard[]): LayoutCard[] {
  let result = [...cards];
  for (const [axis, size] of [
    ['x', 'width'],
    ['y', 'height']
  ] as const) {
    const lines: LayoutCard[][] = [];
    for (const card of [...result].sort((a, b) => a[axis] - b[axis])) {
      const line = lines.at(-1);
      if (line && card[axis] - line[0][axis] < Math.min(card[size], line[0][size]) / 2) {
        line.push(card);
      } else lines.push([card]);
    }
    const at = new Map(
      lines.flatMap((line) => {
        const places = line.map((c) => c[axis]);
        return line.map((c) => [c.id, snap(places[Math.floor(places.length / 2)])] as const);
      })
    );
    result = result.map((c) => ({ ...c, [axis]: at.get(c.id)! }));
  }
  return result;
}

/**
 * Tidy the cards of a canvas, or only those in `only`: then all others stay where they are and
 * keep their room. Every connected group is tidied by itself and stays in its place.
 */
export function tidyGraph(
  graph: LayoutGraph,
  given: LayoutOptions,
  only?: ReadonlySet<string>
): SweepResult {
  // One budget for all groups and rounds.
  const options = { ...given, budget: given.budget ?? { left: TIDY_BUDGET } };
  const before = measure(graph, options);
  let result = tidyOnce(graph, options, only);
  // A bus or a neighbour can push a card to where there is more to tidy.
  const more = goOn(graph, options, () => result.graph);
  for (let round = 1; round < MAX_ROUNDS && more(); round++) {
    const next = tidyOnce(result.graph, options, only);
    if (next.graph === result.graph) break;
    result = {
      graph: next.graph,
      steps: [...result.steps, ...next.steps],
      phases: [...result.phases, ...next.phases]
    };
  }
  return {
    ...result,
    accepted: result.graph !== graph,
    before,
    after: result.graph === graph ? before : measure(result.graph, options)
  };
}

/** A card that stays where it is, for the ones that move. */
function asObstacle(card: LayoutCard): LayoutCard {
  return card.kind === 'card' ? { ...card, kind: 'note' } : { ...card, clearance: NOTE_CLEARANCE };
}

function tidyOnce(
  graph: LayoutGraph,
  options: LayoutOptions,
  only: ReadonlySet<string> | undefined
): Layout {
  const { bus } = graph;
  const steps: SweepResult['steps'] = [];
  const phases: SweepResult['phases'] = [];
  const meant = cardsOf(graph).filter((c) => !only || only.has(c.id));
  const ids = new Set(meant.map((c) => c.id));
  // Everything that stays is an obstacle; its ports still pull at the wires that go there.
  const still = graph.cards.filter((c) => !ids.has(c.id)).map(asObstacle);
  const byId = new Map(meant.map((c) => [c.id, c]));
  const groups = groupsOf(graph, ids)
    .map((group) => group.map((id) => byId.get(id)!))
    .sort((a, b) => boundsOf(a).top - boundsOf(b).top);

  const placed = new Map<string, LayoutCard>();
  const taken = still.map(boxOf);
  for (const cards of groups.filter((group) => group.length > 1)) {
    const mine = new Set(cards.map((c) => c.id));
    const wires = graph.wires.filter(
      (w) =>
        (mine.has(w.source) || mine.has(w.target)) && !(only && w.loopback && !mine.has(w.source))
    );
    // Wires to cards outside a selection can pull a group anywhere, so it has to see the others.
    const others = only
      ? meant.filter((c) => !mine.has(c.id)).map((c) => asObstacle(placed.get(c.id) ?? c))
      : [];
    const start: LayoutGraph = {
      cards: [...cards, ...still, ...others],
      wires,
      ...(bus && { bus })
    };
    const found = tidyGroup(start, options);
    if (found) {
      steps.push(...found.steps);
      phases.push(...found.phases);
    }
    let next = found?.graph ?? start;
    // A group goes as one, and never over the bus.
    const { dx, dy } = wayOut(cardsOf(next).map(boxOf), taken, options, !bus);
    next = shifted(next, dx, dy);
    for (const card of cardsOf(next)) placed.set(card.id, card);
    taken.push(...cardsOf(next).map(boxOf));
  }

  const loose = groups.filter((group) => group.length === 1).flat();
  const busBoxes = (bus ?? []).map(
    (b): Box => ({
      left: b.x,
      right: b.x + b.width,
      top: b.y,
      bottom: b.y + b.height,
      clearance: BUS_CLEARANCE
    })
  );
  const settled: LayoutCard[] = [];
  // A loose card in a column with others goes along when the column moves sideways.
  const along = (card: LayoutCard): LayoutCard => {
    const [beside] = meant
      .filter((c) => c.x === card.x && placed.has(c.id))
      .sort((a, b) => Math.abs(a.y - card.y) - Math.abs(b.y - card.y));
    return beside ? { ...card, x: placed.get(beside.id)!.x } : card;
  };
  const wanted = only && ids.size > 1 ? lineUp(loose) : loose.map(along);
  for (const card of wanted) {
    const { dx, dy } = wayOut([boxOf(card)], [...taken, ...busBoxes], options);
    const moved = dx || dy ? { ...card, x: snap(card.x) + dx, y: snap(card.y) + dy } : card;
    settled.push(moved);
    taken.push(boxOf(moved));
  }
  for (const card of settled) placed.set(card.id, card);

  let next: LayoutGraph = {
    ...graph,
    cards: graph.cards.map((c) => {
      const to = placed.get(c.id);
      return to && layoutChanged(c, to) ? { ...to, kind: 'card' } : c;
    })
  };
  // What no lane could solve: cards that a level or crooked piece of the bus still runs through.
  const held = only
    ? {
        ...next,
        cards: next.cards.map((c) => (ids.has(c.id) ? c : { ...c, kind: 'note' as const }))
      }
    : next;
  const clear = clearOfBus(held, { ...options, gapX: BUS_CLEARANCE });
  if (clear !== held) {
    const at = new Map(clear.cards.map((c) => [c.id, c]));
    next = {
      ...next,
      cards: next.cards.map((c) => (ids.has(c.id) ? at.get(c.id)! : c))
    };
    phases.push({
      phase: 4,
      title: 'phase 4: clear of the drawn bus',
      steps: [],
      notes: ['cards moved clear of the drawn bus']
    });
  }
  const changed = next.cards.some((c, i) => layoutChanged(graph.cards[i], c));
  return { graph: changed ? next : graph, steps, phases };
}

export function layoutChanged(a: LayoutCard, b: LayoutCard): boolean {
  const order = (c: LayoutCard) =>
    [...c.inputs, { portId: '/' }, ...c.outputs].map((h) => h.portId);
  return a.x !== b.x || a.y !== b.y || order(a).join('\n') !== order(b).join('\n');
}

// ---- layout auto ----

/** The cards in columns from left to right, each column ordered by what its cards connect to. */
function layered(graph: LayoutGraph, options: LayoutOptions): LayoutGraph {
  const ranks = columnRanks(graph);
  const { columnX } = columnGrid(graph, { ...options, columnOrigin: 'left' });
  const cards = cardsOf(graph);
  const columns: LayoutCard[][] = [];
  for (const card of cards) (columns[ranks.get(card.id)!] ??= []).push(card);
  const place = new Map<string, number>();
  const number = (column: LayoutCard[]) =>
    column.forEach((c, i) => place.set(c.id, (i + 0.5) / column.length));
  columns.forEach(number);

  // Several wires between two cards are one neighbour; a port further down pulls a little further.
  const beside = new Map<string, Array<{ other: string; port: number }>>();
  const byId = new Map(cards.map((c) => [c.id, c]));
  const add = (id: string, other: string, handles: LayoutCard['inputs'], portId: string) => {
    const index = handles.findIndex((h) => h.portId === portId);
    const port = (Math.max(0, index) + 0.5) / Math.max(1, handles.length) / 1000;
    beside.set(id, [...(beside.get(id) ?? []), { other, port }]);
  };
  for (const w of graph.wires) {
    const [source, target] = [byId.get(w.source), byId.get(w.target)];
    if (w.loopback || !source || !target || source === target) continue;
    add(source.id, target.id, target.inputs, w.targetPort);
    add(target.id, source.id, source.outputs, w.sourcePort);
  }

  const stacked = (): LayoutGraph => {
    const at = new Map<string, { x: number; y: number }>();
    columns.forEach((column, rank) => {
      let y = 0;
      for (const card of column) {
        at.set(card.id, { x: columnX(rank), y });
        y = up(y + card.height + options.gapY);
      }
    });
    return { ...graph, cards: graph.cards.map((c) => ({ ...c, ...at.get(c.id) })) };
  };

  let best: { graph: LayoutGraph; cost: number } | undefined;
  for (let round = 0; round <= ORDER_ROUNDS; round++) {
    const next = settle(stacked(), options);
    const cost = layoutCost(next, options);
    if (!best || cost < best.cost) best = { graph: next, cost };
    const forward = round % 2 === 0;
    for (const column of forward ? columns : [...columns].reverse()) {
      const key = new Map(
        column.map((card) => {
          const mine = ranks.get(card.id)!;
          const links = (beside.get(card.id) ?? []).filter(({ other }) =>
            forward ? ranks.get(other)! < mine : ranks.get(other)! > mine
          );
          const sum = links.reduce((total, l) => total + place.get(l.other)! + l.port, 0);
          return [card.id, links.length ? sum / links.length : place.get(card.id)!];
        })
      );
      column.sort((a, b) => key.get(a.id)! - key.get(b.id)!);
      number(column);
    }
  }
  return best!.graph;
}

/** Everything on the canvas placed anew. The port orders that changed are in `steps`. */
export function arrangeGraph(
  graph: LayoutGraph,
  options: LayoutOptions,
  origin: { x: number; y: number }
): Pick<SweepResult, 'graph' | 'steps'> {
  const steps: SweepResult['steps'] = [];
  const placed = new Map<string, LayoutCard>();
  const byId = new Map(graph.cards.map((c) => [c.id, c]));
  const groups = groupsOf(graph, new Set(cardsOf(graph).map((c) => c.id))).map((group) => {
    const ids = new Set(group);
    // In the order of the workflow, so the result does not depend on where the cards were.
    return cardsOf(graph).filter((c) => ids.has(c.id));
  });

  const budget = options.budget ?? { left: ARRANGE_BUDGET };
  const sweepable = (cards: LayoutCard[]) => cards.length > 1 && cards.length <= MAX_SWEEP_CARDS;
  // Cards of the groups still to be swept: each group gets its part of what is left by them.
  let waiting = groups.filter(sweepable).reduce((sum, cards) => sum + cards.length, 0);

  let y = origin.y;
  let width = MIN_ROW;
  const gap = GROUP_GAPS * options.gapY;
  for (const cards of groups.filter((g) => g.length > 1).sort((a, b) => b.length - a.length)) {
    const ids = new Set(cards.map((c) => c.id));
    const wires = graph.wires.filter((w) => ids.has(w.source) && ids.has(w.target));
    const start = layered({ cards: cards.map((c) => ({ ...c, x: 0, y: 0 })), wires }, options);
    let found: Pick<SweepResult, 'graph' | 'steps'> = { graph: start, steps: [] };
    if (sweepable(cards)) {
      // What a group does not use is left for those after it.
      const part = Math.floor((Math.max(0, budget.left) * cards.length) / waiting);
      const own = { left: part };
      if (part > 0 || crowding(start, options) > 0) {
        found = polished(start, { ...options, budget: own });
      }
      budget.left -= part - own.left;
      waiting -= cards.length;
    }
    const box = boundsOf(found.graph.cards);
    for (const card of found.graph.cards) {
      placed.set(card.id, { ...card, x: card.x - box.left + origin.x, y: card.y - box.top + y });
    }
    steps.push(...found.steps);
    width = Math.max(width, box.right - box.left);
    y = up(y + box.bottom - box.top + gap);
  }

  // Loose cards in rows.
  let x = origin.x;
  let rowBottom = y;
  for (const [card] of groups.filter((g) => g.length === 1)) {
    const [left, right] = cardSpanX(card);
    if (x > origin.x && x + right - left > origin.x + width) {
      x = origin.x;
      y = up(rowBottom + options.gapY);
    }
    placed.set(card.id, { ...card, x: up(x + card.x - left), y });
    x = up(x + right - left + options.gapX);
    rowBottom = Math.max(rowBottom, y + card.height);
  }

  // Every note where it was beside the card nearest to it, or as near to there as there is room.
  const cards = cardsOf(graph);
  const air = { gapX: LAYOUT_GRID, gapY: LAYOUT_GRID };
  const taken = [...placed.values()].map(boxOf);
  for (const note of graph.cards.filter((c) => c.kind !== 'card')) {
    const box = boxOf(note);
    const apart = (card: LayoutCard) => {
      const other = boxOf(card);
      const gx = Math.max(0, other.left - box.right, box.left - other.right);
      const gy = Math.max(0, other.top - box.bottom, box.top - other.bottom);
      return Math.hypot(gx, gy);
    };
    if (cards.length === 0) break;
    const near = cards.reduce((a, b) => (apart(b) < apart(a) ? b : a));
    const now = placed.get(near.id)!;
    const moved = {
      ...note,
      x: snap(note.x + now.x - near.x),
      y: snap(note.y + now.y - near.y)
    };
    const { dx, dy } = wayOut([boxOf(moved)], taken, air);
    placed.set(note.id, { ...moved, x: moved.x + dx, y: moved.y + dy });
    taken.push(boxOf(placed.get(note.id)!));
  }
  return {
    graph: { ...graph, cards: [...byId.keys()].map((id) => placed.get(id) ?? byId.get(id)!) },
    steps
  };
}
