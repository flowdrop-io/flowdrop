import { describe, expect, it } from 'vitest';
import {
  adoptPositions,
  growLanes,
  dropCards,
  followSwimlaneSwap,
  putInLane,
  takeOutOfLanes
} from '$lib/utils/swimlanes/cards.js';
import type { Workflow } from '$lib/types/index.js';
import {
  at,
  chat,
  lane,
  lists,
  node,
  run,
  set,
  sizeOf,
  sizes,
  stored,
  workflow
} from './fixtures.js';

/** Drop cards at places; the first one leads. */
const drop = (document: Workflow, moves: Record<string, [number, number]>) =>
  run(dropCards, document, {
    moves: Object.entries(moves).map(([id, [x, y]]) => ({ id, at: { x, y } })),
    leadId: Object.keys(moves)[0],
    sizeOf
  });

describe('dropCards', () => {
  it('leaves the lists when every card is still where it belongs', () => {
    const after = drop(chat(), { a1: [300, 80], b1: [300, 300], l1: [700, 200] });
    expect(lists(after)).toEqual([['a1'], ['b1']]);
    expect(at(after, 'a1')).toEqual([300, 80]);
    expect(at(after, 'l1')).toEqual([700, 200]);
  });

  it('puts a card into the lane it is dropped on, at the nearest free place', () => {
    const after = drop(chat(), { a1: [140, 280] });
    expect(lists(after)).toEqual([[], ['b1', 'a1']]);
    expect(at(after, 'a1')).toEqual([140, 380]);
    expect(at(after, 'b1')).toEqual([140, 260]);
    expect(sizes(after)).toEqual([200, 260]);
    expect(stored(after)).toMatchObject({ color: 'red', lanes: [{ mood: 1 }, {}] });
  });

  it('goes up when that is nearer', () => {
    const document = workflow([node('a1', 140, 60), node('b1', 140, 500)], {
      s: set([lane('a', 200, ['a1']), lane('b', 400, ['b1'])])
    });
    expect(at(drop(document, { a1: [140, 460] }), 'a1')).toEqual([140, 380]);
  });

  it('does not move a card that only comes close', () => {
    expect(at(drop(chat(), { a1: [350, 265] }), 'a1')).toEqual([350, 265]);
  });

  it('takes a card out of the lanes', () => {
    const after = drop(chat(), { a1: [900, 300] });
    expect(lists(after)).toEqual([[], ['b1']]);
    expect(at(after, 'a1')).toEqual([900, 300]);
  });

  it('sends all where the lead card goes, in the same arrangement', () => {
    const after = drop(chat(), { a1: [360, 300], b1: [360, 140] });
    expect(lists(after)).toEqual([[], ['b1', 'a1']]);
    expect(at(after, 'b1')).toEqual([360, 260]);
    expect(at(after, 'a1')).toEqual([360, 420]);
    expect(sizes(after)).toEqual([200, 300]);

    const out = drop(chat(), { a1: [900, 300], b1: [360, 140] });
    expect(lists(out)).toEqual([[], []]);
  });

  it('pushes off a loose card dropped over the edge, the dropped ones as one', () => {
    const one = drop(chat(), { l1: [580, 100] });
    expect(at(one, 'l1')).toEqual([620, 100]);
    const both = drop(chat([node('l2', 700, 300)]), { l1: [580, 100], l2: [600, 220] });
    expect(at(both, 'l1')).toEqual([620, 100]);
    expect(at(both, 'l2')).toEqual([640, 220]);
  });

  it('is refused without the lead card, and does nothing for no change', () => {
    const document = chat();
    const moves = [{ id: 'a1', at: { x: 900, y: 0 } }];
    expect(run(dropCards, document, { moves, leadId: 'b1', sizeOf })).toBe(document);
    expect(drop(document, { a1: [140, 60] })).toBe(document);
  });
});

describe('putInLane', () => {
  const put = (document: Workflow, nodeIds: string[], laneId: string) =>
    run(putInLane, document, { nodeIds, setId: 's', laneId, sizeOf });

  it('keeps x where the set is long enough, at the top of the lane', () => {
    const after = put(chat(), ['l1'], 'b');
    expect(at(after, 'l1')).toEqual([380, 260]);
    expect(lists(after)).toEqual([['a1'], ['b1', 'l1']]);
    expect(stored(after)?.length).toBe(600);
  });

  it('takes the nearest free place, for each card', () => {
    const after = put(chat([node('l2', 20, 900)]), ['a1', 'l2'], 'b');
    expect(at(after, 'a1')).toEqual([140, 380]);
    expect(at(after, 'l2')).toEqual([140, 500]);
    expect(sizes(after)).toEqual([200, 380]);
  });

  it('does nothing for cards already there, or what is not there', () => {
    const document = chat();
    expect(put(document, ['a1', 'gone'], 'a')).toBe(document);
    expect(put(document, ['l1'], 'no')).toBe(document);
  });
});

describe('takeOutOfLanes', () => {
  const take = (document: Workflow, nodeIds: string[]) =>
    run(takeOutOfLanes, document, { nodeIds, sizeOf });

  it('puts the card just below the set', () => {
    const after = take(chat(), ['a1']);
    expect(at(after, 'a1')).toEqual([140, 460]);
    expect(lists(after)).toEqual([[], ['b1']]);
    expect(at(after, 'b1')).toEqual([140, 260]);
  });

  it('does not put a card onto a loose one or another set', () => {
    expect(at(take(chat([node('under', 140, 460)]), ['a1']), 'a1')).toEqual([140, 580]);
    const both = take(chat(), ['b1', 'a1']);
    expect([at(both, 'a1'), at(both, 'b1')]).toEqual([
      [140, 460],
      [140, 580]
    ]);
    const document = chat();
    const swimlanes = { ...document.metadata?.swimlanes, t: set([lane('c', 100)], [0, 460]) };
    const stacked = { ...document, metadata: { ...document.metadata!, swimlanes } };
    expect(at(take(stacked, ['a1']), 'a1')).toEqual([140, 620]);
  });

  it('does nothing for a loose card', () => {
    const document = chat();
    expect(take(document, ['l1', 'gone'])).toBe(document);
  });
});

describe('adoptPositions', () => {
  it('lets position win over the lists, and moves nothing', () => {
    const document = workflow([node('a1', 140, 60), node('b1', 30, 250), node('l1', 900, 60)], {
      s: set([lane('a', 200, ['l1']), lane('b', 100, ['a1'])])
    });
    const after = run(adoptPositions, document, { sizeOf });
    expect(lists(after)).toEqual([['a1'], ['b1']]);
    expect(sizes(after)).toEqual([200, 100]);
    expect(after.nodes).toBe(document.nodes);
    expect(run(adoptPositions, after, { sizeOf })).toBe(after);
  });

  it('returns the workflow itself when the lists are right', () => {
    const document = chat();
    expect(run(adoptPositions, document, { sizeOf })).toBe(document);
  });
});

describe('followSwimlaneSwap', () => {
  it('gives the new node the place of the old one', () => {
    const document = workflow([node('n', 140, 60), node('b1', 250, 60)], {
      s: set([lane('a', 200, ['a1', 'b1']), lane('b', 200, ['n'])])
    });
    const after = run(followSwimlaneSwap, document, { from: 'a1', to: 'n' });
    expect(lists(after)).toEqual([['n', 'b1'], []]);
    expect(after.nodes).toBe(document.nodes);
  });

  it('does nothing for a node in no lane', () => {
    const document = chat();
    expect(run(followSwimlaneSwap, document, { from: 'l1', to: 'n' })).toBe(document);
    expect(run(followSwimlaneSwap, document, { from: 'a1', to: 'a1' })).toBe(document);
  });
});

describe('growLanes', () => {
  const tall = () => ({ width: 200, height: 300 });

  it('grows the lane of a card that is now taller, and moves no card of that lane', () => {
    const before = chat();
    const after = growLanes(before, {
      nodeIds: ['a1'],
      sizeOf: (id) => (id === 'a1' ? tall() : sizeOf(id))
    });
    expect(sizes(after)![0]).toBeGreaterThanOrEqual(320);
    expect(at(after, 'a1')).toEqual(at(before, 'a1'));
    expect(lists(after)).toEqual(lists(before));
    // The lane below moves down with its card.
    expect(at(after, 'b1')![1]).toBeGreaterThan(at(before, 'b1')![1]);
  });

  it('is the workflow itself when everything fits, or the card is in no lane', () => {
    const before = chat();
    expect(growLanes(before, { nodeIds: ['a1'], sizeOf })).toBe(before);
    expect(growLanes(before, { nodeIds: ['l1'], sizeOf: tall })).toBe(before);
    // A new card that no lane lists yet stays where it was put.
    const added = { ...before, nodes: [...before.nodes, node('new', 400, 60)] };
    expect(growLanes(added, { nodeIds: ['new'], sizeOf })).toBe(added);
  });
});
