import { describe, expect, it } from 'vitest';
import {
  addLane,
  addSwimlanes,
  moveSwimlanes,
  removeLane,
  removeSwimlanes,
  renameLane,
  renameSwimlanes,
  reorderLane,
  resizeLane,
  resizeSwimlanes
} from '$lib/utils/swimlanes/edits.js';
import { adoptPositions, dropCards } from '$lib/utils/swimlanes/cards.js';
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

const ids = { setId: 's', sizeOf };

/** {@link chat} with a second set and a card in it. */
function two(x: number, y: number): Workflow {
  const document = chat([node('c1', x + 140, y + 60)]);
  const swimlanes = { ...document.metadata?.swimlanes, t: set([lane('c', 200, ['c1'])], [x, y]) };
  return { ...document, metadata: { ...document.metadata!, swimlanes } };
}

describe('addSwimlanes', () => {
  const add = (document: Workflow, box: [number, number, number, number], setId = 'n') =>
    run(addSwimlanes, document, {
      setId,
      label: 'New',
      lane: { id: 'lane', label: 'Lane' },
      box: { x: box[0], y: box[1], width: box[2], height: box[3] },
      sizeOf
    });

  it('takes the box, on the grid', () => {
    const after = add(workflow([]), [105, 95, 50, 50]);
    expect(stored(after, 'n')).toEqual({
      label: 'New',
      at: [100, 80],
      length: 220,
      lanes: [{ id: 'lane', label: 'Lane', size: 100, nodes: [] }]
    });
  });

  it('takes loose cards with their centre in the box, and more room for them', () => {
    const document = workflow([node('c1', 200, 100), node('c2', 900, 100)]);
    const after = add(document, [100, 60, 500, 200]);
    expect(stored(after, 'n')).toMatchObject({ at: [60, 40], length: 540 });
    expect(sizes(after, 'n')).toEqual([180]);
    expect(lists(after, 'n')).toEqual([['c1']]);
    expect(after.nodes).toBe(document.nodes);
  });

  it('pushes off a loose card it only partly covers', () => {
    const after = add(workflow([node('c1', 280, 40)]), [0, 0, 300, 200]);
    expect(at(after, 'c1')).toEqual([320, 40]);
    expect(lists(after, 'n')).toEqual([[]]);
  });

  it('is refused on another set, for a taken or bad id and for an empty box', () => {
    const document = chat();
    expect(add(document, [500, 100, 300, 200])).toBe(document);
    expect(add(document, [900, 900, 300, 200], 's')).toBe(document);
    expect(add(document, [900, 900, 300, 200], 'a.b')).toBe(document);
    expect(add(document, [900, 900, 0, 200])).toBe(document);
  });
});

describe('addLane', () => {
  const add = (document: Workflow, index?: number) =>
    run(addLane, document, { ...ids, lane: { id: 'n', label: 'N' }, index });

  it('adds at the bottom', () => {
    const document = chat();
    const after = add(document);
    expect(stored(after)?.lanes[2]).toEqual({ id: 'n', label: 'N', size: 100, nodes: [] });
    expect(after.nodes).toBe(document.nodes);
  });

  it('moves the lanes below with their cards', () => {
    const after = add(chat(), 1);
    expect(at(after, 'a1')).toEqual([140, 60]);
    expect(at(after, 'b1')).toEqual([140, 360]);
    expect(at(add(chat(), 0), 'a1')).toEqual([140, 160]);
  });

  it('pushes a loose card out of the way', () => {
    const after = add(chat([node('under', 140, 460)]));
    expect(at(after, 'under')).toEqual([140, 560]);
    expect(lists(after)).toEqual([['a1'], ['b1'], []]);
  });

  it('is refused for a taken lane id, a bad index and an unknown set', () => {
    const document = chat();
    expect(add(document, 3)).toBe(document);
    expect(run(addLane, document, { ...ids, lane: { id: 'a', label: 'x' } })).toBe(document);
    expect(run(addLane, document, { ...ids, setId: 'no', lane: { id: 'n', label: 'x' } })).toBe(
      document
    );
  });
});

describe('removeLane and removeSwimlanes', () => {
  it('gives space and cards to the lane above, and moves no card', () => {
    const document = chat();
    const after = run(removeLane, document, { setId: 's', laneId: 'b' });
    expect(sizes(after)).toEqual([400]);
    expect(lists(after)).toEqual([['a1', 'b1']]);
    expect(stored(after)).toMatchObject({ color: 'red', lanes: [{ mood: 1 }] });
    expect(after.nodes).toBe(document.nodes);
  });

  it('gives them to the lane below for the first one', () => {
    const after = run(removeLane, chat(), { setId: 's', laneId: 'a' });
    expect(stored(after)?.lanes).toEqual([{ id: 'b', label: 'B', size: 400, nodes: ['b1', 'a1'] }]);
  });

  it('removes the set with its last lane, and the key with the last set', () => {
    const document = workflow([node('a1', 140, 60)], { s: set([lane('a', 200, ['a1'])]) });
    const after = run(removeLane, document, { setId: 's', laneId: 'a' });
    expect(after.metadata).not.toHaveProperty('swimlanes');
    expect(after.nodes).toBe(document.nodes);
  });

  it('removes a set and leaves every card', () => {
    const document = two(0, 500);
    const after = run(removeSwimlanes, document, { setId: 's' });
    expect(Object.keys(after.metadata?.swimlanes ?? {})).toEqual(['t']);
    expect(after.nodes).toBe(document.nodes);
  });

  it('is refused for what is not there', () => {
    const document = chat();
    expect(run(removeLane, document, { setId: 's', laneId: 'no' })).toBe(document);
    expect(run(removeSwimlanes, document, { setId: 'no' })).toBe(document);
  });
});

describe('renaming', () => {
  it('trims, and keeps what it does not know', () => {
    const named = run(renameSwimlanes, chat(), { setId: 's', label: ' Support ' });
    const after = run(renameLane, named, { setId: 's', laneId: 'a', label: ' Visitor ' });
    expect(stored(after)).toMatchObject({
      label: 'Support',
      color: 'red',
      lanes: [{ label: 'Visitor', mood: 1 }, { label: 'B' }]
    });
  });

  it('refuses an empty name and does nothing for the same one', () => {
    const document = chat();
    expect(run(renameSwimlanes, document, { setId: 's', label: '  ' })).toBe(document);
    expect(run(renameSwimlanes, document, { setId: 's', label: 'Chat' })).toBe(document);
    expect(run(renameLane, document, { setId: 's', laneId: 'a', label: '' })).toBe(document);
    expect(run(renameLane, document, { setId: 's', laneId: 'a', label: 'A' })).toBe(document);
  });
});

describe('reorderLane', () => {
  it('swaps the lanes with their cards', () => {
    const after = run(reorderLane, chat(), { ...ids, laneId: 'b', index: 0 });
    expect(stored(after)?.lanes.map((entry) => entry.id)).toEqual(['b', 'a']);
    expect(at(after, 'a1')).toEqual([140, 260]);
    expect(at(after, 'b1')).toEqual([140, 60]);
    expect(stored(after)).toMatchObject({ color: 'red', lanes: [{}, { mood: 1 }] });
  });

  it('is refused for the same place or one that is not there', () => {
    const document = chat();
    for (const index of [1, 2, -1, 0.5]) {
      expect(run(reorderLane, document, { ...ids, laneId: 'b', index })).toBe(document);
    }
  });
});

describe('moveSwimlanes', () => {
  const move = (document: Workflow, x: number, y = 0) =>
    run(moveSwimlanes, document, { ...ids, by: { x, y } });

  it('takes the cards along', () => {
    const after = move(chat(), 100, 45);
    expect(stored(after)).toMatchObject({ at: [100, 40], color: 'red' });
    expect(at(after, 'a1')).toEqual([240, 100]);
    expect(at(after, 'b1')).toEqual([240, 300]);
    expect(at(after, 'l1')).toEqual([700, 100]);
  });

  it('takes in a loose card it now covers', () => {
    const after = move(chat(), 220);
    expect(lists(after)).toEqual([['a1', 'l1'], ['b1']]);
    expect(at(after, 'l1')).toEqual([700, 100]);
    expect(stored(after)?.length).toBe(700);
  });

  it('is refused onto another set and for no move', () => {
    const document = two(800, 0);
    expect(move(document, 300)).toBe(document);
    expect(move(document, 0)).toBe(document);
    expect(move(document, 4)).toBe(document);
  });
});

describe('resizeLane', () => {
  const resize = (document: Workflow, laneId: string, size: number) =>
    run(resizeLane, document, { ...ids, laneId, size });

  it('moves the lanes below with their cards', () => {
    const after = resize(chat(), 'a', 295);
    expect(sizes(after)).toEqual([300, 200]);
    expect(at(after, 'b1')).toEqual([140, 360]);
  });

  it('is never smaller than the cards need', () => {
    const after = resize(chat(), 'a', 10);
    expect(sizes(after)).toEqual([140, 200]);
    expect(at(after, 'b1')).toEqual([140, 200]);
  });

  it('takes in a loose card it now covers', () => {
    const after = resize(chat([node('under', 140, 460)]), 'b', 340);
    expect(lists(after)).toEqual([['a1'], ['b1', 'under']]);
    expect(sizes(after)).toEqual([200, 340]);
    expect(at(after, 'under')).toEqual([140, 460]);
  });

  it('pushes the set below down with its cards', () => {
    const after = resize(two(0, 460), 'b', 300);
    expect(stored(after, 't')?.at).toEqual([0, 580]);
    expect(at(after, 'c1')).toEqual([140, 640]);
  });

  it('does nothing for the same size or an unknown lane', () => {
    const document = chat();
    expect(resize(document, 'a', 200)).toBe(document);
    expect(resize(document, 'a', 190)).toBe(document);
    expect(resize(document, 'no', 300)).toBe(document);
  });
});

describe('resizeSwimlanes', () => {
  const resize = (document: Workflow, length: number) =>
    run(resizeSwimlanes, document, { ...ids, length });

  it('is never shorter than the cards need', () => {
    expect(stored(resize(chat(), 100))?.length).toBe(360);
    const empty = workflow([], { s: set([lane('a', 200)]) });
    expect(stored(resize(empty, 1))?.length).toBe(220);
  });

  it('takes in a loose card it now covers', () => {
    const after = resize(chat(), 820);
    expect(lists(after)).toEqual([['a1', 'l1'], ['b1']]);
    expect(stored(after)?.length).toBe(920);
  });

  it('stops at another set', () => {
    const document = two(700, 0);
    const bare = { ...document, nodes: document.nodes.filter((entry) => entry.id !== 'l1') };
    const after = resize(bare, 900);
    expect(stored(after)?.length).toBe(700);
    expect(stored(after, 't')?.at).toEqual([700, 0]);
    expect(resize(after, 900)).toBe(after);
  });
});

describe('loose cards a set comes to cover', () => {
  const apart = (document: Workflow) => {
    const [a, b] = document.nodes.map((entry) => ({ ...entry.position }));
    const size = sizeOf('a1');
    return Math.abs(a.x - b.x) >= size.width || Math.abs(a.y - b.y) >= size.height;
  };
  const two = () =>
    workflow([node('a1', 140, 60), node('x', 700, 60)], { s: set([lane('a', 200, ['a1'])]) });

  it('join without lying on a card of the lane', () => {
    const after = moveSwimlanes(two(), { setId: 's', by: { x: 560, y: 20 }, sizeOf });
    expect(lists(after)).toEqual([['a1', 'x']]);
    expect(at(after, 'a1')).toEqual([700, 80]);
    expect(apart(after)).toBe(true);
  });

  it('are taken off a set that grows under their centre', () => {
    // `x` hangs over the right edge, its centre outside: it is loose.
    const before = workflow([node('a1', 140, 60), node('x', 520, 260)], {
      s: set([lane('a', 200, ['a1']), lane('b', 200)])
    });
    const after = dropCards(before, {
      moves: [{ id: 'a1', at: { x: 480, y: 60 } }],
      leadId: 'a1',
      sizeOf
    });
    expect(stored(after)!.length).toBeGreaterThan(620);
    expect(adoptPositions(after, { sizeOf })).toBe(after);
  });
});

describe('what is written for a set', () => {
  const box = { x: 0, y: 0, width: 400, height: 200 };
  const draw = (document: Workflow) =>
    addSwimlanes(document, {
      setId: 'new',
      label: '',
      lane: { id: 'lane', label: '' },
      box,
      sizeOf
    });

  it('has a label on a new set and lane, empty or not', () => {
    const made = stored(draw(workflow([])), 'new')!;
    expect(made).toHaveProperty('label', '');
    expect(made.lanes[0]).toHaveProperty('label', '');
  });

  it('replaces nothing it cannot read', () => {
    const odd = workflow([], [{ at: [0, 0] }]);
    expect(draw(odd)).toBe(odd);
    expect(stored(draw(workflow([], [])), 'new')).toBeDefined();
  });
});
