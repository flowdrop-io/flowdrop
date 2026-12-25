/**
 * Node layout: keeping cards off a drawn bus.
 *
 * The bus stays where it is; its pieces are occupied space. Cards only move right and down, and
 * everything beyond a card that moves goes with it, so no card lands on another: a column moves
 * with all columns after it, a row with all rows under it. Cards joined by a level wire share a
 * row, so the wire stays level.
 *
 * @module layout/keepClear
 */

import { wirePaths } from './geometry.js';
import { isStraight } from './measure.js';
import {
  cardSpanX,
  LAYOUT_GRID,
  type LayoutCard,
  type LayoutGraph,
  type LayoutOptions
} from './types.js';

type Axis = 'x' | 'y';

/** The graph with no card on or too close to a bus piece: the same object when none is. */
export function clearOfBus(graph: LayoutGraph, options: LayoutOptions): LayoutGraph {
  if (!graph.bus) return graph;
  // Cards are not pushed onto a note on the way.
  const boxes = [...graph.bus, ...graph.cards.filter((c) => c.kind !== 'card')];
  const level = wirePaths(graph, options)
    .filter(isStraight)
    .map((p) => p.wire);
  let current = graph;
  for (;;) {
    const before = current;
    // Upright pieces move columns, level pieces move rows.
    current = push(current, 'x', boxes, options.gapX, []);
    current = push(current, 'y', boxes, options.gapY, level);
    if (current === before) return current;
  }
}

/** One pass along an axis: each band of cards moves by at least what the band before it did. */
function push(
  graph: LayoutGraph,
  axis: Axis,
  boxes: NonNullable<LayoutGraph['bus']>,
  gap: number,
  joined: ReadonlyArray<{ source: string; target: string }>
): LayoutGraph {
  const cards = graph.cards.filter((c) => c.kind === 'card');
  const across = boxes.filter((box) => (axis === 'x' ? box.height : box.width) > 0);
  let shift = 0;
  const moved = new Map<string, number>();
  for (const band of bands(cards, axis, joined)) {
    // Further along until no card of the band meets a box.
    for (let again = true; again; ) {
      again = false;
      for (const card of band) {
        const [left, right] = cardSpanX(card);
        const bottom = card.y + card.height;
        for (const box of across) {
          const end = axis === 'x' ? box.x + box.width : box.y + box.height;
          const meets =
            axis === 'x'
              ? left + shift - gap < end &&
                right + shift + gap > box.x &&
                card.y <= box.y + box.height &&
                bottom >= box.y
              : card.y + shift - gap < end &&
                bottom + shift + gap > box.y &&
                left <= box.x + box.width &&
                right >= box.x;
          if (!meets) continue;
          const start = axis === 'x' ? left : card.y;
          shift = Math.ceil((end + gap - start) / LAYOUT_GRID) * LAYOUT_GRID;
          again = true;
        }
      }
    }
    if (shift) for (const card of band) moved.set(card.id, card[axis] + shift);
  }
  if (moved.size === 0) return graph;
  return {
    ...graph,
    cards: graph.cards.map((c) => (moved.has(c.id) ? { ...c, [axis]: moved.get(c.id)! } : c))
  };
}

/**
 * The cards in the order they move along an axis. A band is the cards at one position, together
 * with the cards `joined` to them and everything that starts in between.
 */
function bands(
  cards: LayoutCard[],
  axis: Axis,
  joined: ReadonlyArray<{ source: string; target: string }>
): LayoutCard[][] {
  const root = new Map(cards.map((c) => [c.id, c.id]));
  const find = (id: string): string => (root.get(id) === id ? id : find(root.get(id)!));
  for (const { source, target } of joined) {
    if (root.has(source) && root.has(target)) root.set(find(source), find(target));
  }
  const groups = new Map<string, LayoutCard[]>();
  for (const card of cards) {
    const id = find(card.id);
    groups.set(id, [...(groups.get(id) ?? []), card]);
  }
  const spans = [...groups.values()]
    .map((members) => ({
      members,
      from: Math.min(...members.map((c) => c[axis])),
      to: Math.max(...members.map((c) => c[axis]))
    }))
    .sort((a, b) => a.from - b.from);
  const result: typeof spans = [];
  for (const span of spans) {
    const last = result.at(-1);
    if (last && span.from <= last.to) {
      last.members.push(...span.members);
      last.to = Math.max(last.to, span.to);
    } else result.push(span);
  }
  return result.map((span) => span.members);
}
