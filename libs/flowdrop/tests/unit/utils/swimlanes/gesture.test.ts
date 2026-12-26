import { describe, expect, it } from 'vitest';
import { applyLaneAction, dragAction, previewAction } from '$lib/utils/swimlanes/gesture.js';
import { penBox, penPreview, tooSmall } from '$lib/utils/swimlanes/pen.js';
import { laneKey } from '$lib/utils/swimlanes/keyboard.js';
import { at, chat, lane, node, set, sizeOf, workflow } from './fixtures.js';

const three = () => set([lane('a', 200), lane('b', 100), lane('c', 200)]);
const name = (laneId: string) => ({ kind: 'name' as const, setId: 's', laneId });

describe('dragAction', () => {
  it('asks for the change each part makes', () => {
    const delta = { x: 40, y: 60 };
    expect(dragAction(three(), { kind: 'title', setId: 's' }, delta)).toEqual({
      kind: 'move',
      setId: 's',
      by: delta
    });
    expect(dragAction(three(), { kind: 'end', setId: 's' }, delta)).toMatchObject({
      length: 640
    });
    expect(dragAction(three(), { kind: 'edge', setId: 's', laneId: 'b' }, delta)).toMatchObject({
      size: 160
    });
  });

  it('puts a lane after those whose middle its own has passed', () => {
    const index = (laneId: string, y: number) =>
      (dragAction(three(), name(laneId), { x: 0, y }) as { index: number }).index;
    expect(index('a', 0)).toBe(0);
    expect(index('a', 150)).toBe(0);
    expect(index('a', 160)).toBe(1);
    expect(index('a', 900)).toBe(2);
    expect(index('c', -160)).toBe(1);
    expect(index('c', -900)).toBe(0);
  });
});

describe('previewAction', () => {
  const two = () =>
    workflow([node('a1', 140, 60)], {
      s: set([lane('a', 200, ['a1'])]),
      t: set([lane('b', 200)], [0, 400])
    });
  const move = (x: number, y: number) => ({
    kind: 'move' as const,
    setId: 's',
    by: { x, y }
  });

  it('shows a move onto another set, and calls it refused', () => {
    const shown = previewAction(two(), move(0, 300), sizeOf);
    expect(shown.refused).toBe(true);
    expect(at(shown.workflow, 'a1')).toEqual([140, 360]);
    expect(applyLaneAction(two(), move(0, 300), sizeOf).nodes[0].position.y).toBe(60);
  });

  it('refuses nothing for a free move or none', () => {
    expect(previewAction(two(), move(700, 0), sizeOf).refused).toBe(false);
    const before = two();
    expect(previewAction(before, move(3, 3), sizeOf)).toEqual({
      workflow: before,
      refused: false
    });
  });
});

describe('laneKey', () => {
  const event = (key: string, extra = {}) => ({
    key,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...extra
  });
  const title = { kind: 'title' as const, setId: 's' };

  it('renames, opens the menu, removes and leaves', () => {
    expect(laneKey(event('F2'), three(), title)).toEqual({ kind: 'rename' });
    expect(laneKey(event('Enter'), three(), title)).toEqual({ kind: 'menu' });
    expect(laneKey(event('F10', { shiftKey: true }), three(), title)).toEqual({ kind: 'menu' });
    expect(laneKey(event('Delete'), three(), name('a'))).toEqual({ kind: 'remove' });
    expect(laneKey(event('Escape'), three(), title)).toEqual({ kind: 'leave' });
  });

  it('moves the set from its title, faster with Shift', () => {
    expect(laneKey(event('ArrowLeft'), three(), title)).toMatchObject({
      action: { by: { x: -20, y: 0 } }
    });
    expect(laneKey(event('ArrowDown', { shiftKey: true }), three(), title)).toMatchObject({
      action: { by: { x: 0, y: 100 } }
    });
  });

  it('moves and sizes from a name', () => {
    const key = (arrow: string, extra: object) => laneKey(event(arrow, extra), three(), name('b'));
    expect(key('ArrowUp', { altKey: true })).toMatchObject({ action: { index: 0 } });
    expect(key('ArrowDown', { shiftKey: true })).toMatchObject({ action: { size: 120 } });
    expect(key('ArrowLeft', { shiftKey: true })).toMatchObject({ action: { length: 580 } });
    expect(key('ArrowDown', {})).toBeNull();
  });

  it('leaves other keys and shortcuts alone', () => {
    expect(laneKey(event('a'), three(), title)).toBeNull();
    expect(laneKey(event('Delete', { metaKey: true }), three(), title)).toBeNull();
  });
});

describe('the pen', () => {
  it('takes the box between two corners, on the grid', () => {
    expect(penBox({ x: 305, y: 195 }, { x: 108, y: 92 })).toEqual({
      x: 100,
      y: 100,
      width: 200,
      height: 100
    });
  });

  it('knows a slip of the hand', () => {
    expect(tooSmall({ x: 0, y: 0, width: 80, height: 200 })).toBe(true);
    expect(tooSmall({ x: 0, y: 0, width: 100, height: 60 })).toBe(false);
  });

  it('shows the set and who joins it, or null over another set', () => {
    const document = chat([node('c', 900, 100)]);
    expect(penPreview(document, { x: 860, y: 0, width: 400, height: 300 }, sizeOf)).toMatchObject({
      joins: ['c']
    });
    expect(penPreview(document, { x: 500, y: 0, width: 300, height: 300 }, sizeOf)).toBeNull();
  });
});
