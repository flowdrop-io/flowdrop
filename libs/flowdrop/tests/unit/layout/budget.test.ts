/**
 * Unit Test — a layout stays inside its budget of work, counted and never timed, and a candidate
 * move judged by what it changes is judged as a whole measure would.
 */

import { describe, it, expect } from 'vitest';
import {
  arrangeGraph,
  DEFAULT_LAYOUT_OPTIONS as OPTIONS,
  measure,
  score,
  tidyGraph
} from '$lib/layout/index.js';
import type { LayoutCard, LayoutGraph, LayoutWire } from '$lib/layout/index.js';
import { measureMove, scoreMove } from '$lib/layout/measure.js';
import { ARRANGE_BUDGET, TIDY_BUDGET } from '$lib/layout/types.js';
import { demoCard, demoWire } from './fixtures.js';

/** The same numbers on every run. */
function random(seed: number): () => number {
  return () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
}

/** `flows` tangled flows of `size` cards, thrown anywhere; `loops` of them lead back. */
function tangle(flows: number, size: number, { seed = 1, loops = 0 } = {}): LayoutGraph {
  const rnd = random(seed);
  const cards: LayoutCard[] = [];
  const wires: LayoutWire[] = [];
  for (let f = 0; f < flows; f++) {
    for (let i = 0; i < size; i++) {
      const id = `c${f}-${i}`;
      cards.push(
        demoCard({
          id,
          x: Math.round(rnd() * 150) * 20,
          y: Math.round(rnd() * 150) * 20,
          inputs: ['a', 'b', 'back'],
          outputs: ['x', 'y']
        })
      );
      for (const port of ['a', 'b']) {
        if (i === 0 || (port === 'b' && rnd() > 0.5)) continue;
        const from = i - 1 - Math.floor(rnd() * Math.min(i, 8));
        wires.push(demoWire(`c${f}-${from}`, rnd() < 0.5 ? 'x' : 'y', id, port));
      }
      if (i > 1 && rnd() < loops) {
        wires.push(demoWire(id, 'x', `c${f}-${Math.floor(rnd() * i)}`, 'back', true));
      }
    }
  }
  return { cards, wires };
}

/** What one primitive can cost at most, after which the budget is looked at again. */
const onePrimitive = (graph: LayoutGraph) => 100 * (graph.cards.length + graph.wires.length);

const places = (graph: LayoutGraph) =>
  graph.cards.map((c) => [c.id, c.x, c.y, ...c.outputs.map((h) => h.portId)]);

const origin = { x: 100, y: 100 };

describe('the budget of a layout', () => {
  it.each([
    ['one flow', tangle(1, 100), 100_000],
    ['five flows', tangle(5, 40), 100_000],
    ['the default', tangle(5, 110), ARRANGE_BUDGET]
  ])('bounds what arranging counts: %s', (_, graph, limit) => {
    const budget = { left: limit };
    const result = arrangeGraph(graph, { ...OPTIONS, budget }, origin);

    expect(limit - budget.left).toBeGreaterThan(0);
    expect(limit - budget.left).toBeLessThanOrEqual(limit + onePrimitive(graph));
    const after = measure(result.graph, OPTIONS);
    expect(after.overlaps).toBe(0);
  });

  it('is one for all flows of a canvas', () => {
    const graph = tangle(6, 60);
    const used = (limit: number) => {
      const budget = { left: limit };
      arrangeGraph(graph, { ...OPTIONS, budget }, origin);
      return limit - budget.left;
    };
    const limit = 100_000;

    // There is far more to do than one budget pays for, and one budget is all that is spent.
    expect(used(1e12)).toBeGreaterThan(3 * limit);
    expect(used(limit)).toBeLessThanOrEqual(limit + onePrimitive(graph));
  });

  it('still gets every card off the others when a Tidy up has nothing left', () => {
    const graph = tangle(2, 30);
    expect(measure(graph, OPTIONS).overlaps).toBeGreaterThan(0);

    const result = tidyGraph(graph, { ...OPTIONS, budget: { left: 0 } });

    expect(measure(result.graph, OPTIONS).overlaps).toBe(0);
  });

  it('and off the return lanes', () => {
    const graph = tangle(1, 50, { seed: 5, loops: 0.15 });

    const result = tidyGraph(graph, { ...OPTIONS, budget: { left: 0 } });

    const after = measure(result.graph, OPTIONS);
    expect([after.overlaps, after.spacing]).toEqual([0, 0]);
  });

  it('cuts a Tidy up short, and gives the same layout twice', () => {
    const graph = tangle(1, 60);
    const run = (left: number) => {
      const budget = { left };
      const result = tidyGraph(graph, { ...OPTIONS, budget });
      return { places: places(result.graph), used: left - budget.left };
    };
    const short = run(100_000);

    expect(run(100_000)).toEqual(short);
    expect(short.used).toBeLessThan(run(TIDY_BUDGET).used);
  });

  it('gives the same arrangement twice when it runs out', () => {
    const graph = tangle(3, 110);
    const run = () => places(arrangeGraph(graph, OPTIONS, origin).graph);

    expect(run()).toEqual(run());
  });
});

describe('a move judged by what it changes', () => {
  it.each([
    ['wires', 0],
    ['return lanes', 0.2]
  ])('is judged as a whole measure would judge it: %s', (_, loops) => {
    const rnd = random(7);
    let graph = tangle(2, 12, { seed: 3, loops });
    // Close together, so that moves make and undo conflicts.
    graph = {
      ...graph,
      cards: graph.cards.map((c) => ({ ...c, x: c.x % 1200, y: c.y % 900 }))
    };
    let base = measure(graph, OPTIONS);
    for (let i = 0; i < 150; i++) {
      const card = graph.cards[Math.floor(rnd() * graph.cards.length)];
      const moved = {
        ...card,
        x: card.x + Math.round(rnd() * 20 - 10) * 20,
        y: card.y + Math.round(rnd() * 20 - 10) * 20
      };
      const next = { ...graph, cards: graph.cards.map((c) => (c === card ? moved : c)) };
      const whole = measure(next, OPTIONS);

      expect(scoreMove(base, next, card.id, OPTIONS)).toEqual(score(whole));
      const one = measureMove(base, next, card.id, OPTIONS);
      expect(one).toEqual(whole);
      // Some moves are kept, so the next ones start from a measure made this way.
      if (i % 3 === 0) [graph, base] = [next, one];
    }
  });
});
