import { describe, expect, it } from 'vitest';
import { busLabel } from '$lib/utils/bus/names.js';
import { dropCards, putInLane } from '$lib/utils/swimlanes/cards.js';
import {
  addLane,
  addSwimlanes,
  removeSwimlanes,
  renameSwimlanes
} from '$lib/utils/swimlanes/edits.js';
import { clearDy, laneAt, laneBoxes, swimlanesBox } from '$lib/utils/swimlanes/geometry.js';
import { laneId, swimlanesId } from '$lib/utils/swimlanes/names.js';
import { readSwimlanes, readSwimlaneSet } from '$lib/utils/swimlanes/read.js';
import { chat, lane, node, set, sizeOf, stored, workflow } from './fixtures.js';

describe('reading lanes', () => {
  it('reads a set, with a missing label or list as empty', () => {
    const read = readSwimlaneSet({ at: [1, 2], length: 3, lanes: [{ id: 'a', size: 4 }] });
    expect(read).toEqual({
      label: '',
      at: [1, 2],
      length: 3,
      lanes: [{ id: 'a', label: '', size: 4, nodes: [] }]
    });
  });

  const good = set([lane('a', 100)]);
  const unreadable: [string, unknown][] = [
    ['not a record', []],
    ['one number', { ...good, at: [1] }],
    ['a point that is not finite', { ...good, at: [1, Infinity] }],
    ['no length', { ...good, length: 0 }],
    ['no lanes', { ...good, lanes: [] }],
    ['a lane without size', { ...good, lanes: [{ id: 'a' }] }],
    ['a lane without id', { ...good, lanes: [{ size: 1 }] }],
    ['two lanes with one id', set([lane('a', 100), lane('a', 100)])]
  ];

  it.each(unreadable)('does not read %s, and no edit touches it', (_name, value) => {
    expect(readSwimlaneSet(value)).toBeNull();
    const before = workflow([node('a1', 140, 60)], { s: value });
    const args = { setId: 's', laneId: 'a', sizeOf };
    expect(removeSwimlanes(before, args)).toBe(before);
    expect(renameSwimlanes(before, { setId: 's', label: 'x' })).toBe(before);
    expect(addLane(before, { ...args, lane: { id: 'z', label: 'z' } })).toBe(before);
    expect(putInLane(before, { ...args, nodeIds: ['a1'] })).toBe(before);
    // Its id is taken all the same.
    const box = { x: 900, y: 900, width: 300, height: 200 };
    expect(addSwimlanes(before, { ...args, label: 'n', lane: { id: 'z', label: 'z' }, box })).toBe(
      before
    );
  });

  it('keeps an unreadable set when another one is written', () => {
    const broken = { at: 'nowhere' };
    const before = workflow([node('a1', 140, 60)], { broken, s: set([lane('a', 200, ['a1'])]) });
    const after = dropCards(before, {
      moves: [{ id: 'a1', at: { x: 900, y: 60 } }],
      leadId: 'a1',
      sizeOf
    });
    expect(stored(after, 'broken')).toBe(broken);
    expect(stored(removeSwimlanes(after, { setId: 's' }), 'broken')).toBe(broken);
  });

  it('takes [] for no set, and writes a map over it', () => {
    const before = workflow([], []);
    expect(readSwimlanes(before).size).toBe(0);
    const after = addSwimlanes(before, {
      setId: 'lanes',
      label: 'n',
      lane: { id: 'lane', label: 'l' },
      box: { x: 0, y: 0, width: 300, height: 200 },
      sizeOf
    });
    expect(Object.keys(after.metadata?.swimlanes ?? {})).toEqual(['lanes']);
    expect(Array.isArray(after.metadata?.swimlanes)).toBe(false);
  });

  it('lists the sets by id', () => {
    const one = set([lane('a', 100)]);
    expect([...readSwimlanes(workflow([], { z: one, b: one })).keys()]).toEqual(['b', 'z']);
  });
});

describe('lane geometry', () => {
  const sets = readSwimlanes(chat());

  it('has the title above the rows', () => {
    const one = sets.get('s')!;
    expect(swimlanesBox(one)).toEqual({ left: 0, top: 0, right: 600, bottom: 440 });
    expect(laneBoxes(one).get('b')).toEqual({ left: 0, top: 240, right: 600, bottom: 440 });
  });

  it('finds the lane under a point, the name strip included', () => {
    expect(laneAt(sets, { x: 10, y: 100 })).toEqual({ setId: 's', laneId: 'a' });
    expect(laneAt(sets, { x: 300, y: 240 })).toEqual({ setId: 's', laneId: 'b' });
    expect(laneAt(sets, { x: 300, y: 20 })).toBeNull();
    expect(laneAt(sets, { x: 600, y: 100 })).toBeNull();
  });

  const box = (top: number) => ({ left: 0, top, right: 100, bottom: top + 100 });

  it('leaves a block that only comes close', () => {
    expect(clearDy([box(0)], [box(105)], 0)).toBe(0);
  });

  it('moves a block that lies on a card the shortest way, with air', () => {
    expect(clearDy([box(160)], [box(100)], 0)).toBe(60);
    expect(clearDy([box(140)], [box(200)], 0)).toBe(-60);
    expect(clearDy([box(140)], [box(200)], 100)).toBe(180);
  });
});

describe('lane names', () => {
  it('gives free ids and labels', () => {
    expect(swimlanesId()).toBe('lanes');
    expect(swimlanesId(['lanes'])).toBe('lanes_2');
    expect(laneId(['lane', 'lane_2'])).toBe('lane_3');
    expect(busLabel('Lane', ['Lane'])).toBe('Lane 2');
  });
});
