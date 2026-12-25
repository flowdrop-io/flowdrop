import { describe, it, expect } from 'vitest';
import {
  arrowStep,
  cyclePart,
  reshapeParts,
  stepShape,
  viewShift
} from '$lib/utils/bus/keyboard.js';
import type { BusShape } from '$lib/utils/bus/gesture.js';

/** Right, then down. */
const shape: BusShape = {
  path: [
    [0, 0],
    [200, 0],
    [200, 100]
  ],
  pins: []
};

describe('reshape parts', () => {
  const parts = reshapeParts(shape.path, ['wire']);

  it('go first end, pieces, last end, wires, and round', () => {
    expect(parts).toEqual([
      { kind: 'end', end: 0 },
      { kind: 'piece', index: 0 },
      { kind: 'piece', index: 1 },
      { kind: 'end', end: 1 },
      { kind: 'wire', for: 'wire' }
    ]);
    expect(cyclePart(parts, parts[4], 1)).toEqual(parts[0]);
    expect(cyclePart(parts, parts[0], -1)).toEqual(parts[4]);
  });

  it('list a port once, however many wires it has, so Tab gets past it', () => {
    const shared = reshapeParts(shape.path, ['wire', 'wire', 'cable']);
    const seen = [shared[0]];
    for (let i = 1; i < shared.length; i++) seen.push(cyclePart(shared, seen[i - 1], 1));
    expect(seen.filter((part) => part.kind === 'wire').map((part) => part.for)).toEqual([
      'wire',
      'cable'
    ]);
    expect(cyclePart(shared, seen[seen.length - 1], 1)).toEqual(shared[0]);
  });

  it('take arrows as grid steps, five with Shift', () => {
    expect(arrowStep('ArrowUp', false)).toEqual([0, -1]);
    expect(arrowStep('ArrowLeft', true)).toEqual([-5, 0]);
    expect(arrowStep('a', false)).toBeNull();
  });

  it('lengthen an end and move a piece sideways only', () => {
    const longer = stepShape(shape, { kind: 'end', end: 1 }, [0, 5]);
    expect(longer.shape.path.at(-1)).toEqual([200, 150]);
    const moved = stepShape(shape, { kind: 'piece', index: 0 }, [0, -1]);
    expect(moved.shape.path[0]).toEqual([0, -10]);
    expect(stepShape(shape, { kind: 'piece', index: 0 }, [1, 0]).shape).toBe(shape);
  });

  it('keep a piece index inside a path that lost a corner', () => {
    const joined = stepShape(shape, { kind: 'piece', index: 1 }, [-20, 0]);
    expect(joined.part).toEqual({ kind: 'piece', index: 0 });
    // Too short to keep: nothing changes.
    expect(joined.shape.path.length).toBeGreaterThanOrEqual(2);
  });

  it('slide a wire point along the path from where it meets the bus', () => {
    const wire = { kind: 'wire', for: 'wire' } as const;
    const pinned = stepShape(shape, wire, [5, 0], [100, 0]).shape;
    expect(pinned.pins).toEqual([{ for: 'wire', at: [150, 0] }]);
    expect(stepShape(pinned, wire, [5, 0]).shape.pins).toEqual([{ for: 'wire', at: [200, 0] }]);
    // Off the path: the point stays where it is.
    expect(stepShape(pinned, wire, [0, 5]).shape.pins).toEqual(pinned.pins);
    expect(stepShape(shape, wire, [5, 0]).shape).toBe(shape);
  });
});

describe('viewShift', () => {
  const canvas = { width: 800, height: 600 };

  it('leaves a spot well inside alone', () => {
    expect(viewShift({ x: 400, y: 300 }, canvas)).toEqual({ x: 0, y: 0 });
  });

  it('brings a spot outside back in by the margin', () => {
    expect(viewShift({ x: 900, y: -20 }, canvas)).toEqual({ x: -180, y: 100 });
  });

  it('centres on a canvas smaller than twice the margin', () => {
    expect(viewShift({ x: 0, y: 0 }, { width: 100, height: 100 })).toEqual({ x: 50, y: 50 });
  });
});
