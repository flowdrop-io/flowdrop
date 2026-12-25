import { describe, expect, it } from 'vitest';
import { dropCards } from '$lib/utils/swimlanes/cards.js';
import type { Workflow } from '$lib/types/index.js';
import { at, chat, lane, node, run, set, sizeOf, sizes, stored, workflow } from './fixtures.js';

const drop = (document: Workflow, id: string, x: number, y: number) =>
  run(dropCards, document, { moves: [{ id, at: { x, y } }], leadId: id, sizeOf });

describe('cards stay inside their lane', () => {
  it('keeps them off the left and top padding', () => {
    expect(at(drop(chat(), 'a1', 20, 45), 'a1')).toEqual([140, 60]);
  });

  it('grows the lane, moving the lanes below with their cards, and the length', () => {
    const lower = drop(chat(), 'a1', 140, 175);
    expect(sizes(lower)).toEqual([260, 200]);
    expect(at(lower, 'b1')).toEqual([140, 320]);
    expect(stored(drop(chat(), 'a1', 480, 60))?.length).toBe(700);
  });
});

describe('cards on other cards', () => {
  it('leaves an overlap between cards that were not moved', () => {
    const document = workflow([node('a1', 140, 60), node('a2', 160, 70), node('a3', 380, 60)], {
      s: set([lane('a', 200, ['a1', 'a2', 'a3'])])
    });
    const after = drop(document, 'a3', 380, 80);
    expect(at(after, 'a1')).toEqual([140, 60]);
    expect(at(after, 'a2')).toEqual([160, 70]);
    expect(at(after, 'a3')).toEqual([380, 80]);
  });
});

describe('sets on sets', () => {
  it('pushes down a set that one grown sideways now overlaps', () => {
    const document = workflow([node('a1', 140, 60), node('c1', 840, 60)], {
      s: set([lane('a', 200, ['a1'])]),
      t: set([lane('c', 200, ['c1'])], [700, 0])
    });
    const after = drop(document, 'a1', 499, 60);
    expect(stored(after)?.length).toBe(720);
    expect(stored(after, 't')?.at).toEqual([700, 260]);
    expect(at(after, 'c1')).toEqual([840, 320]);
  });

  it('leaves sets that lay on each other before', () => {
    const document = workflow([node('a1', 140, 60)], {
      s: set([lane('a', 200, ['a1'])]),
      t: set([lane('c', 200)], [100, 100])
    });
    expect(stored(drop(document, 'a1', 300, 60), 't')?.at).toEqual([100, 100]);
  });
});

describe('loose cards', () => {
  it('pushes a covered one off, not onto another loose card', () => {
    const document = chat([node('under', 140, 460), node('lower', 140, 580)]);
    const after = drop(document, 'b1', 140, 360);
    expect(sizes(after)).toEqual([200, 240]);
    const [x, y] = at(after, 'under')!;
    expect([x, y]).not.toEqual([140, 460]);
    expect(x >= 620 || x <= -220 || y >= 700).toBe(true);
    expect(at(after, 'lower')).toEqual([140, 580]);
  });

  it('never moves one that is not covered', () => {
    const document = chat([node('near', 140, 445)]);
    const after = drop(document, 'a1', 300, 60);
    expect(after.nodes.find((entry) => entry.id === 'near')).toBe(document.nodes[3]);
  });

  it('leaves one that lay on a set before and was not dropped', () => {
    const document = chat([node('edge', 590, 300)]);
    expect(at(drop(document, 'a1', 300, 60), 'edge')).toEqual([590, 300]);
  });
});
