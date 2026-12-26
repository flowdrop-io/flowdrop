/**
 * Node layout: Tidy up where there are drawn lanes. {@link tidyWithLanes} arranges; this decides
 * what of it is taken, and tidies some of the cards or lanes only.
 *
 * @module layout/laneTidy
 */

import {
  LANE_PADDING,
  LANE_TITLE,
  MIN_LANE_SIZE,
  MIN_SET_LENGTH,
  SET_GAP
} from '../utils/swimlanes/geometry.js';
import { boxOf, tidyGraph, type Box } from './arrange.js';
import { cardIndex, loopbackLanes } from './geometry.js';
import { better, measure, score } from './measure.js';
import type { LayoutProposal } from './primitives.js';
import {
  asBlock,
  laneBoxes,
  laneKey,
  loopRoom,
  placedIn,
  setBox,
  tidyWithLanes,
  type LaneLayout,
  type LayoutLaneSet
} from './swimlanes.js';
import { LAYOUT_GRID, type LayoutCard, type LayoutGraph, type LayoutOptions } from './types.js';

const up = (value: number) => Math.ceil(value / LAYOUT_GRID) * LAYOUT_GRID;

const laneCards = (sets: readonly LayoutLaneSet[]) =>
  new Set(sets.flatMap((s) => s.lanes.flatMap((l) => l.cards)));

const overlap = (a: LayoutCard, b: LayoutCard) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Whether a card is outside its lane, on another card, or loose on a set. */
export function brokenLanes(graph: LayoutGraph, sets: readonly LayoutLaneSet[]): boolean {
  const cards = cardIndex(graph);
  for (const set of sets) {
    const boxes = laneBoxes(set);
    for (const lane of set.lanes) {
      const room = boxes.get(lane.id)!;
      for (const id of lane.cards) {
        const { left, top, right, bottom } = boxOf(cards.get(id)!);
        if (left < room.left || right > room.right || top < room.top || bottom > room.bottom) {
          return true;
        }
      }
    }
  }
  const inLanes = laneCards(sets);
  const loose = graph.cards.filter((c) => !inLanes.has(c.id));
  const onSet = (c: LayoutCard) =>
    sets.map(setBox).some((box) => {
      const own = boxOf(c);
      return (
        own.left < box.right && box.left < own.right && own.top < box.bottom && box.top < own.bottom
      );
    });
  if (loose.some(onSet)) return true;
  return graph.cards.some((a, i) =>
    graph.cards.slice(i + 1).some((b) => (a.kind === 'card' || b.kind === 'card') && overlap(a, b))
  );
}

/**
 * The lanes at the size their cards need, the cards as they are: lanes under one that changed move
 * up or down with theirs. Only the lanes `fit` names change size; without it every lane and the
 * length may shrink, and nothing grows.
 */
export function fitLanes(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  fit?: { lanes: ReadonlySet<string>; length: ReadonlySet<string> }
): { graph: LayoutGraph; sets: LayoutLaneSet[] } {
  const was = cardIndex(graph);
  const size = (lane: number, need: number, least: number) =>
    fit ? up(Math.max(least, need)) : Math.min(lane, up(Math.max(least, need)));

  const stack = (room: ReadonlyMap<string, number>) => {
    const places = new Map<string, LayoutCard>();
    const next = sets.map((set): LayoutLaneSet => {
      const boxes = laneBoxes(set);
      let top = set.y + LANE_TITLE;
      const lanes = set.lanes.map((lane) => {
        const dy = top - boxes.get(lane.id)!.top;
        const own = lane.cards.map((id) => was.get(id)!);
        for (const c of own) places.set(c.id, { ...c, y: c.y + dy });
        const key = laneKey(set.id, lane.id);
        const bottom = Math.max(...own.map((c) => c.y + dy + c.height));
        const height =
          fit && !fit.lanes.has(key)
            ? lane.size
            : size(
                lane.size,
                Math.max(own.length ? bottom + LANE_PADDING - top : 0, room.get(key) ?? 0),
                MIN_LANE_SIZE
              );
        top += height;
        return { ...lane, size: height };
      });
      return { ...set, lanes };
    });
    return { graph: placedIn(graph, places), sets: next };
  };

  let placed = stack(new Map());
  const room = loopRoom(placed.graph, placed.sets);
  if (room.size) placed = stack(room);

  const cards = cardIndex(placed.graph);
  const loops = [...loopbackLanes(placed.graph)];
  return {
    graph: placed.graph,
    sets: placed.sets.map((set) => {
      const ids = laneCards([set]);
      if (!ids.size || (fit && !fit.length.has(set.id))) return set;
      const xs = loops.flatMap(([id, { points }]) => {
        const wire = graph.wires.find((w) => w.id === id)!;
        return ids.has(wire.source) && ids.has(wire.target) ? points.map(([x]) => x) : [];
      });
      const rights = [...ids].map((id) => {
        const c = cards.get(id)!;
        return c.x + c.width + (c.tags?.right ?? 0);
      });
      const need = Math.max(...xs, ...rights) + LANE_PADDING - set.x;
      return { ...set, length: size(set.length, need, MIN_SET_LENGTH) };
    })
  };
}

/**
 * Tidy up: the arrangement of {@link tidyWithLanes} when it scores better or repairs a broken one,
 * else the cards as they are and the lanes shrunk to them.
 */
export function tidyOrFit(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  options: LayoutOptions
): LaneLayout {
  const found = tidyWithLanes(graph, sets, options);
  const wins =
    brokenLanes(graph, sets) ||
    better(score(measure(found.graph, options)), score(measure(graph, options)));
  const taken = wins ? found : { ...fitLanes(graph, sets), steps: [] };
  return { ...taken, ...pullUp(graph, sets, taken) };
}

const shares = (a: Box, b: Box) => a.left < b.right && b.left < a.right;

/**
 * What lay wholly below a set that is now shorter, and shares its width, moves up by as much:
 * loose cards, notes and other sets, top first, each only as far as it keeps {@link SET_GAP} to
 * what is above it.
 */
function pullUp(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  next: { graph: LayoutGraph; sets: readonly LayoutLaneSet[] }
): { graph: LayoutGraph; sets: LayoutLaneSet[] } {
  const before = sets.map(setBox);
  const inLanes = laneCards(sets);
  const was = cardIndex(graph);
  const cards = new Map(next.graph.cards.map((c) => [c.id, c]));
  const result = [...next.sets];

  const items = [
    ...graph.cards
      .filter((c) => !inLanes.has(c.id))
      .map((c) => ({ id: c.id, set: -1, was: boxOf(c) })),
    ...before.map((box, i) => ({ id: sets[i].id, set: i, was: box }))
  ].sort((a, b) => a.was.top - b.was.top);

  const boxNow = (item: { id: string; set: number }) =>
    item.set < 0 ? boxOf(cards.get(item.id)!) : setBox(result[item.set]);

  // A bus of the loose area stays where it is, so nothing goes through it.
  const bus = (next.graph.bus ?? [])
    .map((b) => ({ left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }))
    .filter(
      (b) => !before.some((set) => shares(set, b) && b.top < set.bottom && set.top < b.bottom)
    );

  for (const item of items) {
    // By how much the sets above it got shorter, and moved up themselves.
    const by = Math.max(
      0,
      ...before.flatMap((old, i) => {
        if (i === item.set || old.bottom > item.was.top || !shares(old, item.was)) return [];
        const now = setBox(result[i]);
        return [old.bottom - now.bottom];
      })
    );
    const box = boxNow(item);
    const from = item.set < 0 ? item.was.top : sets[item.set].y;
    if (!by || box.top <= from - by) continue;
    // Not through anything above it that it would hit.
    const floor = Math.max(
      -Infinity,
      ...items
        .filter((other) => other !== item)
        .map(boxNow)
        .concat(bus)
        .filter((other) => other.bottom <= box.top && shares(other, box))
        .map((other) => other.bottom + SET_GAP)
    );
    const dy = Math.max(from - by, floor) - box.top;
    if (dy >= 0) continue;
    if (item.set < 0) {
      const card = cards.get(item.id)!;
      cards.set(item.id, { ...card, y: card.y + dy });
    } else {
      const set = result[item.set];
      result[item.set] = { ...set, y: set.y + dy };
      for (const id of set.lanes.flatMap((lane) => lane.cards)) {
        const card = cards.get(id) ?? was.get(id)!;
        cards.set(id, { ...card, y: card.y + dy });
      }
    }
  }
  return { graph: placedIn(next.graph, cards), sets: result };
}

/** The cards of one lane, tidied by themselves with only the wires between them. */
function tidyLane(
  graph: LayoutGraph,
  ids: readonly string[],
  options: LayoutOptions,
  only?: ReadonlySet<string>
): { cards: LayoutCard[]; steps: LayoutProposal[] } {
  const own = new Set(ids);
  const found = tidyGraph(
    {
      cards: graph.cards.filter((c) => own.has(c.id)),
      wires: graph.wires.filter((w) => own.has(w.source) && own.has(w.target)),
      ...(graph.bus && { bus: graph.bus })
    },
    options,
    only
  );
  return { cards: found.graph.cards, steps: found.steps };
}

/**
 * Tidy the selected cards: those of each lane among themselves, the loose ones with the sets as
 * obstacles. No card changes lanes, and the lanes stay as they are.
 */
export function tidySelected(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  options: LayoutOptions,
  only: ReadonlySet<string>
): LaneLayout {
  const places = new Map<string, LayoutCard>();
  const steps: LayoutProposal[] = [];
  for (const lane of sets.flatMap((s) => s.lanes)) {
    const chosen = new Set(lane.cards.filter((id) => only.has(id)));
    if (!chosen.size) continue;
    const found = tidyLane(graph, lane.cards, options, chosen);
    for (const c of found.cards) places.set(c.id, c);
    steps.push(...found.steps);
  }
  const inLanes = laneCards(sets);
  const loose = graph.cards.filter((c) => !inLanes.has(c.id));
  const chosen = new Set(loose.filter((c) => only.has(c.id)).map((c) => c.id));
  if (chosen.size) {
    const found = tidyGraph(
      {
        cards: [...loose, ...sets.map(asBlock)],
        wires: graph.wires.filter((w) => !inLanes.has(w.source) && !inLanes.has(w.target)),
        ...(graph.bus && { bus: graph.bus })
      },
      options,
      chosen
    );
    for (const c of found.graph.cards) if (chosen.has(c.id)) places.set(c.id, c);
    steps.push(...found.steps);
  }
  return { graph: placedIn(graph, places), sets: [...sets], steps };
}

/**
 * "Tidy this lane", and "Tidy these lanes" without `laneId`: the cards of those lanes are tidied
 * and moved to the top of their lane, which shrinks to fit. A whole set also fits its length. The
 * other lanes keep their cards' arrangement and only move up or down.
 */
export function tidyLanes(
  graph: LayoutGraph,
  sets: readonly LayoutLaneSet[],
  options: LayoutOptions,
  target: { setId: string; laneId?: string }
): LaneLayout {
  const set = sets.find((s) => s.id === target.setId);
  if (!set) return { graph, sets: [...sets], steps: [] };
  const lanes = set.lanes.filter((l) => !target.laneId || l.id === target.laneId);
  const boxes = laneBoxes(set);
  const places = new Map<string, LayoutCard>();
  const steps: LayoutProposal[] = [];
  for (const lane of lanes) {
    if (!lane.cards.length) continue;
    const found = tidyLane(graph, lane.cards, options);
    const room = boxes.get(lane.id)!;
    const dx = Math.max(0, room.left + LANE_PADDING - Math.min(...found.cards.map((c) => c.x)));
    const dy = room.top + LANE_PADDING - Math.min(...found.cards.map((c) => c.y));
    for (const c of found.cards) places.set(c.id, { ...c, x: c.x + dx, y: c.y + dy });
    steps.push(...found.steps);
  }
  const fitted = fitLanes(placedIn(graph, places), sets, {
    lanes: new Set(lanes.map((l) => laneKey(set.id, l.id))),
    length: new Set(target.laneId ? [] : [set.id])
  });
  return { ...fitted, steps };
}
