/**
 * Finding a path for a bus: the paths ordinary workflows get stay the same, and a big one stays
 * inside a budget of work, counted and never timed.
 */
import { describe, expect, it } from 'vitest';
import { autoBusPath, BUS_BUDGET } from '$lib/utils/bus/autoPath.js';
import { busRoutes, type BusEndpoint, type BusObstacle } from '$lib/utils/bus/route.js';
import type { BusPoint } from '$lib/types/index.js';

/** Cards in columns of six, each with two outputs and two inputs on the bus. */
function sample(count: number, seed: number): { ends: BusEndpoint[]; cards: BusObstacle[] } {
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const cards = Array.from({ length: count }, (_, i) => ({
    nodeId: `n${i}`,
    x: Math.floor(i / 6) * 420,
    y: (i % 6) * 260 + Math.floor(random() * 5) * 20,
    width: 280,
    height: 160
  }));
  const ends = cards.flatMap(({ nodeId, x, y, width }, i): BusEndpoint[] => {
    const line = (n: number) => [`n${n}-${random() < 0.5 ? 'x' : 'y'}`];
    const from = Math.floor(random() * i);
    return [
      ...['x', 'y'].map((port, k) => ({
        key: `${nodeId}-${port}`,
        nodeId,
        port: [x + width, y + 80 + k * 40] as BusPoint,
        direction: 'output' as const,
        lines: [`${nodeId}-${port}`]
      })),
      ...(i
        ? ['a', 'b'].map((port, k) => ({
            key: `${nodeId}-${port}`,
            nodeId,
            port: [x, y + 80 + k * 40] as BusPoint,
            direction: 'input' as const,
            lines: line(from),
            ...(random() < 0.1 && { cable: true })
          }))
        : [])
    ];
  });
  return { ends, cards };
}

const square = (path: readonly BusPoint[]) =>
  path.length > 1 && path.slice(1).every(([x, y], i) => (x === path[i][0]) !== (y === path[i][1]));

describe('the path of a bus', () => {
  it('is the one it always was for workflows of ordinary size', () => {
    const found = [4, 8, 12, 18, 24, 30].map((count, i) => {
      const { ends, cards } = sample(count, i + 1);
      const path = autoBusPath(ends, cards)!;
      return [path.join(' '), Math.round(busRoutes(path, ends, cards)!.cost)];
    });
    expect(found).toMatchInlineSnapshot(`
      [
        [
          "-60,310 -60,1080 340,1080 340,50",
          840,
        ],
        [
          "-60,310 -60,1540 350,1540 350,50",
          4082,
        ],
        [
          "350,50 350,1580 760,1580 760,90",
          8305,
        ],
        [
          "350,50 350,1580 770,1580 770,50",
          16386,
        ],
        [
          "350,50 350,1600 1190,1600 1190,110",
          28559,
        ],
        [
          "350,50 350,1600 1610,1600 1610,70",
          42917,
        ],
      ]
    `);
  });

  it('keeps off the bus that is there already, as it always did', () => {
    const { ends, cards } = sample(12, 3);
    const first = autoBusPath(ends.slice(0, 20), cards)!;
    expect(autoBusPath(ends.slice(20), cards, [first])!.join(' ')).toMatchInlineSnapshot(
      `"350,70 350,1580 760,1580 760,90"`
    );
  });

  it('takes a small part of the budget in a workflow of ordinary size', () => {
    const { ends, cards } = sample(30, 6);
    const budget = { left: BUS_BUDGET };
    autoBusPath(ends, cards, [], budget);
    expect(BUS_BUDGET - budget.left).toBeGreaterThan(0);
    expect(BUS_BUDGET - budget.left).toBeLessThan(BUS_BUDGET / 4);
  });

  it('is square and the same each time when the budget runs out, however early', () => {
    const { ends, cards } = sample(30, 6);
    for (const limit of [0, 1_000, 500_000, 2_000_000]) {
      const run = () => {
        const budget = { left: limit };
        return { path: autoBusPath(ends, cards, [], budget)!, left: budget.left };
      };
      const once = run();
      expect(once.left, `${limit}`).toBeLessThanOrEqual(0);
      expect(square(once.path), `${limit}: ${once.path.join(' ')}`).toBe(true);
      expect(run(), `${limit}`).toEqual(once);
    }
  });

  it('stops soon after the budget is spent with hundreds of cards', () => {
    const { ends, cards } = sample(300, 1);
    const limit = 2_000_000;
    const budget = { left: limit };
    expect(square(autoBusPath(ends, cards, [], budget)!)).toBe(true);
    expect(budget.left).toBeLessThanOrEqual(0);
    // It is looked at after each wire.
    expect(limit - budget.left).toBeLessThan(2 * limit);
  });
});
