import { describe, expect, it } from 'vitest';
import {
  adoptPositions,
  dropCards,
  followSwimlaneSwap,
  putInLane,
  takeOutOfLanes
} from '$lib/utils/swimlanes/cards.js';
import type { SizeOf } from '$lib/utils/swimlanes/draft.js';
import {
  addLane,
  addSwimlanes,
  moveSwimlanes,
  removeLane,
  removeSwimlanes,
  renameLane,
  reorderLane,
  resizeLane,
  resizeSwimlanes
} from '$lib/utils/swimlanes/edits.js';
import type { Box } from '$lib/layout/arrange.js';
import {
  centreOf,
  laneAt,
  laneBoxes,
  overlaps,
  swimlanesBox
} from '$lib/utils/swimlanes/geometry.js';
import { laneId, swimlanesId } from '$lib/utils/swimlanes/names.js';
import { readSwimlanes } from '$lib/utils/swimlanes/read.js';
import { reconcileSwimlanes } from '$lib/utils/swimlanes/reconcile.js';
import type { BusPoint, Workflow, WorkflowSwimlanes } from '$lib/types/index.js';
import { expectSafe, node, workflow } from './fixtures.js';

/** Cards of different heights, by the number in their id. */
const sizeOf: SizeOf = (id) => {
  const n = Number(id.slice(1));
  return { width: 160 + (n % 3) * 40, height: 70 + (n % 5) * 23 };
};

function seeded(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const int = (below: number) => Math.floor(next() * below);
  const pick = <T>(list: readonly T[]) => list[int(list.length)];
  return { next, int, pick };
}

function cardBox(document: Workflow, id: string) {
  const { x, y } = document.nodes.find((entry) => entry.id === id)!.position;
  const { width, height } = sizeOf(id);
  return { left: x, top: y, right: x + width, bottom: y + height };
}

/**
 * A loose card laid over the right or lower edge of a set, its centre outside, as a
 * loaded file may have it.
 */
function layOver(document: Workflow, random: ReturnType<typeof seeded>): [Workflow, string?] {
  const sets = readSwimlanes(document);
  const listed = [...sets.values()].flatMap((one) => one.lanes.flatMap((lane) => lane.nodes));
  const loose = document.nodes.filter((entry) => !listed.includes(entry.id));
  if (sets.size === 0 || loose.length === 0) return [document];
  const box = swimlanesBox(random.pick([...sets.values()]));
  const { id } = random.pick(loose);
  const { width, height } = sizeOf(id);
  const position = random.pick([
    { x: box.right - Math.floor(width / 4), y: box.top + random.int(5) * 20 },
    { x: box.left + 140 + random.int(10) * 20, y: box.bottom - Math.floor(height / 4) }
  ]);
  const nodes = document.nodes.map((entry) => (entry.id === id ? { ...entry, position } : entry));
  const next = { ...document, nodes };
  const onOthers = [...piles(next)].some((pair) => pair.split(' ').includes(id));
  if (onOthers || laneAt(sets, centreOf(cardBox(next, id)))) return [document];
  return [next, id];
}

/** What holds after every edit; `over` are the cards a file laid over a set's edge. */
function check(document: Workflow, over: ReadonlySet<string> = new Set()): void {
  const sets = readSwimlanes(document);
  const listed = new Set<string>();
  for (const [setId, one] of sets) {
    for (const lane of one.lanes) {
      for (const id of lane.nodes) {
        expect(listed.has(id), `${id} is in one lane`).toBe(false);
        listed.add(id);
        const centre = centreOf(cardBox(document, id));
        expect(laneAt(sets, centre), `${id} is in its lane`).toEqual({ setId, laneId: lane.id });
      }
    }
    for (const [otherId, other] of sets) {
      if (otherId === setId) continue;
      expect(overlaps(swimlanesBox(one), swimlanesBox(other)), 'sets overlap').toBe(false);
    }
  }
  for (const { id } of document.nodes) {
    if (listed.has(id)) continue;
    if (over.has(id)) {
      expect(laneAt(sets, centreOf(cardBox(document, id))), `${id} is on a lane`).toBeNull();
      continue;
    }
    for (const one of sets.values()) {
      expect(overlaps(cardBox(document, id), swimlanesBox(one)), `${id} is on a set`).toBe(false);
    }
  }
  expect(reconcileSwimlanes(document)).toBe(document);
  expect(adoptPositions(document, { sizeOf })).toBe(document);
}

/** Whether two sets are in each other's column with less than 40 between them. */
function near(a: WorkflowSwimlanes, b: WorkflowSwimlanes): boolean {
  const one = swimlanesBox(a);
  return overlaps({ ...one, top: one.top - 40, bottom: one.bottom + 40 }, swimlanesBox(b));
}

/**
 * A set that grew or was pushed keeps 40 from the sets below it, unless they
 * were that near already.
 */
function checkAir(before: Workflow, after: Workflow): void {
  const was = readSwimlanes(before);
  const sets = [...readSwimlanes(after)].filter(([id]) => was.has(id));
  for (const [id, one] of sets) {
    const old = was.get(id)!;
    const box = swimlanesBox(one);
    const oldBox = swimlanesBox(old);
    const grew =
      box.right - box.left > oldBox.right - oldBox.left ||
      box.bottom - box.top > oldBox.bottom - oldBox.top;
    const pushed = one.at[0] === old.at[0] && one.at[1] > old.at[1];
    if (!grew && !pushed) continue;
    for (const [otherId, other] of sets) {
      if (otherId === id || other.at[1] <= one.at[1]) continue;
      if (near(old, was.get(otherId)!)) continue;
      expect(near(one, other), `${otherId} is too close below ${id}`).toBe(false);
    }
  }
}

/** The pairs of cards that lie on each other. */
function piles(document: Workflow): Set<string> {
  const boxes = document.nodes.map((entry) => [entry.id, cardBox(document, entry.id)] as const);
  return new Set(
    boxes.flatMap(([a, one], i) =>
      boxes.slice(i + 1).flatMap(([b, two]) => (overlaps(one, two) ? [`${a} ${b}`] : []))
    )
  );
}

/** No edit puts a card on another; what a person drops is where they dropped it. */
function checkPiles(before: Workflow, after: Workflow, dropped: ReadonlySet<string>): void {
  const was = piles(before);
  const fresh = [...piles(after)].filter(
    (pair) => !was.has(pair) && !pair.split(' ').some((id) => dropped.has(id))
  );
  expect(fresh).toEqual([]);
}

/** Cards the last edit put down by hand. */
let droppedByHand = new Set<string>();

/** Whether the last edit moved a set by hand, which may go anywhere. */
let byHand = false;

/** Add a bus with a pin inside a lane, or across two, or reaching out of the set. */
function addBus(document: Workflow, random: ReturnType<typeof seeded>, n: number): Workflow {
  const sets = [...readSwimlanes(document).values()];
  if (sets.length === 0) return document;
  const one = random.pick(sets);
  const box = random.pick([...laneBoxes(one).values()]);
  const [x, y] = [box.left + 20, box.top + 20];
  const end: BusPoint = random.pick([
    [x + 40, y],
    [x, box.bottom + 20],
    [box.right + 60, y]
  ]);
  const bus = { label: 'Bus', path: [[x, y], end], pins: [{ for: 'n1', at: [x, y] }] };
  const buses = { ...document.metadata!.buses, [`bus_${n}`]: bus };
  return { ...document, metadata: { ...document.metadata!, buses: buses as never } };
}

const contains = (box: Box, [x, y]: BusPoint) =>
  x >= box.left && x <= box.right && y >= box.top && y < box.bottom;

/** A bus moves as one piece: with its lane, else its set, else not at all. */
function checkBuses(before: Workflow, after: Workflow): void {
  const [was, now] = [readSwimlanes(before), readSwimlanes(after)];
  for (const [id, old] of Object.entries(before.metadata?.buses ?? {})) {
    const bus = after.metadata!.buses![id];
    const by = [bus.path[0][0] - old.path[0][0], bus.path[0][1] - old.path[0][1]];
    const shifted = ([x, y]: BusPoint): BusPoint => [x + by[0], y + by[1]];
    expect(bus.path, id).toEqual(old.path.map(shifted));
    expect(bus.pins![0].at, id).toEqual(shifted(old.pins![0].at));
    // On the set, its edges included.
    const home = [...was].find(([, one]) => {
      const box = swimlanesBox(one);
      return old.path.every(([x, y]) => contains({ ...box, bottom: box.bottom + 1 }, [x, y]));
    });
    if (!home) {
      expect(by, `${id} is on no set`).toEqual([0, 0]);
      continue;
    }
    const [setId, one] = home;
    const next = now.get(setId);
    if (!next) continue;
    const rows = [...laneBoxes(one)].find(([, box]) =>
      old.path.every((point) => contains(box, point))
    );
    const lane = rows && next.lanes.length >= one.lanes.length ? rows : undefined;
    const top = lane ? laneBoxes(next).get(lane[0])!.top - lane[1].top : next.at[1] - one.at[1];
    expect(by, `${id} went along`).toEqual([next.at[0] - one.at[0], top]);
  }
}

/** One random edit; many of them are refused, which is part of it. */
function step(document: Workflow, random: ReturnType<typeof seeded>): Workflow {
  const { int, pick, next } = random;
  const sets = [...readSwimlanes(document)];
  const ids = document.nodes.map((entry) => entry.id);
  // Now and then off the grid, as a host or a hand-written file may have it.
  const off = () => (next() < 0.3 ? int(19) : 0);
  const point = () => ({ x: int(100) * 20 - 200 + off(), y: int(80) * 20 - 200 + off() });
  const some = () => [...new Set([pick(ids), pick(ids), pick(ids)].slice(0, 1 + int(3)))];
  const drop = () => {
    const moved = some();
    const to = point();
    droppedByHand = new Set(moved);
    return dropCards(document, {
      moves: moved.map((id, i) => ({ id, at: { x: to.x + i * 60, y: to.y + i * 90 } })),
      leadId: moved[0],
      sizeOf
    });
  };
  const draw = () =>
    addSwimlanes(document, {
      setId: swimlanesId(sets.map(([id]) => id)),
      label: 'Set',
      lane: { id: 'lane', label: 'Lane' },
      box: { ...point(), width: 100 + int(600), height: 60 + int(400) },
      sizeOf
    });
  if (sets.length === 0) return next() < 0.7 ? draw() : drop();

  const [setId, one] = pick(sets);
  const lane = pick(one.lanes);
  const at = { setId, laneId: lane.id, sizeOf };
  const edits: (() => Workflow)[] = [
    drop,
    drop,
    drop,
    drop,
    draw,
    () =>
      addLane(document, {
        setId,
        lane: { id: laneId(one.lanes.map((entry) => entry.id)), label: 'Lane' },
        index: int(one.lanes.length + 1),
        sizeOf
      }),
    () => (next() < 0.5 ? removeLane(document, at) : document),
    () => (next() < 0.2 ? removeSwimlanes(document, at) : document),
    () => renameLane(document, { ...at, label: `Lane ${int(9)}` }),
    () => reorderLane(document, { ...at, index: int(one.lanes.length) }),
    () => {
      byHand = true;
      const by = { x: int(40) * 20 - 400, y: int(40) * 20 - 400 };
      return moveSwimlanes(document, { setId, by, sizeOf });
    },
    () => resizeLane(document, { ...at, size: 40 + int(500) }),
    () => resizeSwimlanes(document, { setId, length: 100 + int(1200), sizeOf }),
    () => putInLane(document, { ...at, nodeIds: some() }),
    () => takeOutOfLanes(document, { nodeIds: some(), sizeOf })
  ];
  return pick(edits)();
}

describe('random edits', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
    'keeps cards, lanes and sets apart (seed %i)',
    (seed) => {
      const random = seeded(seed);
      const names = Array.from({ length: 12 }, (_, i) => `n${i}`);
      let document = workflow(
        names.map((id, i) =>
          node(id, (i % 4) * 300 + (i % 3) * 7, Math.floor(i / 4) * 220 + (i % 5))
        )
      );
      const over = new Set<string>();
      for (let i = 0; i < 200; i++) {
        byHand = false;
        droppedByHand = new Set();
        if (i % 7 === 0) document = addBus(document, random, i);
        if (i % 3 === 0) {
          const [next, id] = layOver(document, random);
          document = next;
          if (id) over.add(id);
        }
        const after = step(document, random);
        expectSafe(document, after);
        // Once off the set, or in a lane, a card is as any other.
        for (const id of over) {
          const listed = [...readSwimlanes(after).values()].some((one) =>
            one.lanes.some((lane) => lane.nodes.includes(id))
          );
          const on = [...readSwimlanes(after).values()].some((one) =>
            overlaps(cardBox(after, id), swimlanesBox(one))
          );
          if (listed || !on) over.delete(id);
        }
        check(after, over);
        checkPiles(document, after, droppedByHand);
        if (!byHand) checkAir(document, after);
        checkBuses(document, after);
        document = after;
      }
      // A swapped node: the new one is as large, so it has the same number.
      const listed = [...readSwimlanes(document).values()].flatMap((one) =>
        one.lanes.flatMap((lane) => lane.nodes)
      );
      if (listed.length > 0) {
        const from = listed[0];
        const to = `m${from.slice(1)}`;
        const swapped = followSwimlaneSwap(document, { from, to });
        check(
          {
            ...swapped,
            nodes: swapped.nodes.map((entry) => (entry.id === from ? { ...entry, id: to } : entry))
          },
          over
        );
      }
      let bare = document;
      for (const setId of readSwimlanes(document).keys()) {
        bare = removeSwimlanes(bare, { setId });
      }
      expect(bare.metadata).not.toHaveProperty('swimlanes');
      expect(bare.nodes).toBe(document.nodes);
    },
    5000
  );
});
