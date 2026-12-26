import { describe, expect, it } from 'vitest';
import { dropCards, previewDrop } from '$lib/utils/swimlanes/cards.js';
import { dropHint } from '$lib/utils/swimlanes/hint.js';
import { defaultMessages } from '$lib/messages/defaults.js';
import { at, chat, node, sizeOf } from './fixtures.js';

const messages = defaultMessages.swimlanes;
const drop = (id: string, x: number, y: number) => ({
  moves: [{ id, at: { x, y } }],
  leadId: id,
  sizeOf
});

describe('previewDrop', () => {
  it('is null while every card stays where it belongs', () => {
    expect(previewDrop(chat(), drop('a1', 200, 80))).toBeNull();
    expect(previewDrop(chat(), drop('l1', 900, 100))).toBeNull();
  });

  it('names the lane the card would go to, or outside', () => {
    expect(previewDrop(chat(), drop('a1', 140, 300))).toEqual({
      to: { setId: 's', laneId: 'b' }
    });
    expect(previewDrop(chat(), drop('a1', 900, 60))).toEqual({ to: null });
    expect(previewDrop(chat(), drop('l1', 300, 80))).toEqual({ to: { setId: 's', laneId: 'a' } });
  });

  it('agrees with the drop itself for cards moved together', () => {
    const args = {
      moves: [
        { id: 'a1', at: { x: 140, y: 260 } },
        { id: 'b1', at: { x: 360, y: 260 } }
      ],
      leadId: 'a1',
      sizeOf
    };
    expect(previewDrop(chat(), args)).toEqual({ to: { setId: 's', laneId: 'b' } });
    const after = dropCards(chat(), args);
    expect(after.metadata?.swimlanes?.s.lanes.map((lane) => lane.nodes)).toEqual([
      [],
      ['b1', 'a1']
    ]);
  });

  it('is null when the lead card does not move with them', () => {
    expect(
      previewDrop(chat(), { moves: [{ id: 'a1', at: { x: 0, y: 0 } }], leadId: 'x', sizeOf })
    ).toBeNull();
  });
});

describe('dropHint', () => {
  it('gives the lane to light and the words', () => {
    expect(dropHint(chat(), drop('a1', 140, 300), messages)).toEqual({
      lane: { left: 0, top: 240, right: 600, bottom: 440 },
      text: 'Into B'
    });
    expect(dropHint(chat(), drop('a1', 900, 60), messages)).toEqual({
      lane: null,
      text: 'Out of the lanes'
    });
    expect(dropHint(chat(), drop('a1', 160, 60), messages)).toBeNull();
  });

  it('leaves a node where it was in the workflow', () => {
    const document = chat([node('c', 900, 900)]);
    dropHint(document, drop('c', 140, 60), messages);
    expect(at(document, 'c')).toEqual([900, 900]);
  });
});
