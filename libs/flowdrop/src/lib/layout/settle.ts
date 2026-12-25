/**
 * Node layout: short wires.
 *
 * The score of `measure` counts straight wires and crossings, never how far a wire runs, so on its
 * own it sends a card a page down to level one wire. This module adds what is missing: a cost that
 * includes distance, to choose between layouts, and `settle`, which pulls the cards of every
 * column together so that wires are as short as the order of the cards allows.
 *
 * Wires on a drawn bus count here too, for less: nobody sees them go from card to card, but cards
 * on one bus belong near each other.
 *
 * @module layout/settle
 */

import { cardIndex } from './geometry.js';
import { measure, type LayoutMetrics } from './measure.js';
import {
  cardSpanX,
  LAYOUT_GRID,
  type LayoutCard,
  type LayoutGraph,
  type LayoutOptions,
  type LayoutWire
} from './types.js';

/** What a wire on a bus weighs against one that is drawn from card to card. */
const BUS_WEIGHT = 0.5;
/** Forward and backward passes over the columns. */
const PASSES = 12;

/** What each flaw is worth in pixels of wire. */
const COST = {
  overlap: 1_000_000,
  spacing: 10_000,
  backward: 600,
  pass: 400,
  crossing: 200,
  bent: 120,
  nearMiss: 20
} as const;

interface Pull {
  wire: LayoutWire;
  /** How far the target's port is below the source's when both cards have the same top. */
  offset: number;
  weight: number;
}

/** The forward wires between two different cards, with where their ports sit. */
function pulls(graph: LayoutGraph): Pull[] {
  const cards = cardIndex(graph);
  return graph.wires.flatMap((wire) => {
    const source = cards.get(wire.source);
    const target = cards.get(wire.target);
    if (!source || !target || wire.loopback || source === target) return [];
    // A port the card does not show: the tops of the cards stand in.
    const out = source.outputs.find((h) => h.portId === wire.sourcePort);
    const into = target.inputs.find((h) => h.portId === wire.targetPort);
    const offset = out && into ? into.dy - out.dy : 0;
    return [{ wire, offset, weight: wire.onBus ? BUS_WEIGHT : 1 }];
  });
}

/** What a layout costs, in pixels of wire: lower is better. */
export function layoutCost(
  graph: LayoutGraph,
  options: LayoutOptions,
  metrics: LayoutMetrics = measure(graph, options)
): number {
  const cards = cardIndex(graph);
  let length = 0;
  for (const { wire, offset, weight } of pulls(graph)) {
    const [source, target] = [cards.get(wire.source)!, cards.get(wire.target)!];
    length += weight * Math.abs(target.y - source.y + offset);
  }
  return (
    length +
    metrics.overlaps * COST.overlap +
    metrics.spacing * COST.spacing +
    metrics.backward * COST.backward +
    metrics.passes.length * COST.pass +
    metrics.crossings.length * COST.crossing +
    (metrics.total - metrics.straight - metrics.backward) * COST.bent +
    metrics.nearMisses.length * COST.nearMiss
  );
}

/** The cards that share a column: their x ranges meet. Left to right, each top to bottom. */
export function columnsOf(cards: readonly LayoutCard[]): LayoutCard[][] {
  const columns: { right: number; cards: LayoutCard[] }[] = [];
  for (const card of [...cards].sort((a, b) => a.x - b.x || a.y - b.y)) {
    const [left, right] = cardSpanX(card);
    const last = columns.at(-1);
    if (last && left < last.right) {
      last.cards.push(card);
      last.right = Math.max(last.right, right);
    } else columns.push({ right, cards: [card] });
  }
  return columns.map((column) => column.cards.sort((a, b) => a.y - b.y || a.x - b.x));
}

/** The middle of the wanted places by weight; between two equally good ones, the nearest to `now`. */
function weightedMedian(wanted: Array<[place: number, weight: number]>, now: number): number {
  const sorted = [...wanted].sort((a, b) => a[0] - b[0]);
  const half = sorted.reduce((sum, [, weight]) => sum + weight, 0) / 2;
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) {
    sum += sorted[i][1];
    if (sum > half) return sorted[i][0];
    if (sum === half) {
      return Math.min(Math.max(now, sorted[i][0]), sorted[i + 1]?.[0] ?? sorted[i][0]);
    }
  }
  return now;
}

/**
 * One column at its best against the columns around it: every card as near as it can be to where
 * its wires are level, in the same order and no closer than the gap (isotonic regression).
 */
function settleColumn(
  column: readonly LayoutCard[],
  tops: Map<string, number>,
  wanted: ReadonlyMap<string, Array<[number, number]>>,
  gapY: number
): void {
  interface Block {
    ids: string[];
    wanted: Array<[number, number]>;
    now: number;
    at: number;
  }
  // Less the room the cards above take, "in order and apart" is just "not above".
  const room = new Map<string, number>();
  let used = 0;
  const blocks: Block[] = [];
  for (const card of column) {
    room.set(card.id, used);
    const now = tops.get(card.id)! - used;
    const places = (wanted.get(card.id) ?? []).map(([place, weight]): [number, number] => [
      place - used,
      weight
    ]);
    let block: Block = {
      ids: [card.id],
      wanted: places,
      now,
      at: places.length ? weightedMedian(places, now) : now
    };
    while (blocks.length && blocks.at(-1)!.at > block.at) {
      const above = blocks.pop()!;
      const all = [...above.wanted, ...block.wanted];
      block = {
        ids: [...above.ids, ...block.ids],
        wanted: all,
        now: above.now,
        at: all.length ? weightedMedian(all, above.now) : above.now
      };
    }
    blocks.push(block);
    used += Math.ceil((card.height + gapY) / LAYOUT_GRID) * LAYOUT_GRID;
  }
  for (const { ids, at } of blocks) {
    const place = Math.round(at / LAYOUT_GRID) * LAYOUT_GRID;
    for (const id of ids) tops.set(id, place + room.get(id)!);
  }
}

/**
 * The cards moved up and down, in their columns and in the order they have, until their wires are
 * short. Annotations stay and do not count: the caller checks the result against them.
 */
export function settle(graph: LayoutGraph, options: LayoutOptions): LayoutGraph {
  const columns = columnsOf(graph.cards.filter((c) => c.kind === 'card'));
  const all = pulls(graph);
  const fixed = new Map(graph.cards.map((c) => [c.id, c.y]));
  const tops = new Map(fixed);
  const byCard = new Map<string, Array<{ other: string; offset: number; weight: number }>>();
  const link = (id: string, other: string, offset: number, weight: number) =>
    byCard.set(id, [...(byCard.get(id) ?? []), { other, offset, weight }]);
  for (const { wire, offset, weight } of all) {
    link(wire.target, wire.source, -offset, weight);
    link(wire.source, wire.target, offset, weight);
  }
  const rank = new Map(columns.flatMap((column, i) => column.map((c) => [c.id, i] as const)));
  /** `side` -1 looks at what is to the left only, 1 to the right, 0 at everything. */
  const pass = (order: LayoutCard[][], side: -1 | 0 | 1) => {
    for (const column of order) {
      const wanted = new Map(
        column.map((card) => {
          const mine = rank.get(card.id)!;
          const links = (byCard.get(card.id) ?? []).filter(({ other }) => {
            const theirs = rank.get(other);
            return !side || theirs === undefined || Math.sign(theirs - mine) === side;
          });
          return [
            card.id,
            links.map(({ other, offset, weight }): [number, number] => [
              tops.get(other)! + offset,
              weight
            ])
          ] as const;
        })
      );
      settleColumn(column, tops, wanted, options.gapY);
    }
  };
  const back = [...columns].reverse();
  // First each column against one side, which carries whole rows along; then against both.
  pass(columns, -1);
  pass(back, 1);
  for (let i = 0; i < PASSES; i++) {
    const before = JSON.stringify([...tops]);
    pass(i % 2 ? back : columns, 0);
    if (i % 2 && JSON.stringify([...tops]) === before) break;
  }
  return {
    ...graph,
    cards: graph.cards.map((c) =>
      c.kind === 'card' && tops.get(c.id) !== c.y ? { ...c, y: tops.get(c.id)! } : c
    )
  };
}
