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

  it('looks at the cards only for a route that could still be the shortest', () => {
    let reads = 0;
    const cards = Array.from({ length: 50 }, (_, i) => ({
      nodeId: `c${i}`,
      get x() {
        reads++;
        return 2000 + i * 300;
      },
      y: 2000,
      width: 200,
      height: 80
    }));
    routeBus(
      [
        [0, 0],
        [400, 0],
        [400, 400]
      ],
      [{ key: 'out', nodeId: 'c0', port: [100, 100], direction: 'output' }],
      cards
    );
    // Two pieces of 17 candidates each would read every card 34 times.
    expect(reads).toBeLessThan(cards.length * 10);
  });
});
