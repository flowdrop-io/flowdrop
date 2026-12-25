import { describe, expect, it } from 'vitest';
import { routeBus } from '$lib/utils/bus/route.js';

describe('routeBus', () => {
  it('keeps a wire that turns back clear of its own card', () => {
    // An output on the right of a card, the bus on its left.
    const card = { nodeId: 'a', x: 100, y: 0, width: 200, height: 80 };
    const route = routeBus(
      [
        [0, -200],
        [0, 300]
      ],
      [{ key: 'out', nodeId: 'a', port: [300, 60], direction: 'output' }],
      [card]
    ).get('out')!;
    expect(Math.abs(route.at[1] - 40) - 40).toBeGreaterThanOrEqual(8);
  });
});
