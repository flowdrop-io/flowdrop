import { describe, expect, it } from 'vitest';
import { arrowMoves } from '$lib/utils/swimlanes/arrows.js';
import { dropCards } from '$lib/utils/swimlanes/cards.js';
import type { Workflow } from '$lib/types/index.js';
import { at, chat, lists, node, sizeOf } from './fixtures.js';

/** Press an arrow on one card and settle, as the canvas does. */
function press(document: Workflow, id: string, x: number, y: number): Workflow {
  const moves = arrowMoves(document, { ids: [id], leadId: id, by: { x, y }, sizeOf });
  return dropCards(document, { moves, leadId: id, sizeOf });
}

describe('arrowMoves', () => {
  it('moves a card by the step inside its lane', () => {
    expect(at(press(chat(), 'a1', 0, 20), 'a1')).toEqual([140, 80]);
  });

  it('goes on to the next lane instead of making its own one grow', () => {
    // Lane a is from 40 to 240: a card of 100 has room down to a top of 120.
    let document = chat();
    for (let i = 0; i < 4; i++) document = press(document, 'a1', 0, 20);
    expect(lists(document)).toEqual([[], ['b1', 'a1']]);
    expect(document.metadata?.swimlanes?.s.lanes[0].size).toBe(200);
  });

  it('goes back up, and out above the first lane', () => {
    let document = press(chat(), 'b1', 0, -20);
    expect(lists(document)).toEqual([['a1', 'b1'], []]);
    document = press(chat(), 'a1', 0, -20);
    expect(lists(document)).toEqual([[], ['b1']]);
    expect(at(document, 'a1')).toEqual([140, -120]);
  });

  it('takes a loose card into the set it steps onto', () => {
    const document = chat([node('c', 140, 460)]);
    const after = press(document, 'c', 0, -40);
    expect(lists(after)).toEqual([['a1'], ['b1', 'c']]);
  });

  it('keeps the arrangement of cards moved together', () => {
    const moves = arrowMoves(chat(), {
      ids: ['a1', 'l1'],
      leadId: 'a1',
      by: { x: 20, y: 0 },
      sizeOf
    });
    expect(moves).toEqual([
      { id: 'a1', at: { x: 160, y: 60 } },
      { id: 'l1', at: { x: 720, y: 100 } }
    ]);
  });
});
