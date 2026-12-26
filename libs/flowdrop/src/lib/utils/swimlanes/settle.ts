/**
 * The one step every edit that places cards ends with: cards inside their lanes,
 * lanes large enough, and nothing on a set that does not belong to it.
 *
 * @module utils/swimlanes/settle
 */

import type { WorkflowSwimlanes } from '../../types/index.js';
import { wayOut, type Box } from '../../layout/arrange.js';
import { LAYOUT_GRID } from '../../layout/types.js';
import { cardBox, laneUnder, looseNodes, moveNode, setNodes, type Draft } from './draft.js';
import {
  clearDy,
  gridRound,
  gridUp,
  LANE_PADDING,
  LANE_STRIP,
  LANE_TITLE,
  overlaps,
  swimlanesBox,
  SET_GAP
} from './geometry.js';

/** Move cards, together, so that none starts before `left` or above `top`. */
function keepInside(draft: Draft, ids: readonly string[], left: number, top: number): void {
  const boxes = ids.map((id) => cardBox(draft, id));
  const x = Math.min(...boxes.map((box) => box.left));
  const y = Math.min(...boxes.map((box) => box.top));
  const dx = x < left ? gridUp(left) - x : 0;
  const dy = y < top ? gridUp(top) - y : 0;
  for (const id of ids) moveNode(draft, id, dx, dy);
}

/**
 * The cards of one lane inside its padding. A card that joined, or had to be
 * moved in, goes to the nearest free place where it now lies on a card it did
 * not lie on before; one at a time, the cards that stayed first.
 */
function fitCards(
  draft: Draft,
  before: Draft,
  ids: readonly string[],
  was: readonly string[],
  left: number,
  top: number
): void {
  const stays = (id: string) => {
    const box = cardBox(draft, id);
    return was.includes(id) && box.left >= left && box.top >= top;
  };
  const placed = ids.filter(stays);
  for (const id of ids.filter((one) => !stays(one))) {
    keepInside(draft, [id], left, top);
    const box = cardBox(draft, id);
    const piled = placed.some(
      (other) =>
        overlaps(box, cardBox(draft, other)) &&
        !overlaps(cardBox(before, id), cardBox(before, other))
    );
    if (piled) {
      const others = placed.map((other) => cardBox(draft, other));
      moveNode(draft, id, 0, clearDy([box], others, gridUp(top)));
    }
    placed.push(id);
  }
}

/**
 * Cards inside the left and top padding and off each other, a dropped block off
 * the other cards of its lane, lanes and set grown to hold everything. Nothing
 * shrinks.
 */
function fitSet(draft: Draft, before: Draft, setId: string, dropped: ReadonlySet<string>): void {
  const set = draft.sets.get(setId)!;
  const [setX, setY] = set.at;
  const left = setX + LANE_STRIP + LANE_PADDING;
  let top = setY + LANE_TITLE;
  let grown = 0;
  for (const lane of set.lanes) {
    const nodes = lane.nodes.filter((id) => draft.positions.has(id));
    // Lanes below a lane that grew move down with their cards.
    for (const id of nodes) moveNode(draft, id, 0, grown);
    const block = nodes.filter((id) => dropped.has(id));
    const others = nodes.filter((id) => !dropped.has(id));
    const was = before.sets.get(setId)?.lanes.find((entry) => entry.id === lane.id)?.nodes ?? [];
    fitCards(draft, before, others, was, left, top + LANE_PADDING);
    if (block.length > 0) {
      keepInside(draft, block, left, top + LANE_PADDING);
      const dy = clearDy(
        block.map((id) => cardBox(draft, id)),
        others.map((id) => cardBox(draft, id)),
        gridUp(top + LANE_PADDING)
      );
      for (const id of block) moveNode(draft, id, 0, dy);
    }
    for (const id of nodes) {
      const { right, bottom } = cardBox(draft, id);
      const size = gridUp(bottom + LANE_PADDING - top);
      if (bottom + LANE_PADDING - top > lane.size) {
        grown += size - lane.size;
        lane.size = size;
      }
      const length = right + LANE_PADDING - setX;
      if (length > set.length) set.length = gridUp(length);
    }
    top += lane.size;
  }
}

/** Whether two sets share a column with less than `gap` between them. */
function nearer(
  a: WorkflowSwimlanes | undefined,
  b: WorkflowSwimlanes | undefined,
  gap: number
): boolean {
  if (!a || !b) return false;
  const box = swimlanesBox(a);
  return overlaps({ ...box, top: box.top - gap, bottom: box.bottom + gap }, swimlanesBox(b));
}

/** Whether a set is longer or higher than it was. A new one has not grown. */
function hasGrown(set: WorkflowSwimlanes, was: WorkflowSwimlanes | undefined): boolean {
  if (!was) return false;
  const [now, then] = [swimlanesBox(set), swimlanesBox(was)];
  return (
    now.right - now.left > then.right - then.left || now.bottom - now.top > then.bottom - then.top
  );
}

/**
 * A set that now overlaps one below it pushes that one down with its cards, and
 * so does a set that grew, or was pushed, and now comes too near. Sets a person
 * placed near each other stay.
 */
function pushSets(draft: Draft, before: Draft): void {
  const order = [...draft.sets].sort(
    ([a, one], [b, two]) => one.at[1] - two.at[1] || one.at[0] - two.at[0] || a.localeCompare(b)
  );
  const placed: [string, WorkflowSwimlanes][] = [];
  const moved = new Set<string>();
  for (const [id, set] of order) {
    const was = before.sets.get(id);
    for (;;) {
      const above = placed.find(([otherId, other]) => {
        const old = before.sets.get(otherId);
        if (nearer(other, set, 0) && !nearer(old, was, 0)) return true;
        const spread = moved.has(otherId) || hasGrown(other, old);
        return spread && nearer(other, set, SET_GAP) && !nearer(old, was, SET_GAP);
      });
      if (!above) break;
      const [x, y] = set.at;
      const dy = gridUp(swimlanesBox(above[1]).bottom + SET_GAP - y);
      set.at = [x, y + dy];
      for (const node of setNodes(draft, set)) moveNode(draft, node, 0, dy);
      moved.add(id);
    }
    placed.push([id, set]);
  }
}

/**
 * Loose cards the lanes now cover take the shortest way off them, not onto
 * another loose card or set. A dropped block goes as one. A card that lay on a
 * set before, and was not dropped, is left alone unless a lane or a card of one
 * came to lie under its centre or on it.
 */
function clearLoose(
  draft: Draft,
  before: Draft,
  dropped: ReadonlySet<string>,
  grown: ReadonlySet<string>
): void {
  const sets = [...draft.sets.values()].map(swimlanesBox);
  const oldSets = [...before.sets.values()].map(swimlanesBox);
  const on = (from: Draft, boxes: Box[], id: string) =>
    boxes.some((box) => overlaps(cardBox(from, id), box));
  const loose = looseNodes(draft);
  const members = [...draft.sets.values()].flatMap((set) => setNodes(draft, set));
  const piles = (from: Draft, a: string, b: string) => overlaps(cardBox(from, a), cardBox(from, b));
  const covered = loose.filter(
    (id) =>
      on(draft, sets, id) &&
      (dropped.has(id) ||
        grown.has(id) ||
        !on(before, oldSets, id) ||
        (!!laneUnder(draft, id) && !laneUnder(before, id)) ||
        members.some((other) => piles(draft, id, other) && !piles(before, id, other)))
  );
  if (covered.length === 0) return;

  const block = covered.some((id) => dropped.has(id)) ? loose.filter((id) => dropped.has(id)) : [];
  const groups = [
    ...(block.length > 0 ? [block] : []),
    ...covered.filter((id) => !block.includes(id)).map((id) => [id])
  ];
  const waiting = new Set(groups.flat());
  const taken = [
    ...sets,
    ...loose.filter((id) => !waiting.has(id)).map((id) => cardBox(draft, id))
  ];
  for (const group of groups) {
    const { dx, dy } = wayOut(
      group.map((id) => cardBox(draft, id)),
      taken,
      { gapX: LAYOUT_GRID, gapY: LAYOUT_GRID }
    );
    for (const id of group) {
      const { x, y } = draft.positions.get(id)!;
      draft.positions.set(id, { x: dx ? gridRound(x + dx) : x, y: dy ? gridRound(y + dy) : y });
      taken.push(cardBox(draft, id));
    }
  }
}

/**
 * Settle a draft after an edit. `before` is the draft as it was, `touched` the
 * sets whose cards the edit placed, `dropped` the cards a person just put down
 * and `grown` the cards that became larger where they are.
 */
export function settle(
  draft: Draft,
  before: Draft,
  touched: Iterable<string>,
  dropped: ReadonlySet<string> = new Set(),
  grown: ReadonlySet<string> = new Set()
): void {
  for (const id of new Set(touched)) {
    if (draft.sets.has(id)) fitSet(draft, before, id, dropped);
  }
  pushSets(draft, before);
  clearLoose(draft, before, dropped, grown);
}
