import { describe, it, expect, vi } from 'vitest';
import { cardSizes } from '$lib/utils/swimlanes/sizes.js';
import { node } from './fixtures.js';

describe('cardSizes', () => {
  it('takes the measured size, else the one node layout assumes', () => {
    const nodes = [node('a', 0, 0), node('b', 0, 0)];
    const sizeOf = cardSizes(nodes, {
      measured: (id) =>
        id === 'a' ? { width: 111, height: 77, inputs: [], outputs: [] } : undefined
    });
    expect(sizeOf('a')).toEqual({ width: 111, height: 77 });
    expect(sizeOf('b').width).toBeGreaterThan(0);
    expect(sizeOf('b').height).toBeGreaterThan(0);
    expect(sizeOf('gone')).toEqual({ width: 0, height: 0 });
  });

  it('measures only the cards it is asked for, each once', () => {
    const nodes = Array.from({ length: 50 }, (_, i) => node(`n${i}`, 0, 0));
    const measured = vi.fn(() => ({ width: 111, height: 77, inputs: [], outputs: [] }));
    const sizeOf = cardSizes(nodes, { measured });
    expect(measured).not.toHaveBeenCalled();
    sizeOf('n3');
    sizeOf('n3');
    expect(measured.mock.calls).toEqual([['n3']]);
  });
});
