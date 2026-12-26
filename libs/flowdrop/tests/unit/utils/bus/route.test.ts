import { describe, expect, it } from 'vitest';
import type { BusPoint } from '$lib/types/index.js';
import { busRoutes, DRAW_BUDGET, routeBus, type BusEndpoint } from '$lib/utils/bus/route.js';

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

describe('drawing a bus with very many wires', () => {
  const crowd = (count: number): BusEndpoint[] =>
    Array.from({ length: count }, (_, i) => ({
      key: `k${i}`,
      nodeId: `n${i}`,
      port: [i % 2 ? 1200 : 0, (i >> 1) * 40],
      direction: i % 2 ? 'input' : 'output',
      lines: [`l${i >> 1}`]
    }));
  const short: BusPoint[] = [
    [600, 0],
    [600, 200]
  ];

  it('stops searching when the budget is spent, and still gives every wire a route', () => {
    const ends = crowd(600);
    const budget = { left: DRAW_BUDGET };
    const routes = routeBus(short, ends, [], budget);
    expect(budget.left).toBeLessThanOrEqual(0);
    expect(DRAW_BUDGET - budget.left).toBeLessThan(2 * DRAW_BUDGET);
    for (const { key, port } of ends) {
      const { points } = routes.get(key)!;
      expect(points[0]).toEqual(port);
      expect(points.flat().every(Number.isFinite)).toBe(true);
    }
    expect(routeBus(short, ends)).toEqual(routes);
  });

  it('leaves an ordinary bus as it was', () => {
    const ends = crowd(60);
    expect(routeBus(short, ends)).toEqual(busRoutes(short, ends)!.routes);
  });
});
