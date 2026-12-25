import { describe, expect, it } from 'vitest';
import type { BusPoint } from '$lib/types/index.js';
import { busDrag, type BusShape } from '$lib/utils/bus/gesture.js';

const L: BusPoint[] = [
  [0, 0],
  [0, 200],
  [300, 200]
];
const shape: BusShape = { path: L, pins: [{ for: 'a', at: [0, 100] }] };

describe('busDrag', () => {
  it('lengthens an end along its piece', () => {
    const drag = busDrag(shape, { kind: 'end', end: 1 }, [305, 203]);
    expect(drag([405, 203]).path).toEqual([
      [0, 0],
      [0, 200],
      [400, 200]
    ]);
  });

  it('turns a corner when the end leaves its line, and keeps the first end first', () => {
    const drag = busDrag(shape, { kind: 'end', end: 0 }, [0, 0]);
    drag([0, -50]);
    expect(drag([-100, -50]).path).toEqual([
      [-100, -50],
      [0, -50],
      [0, 200],
      [300, 200]
    ]);
  });

  it('gives back the shape it started with for a path too short to keep', () => {
    const short: BusShape = {
      path: [
        [0, 0],
        [100, 0]
      ],
      pins: []
    };
    const drag = busDrag(short, { kind: 'end', end: 1 }, [100, 0]);
    expect(drag([20, 0])).toBe(short);
  });

  it('moves a straight piece sideways and its neighbours follow', () => {
    const drag = busDrag(shape, { kind: 'piece', index: 0 }, [4, 100]);
    expect(drag([64, 140]).path).toEqual([
      [60, 0],
      [60, 200],
      [300, 200]
    ]);
    expect(drag([4, 100]).path).toEqual(L);
  });

  it('pins a wire on the path, keeping what else the pin holds', () => {
    const kept = { for: 'a', at: [0, 100] as BusPoint, note: 'x' };
    const drag = busDrag({ path: L, pins: [kept] }, { kind: 'pin', for: 'a' }, [0, 100]);
    expect(drag([37, 163]).pins).toEqual([{ for: 'a', at: [0, 160], note: 'x' }]);
    const added = busDrag(shape, { kind: 'pin', for: 'b' }, [0, 0]);
    expect(added([152, 190]).pins).toEqual([
      { for: 'a', at: [0, 100] },
      { for: 'b', at: [150, 200] }
    ]);
  });
});
