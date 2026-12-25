/**
 * Unit Test — tidying a whole canvas or a selection, and laying one out anew: what the sweep does
 * not see on its own (distance, loose cards, several groups, notes, a bus).
 */

import { describe, it, expect } from 'vitest';
import {
  arrangeGraph,
  DEFAULT_LAYOUT_OPTIONS as OPTIONS,
  fromWorkflow,
  measure,
  tidyGraph
} from '$lib/layout/index.js';
import type { LayoutCard, LayoutGraph } from '$lib/layout/index.js';
import { layoutCost, settle } from '$lib/layout/settle.js';
import { edgeBus, readBuses } from '$lib/utils/bus/read.js';
import { demoBusWorkflow } from '../../../src/mocks/data/busWorkflow.js';
import { demoCard, demoWire, rightToLeft } from './fixtures.js';

const at = (g: LayoutGraph, id: string): [number, number] => {
  const { x, y } = g.cards.find((c) => c.id === id)!;
  return [x, y];
};
const places = (g: LayoutGraph) => g.cards.map((c) => [c.id, c.x, c.y]);
const card = (id: string, x: number, y: number, inputs = ['in'], outputs = ['out']) =>
  demoCard({ id, x, y, inputs, outputs });
const note = (id: string, x: number, y: number): LayoutCard => ({
  ...card(id, x, y, [], []),
  kind: 'note'
});
const height = (g: LayoutGraph) => {
  const cards = g.cards.filter((c) => c.kind === 'card');
  return Math.max(...cards.map((c) => c.y + c.height)) - Math.min(...cards.map((c) => c.y));
};
const origin = { x: 100, y: 100 };

/** The demo workflow with its bus, in the geometry of the card contract. */
function demo(): LayoutGraph {
  const buses = readBuses(demoBusWorkflow);
  const graph = fromWorkflow(demoBusWorkflow.nodes, demoBusWorkflow.edges, {
    onBus: (e) => !!edgeBus(e, buses)
  });
  const [[x, top], [, bottom]] = buses.get('order')!.path;
  return { ...graph, bus: [{ x, y: top, width: 0, height: bottom - top }] };
}

describe('settle', () => {
  it('pulls a far card to its wires and keeps the order in the column', () => {
    const graph: LayoutGraph = {
      cards: [card('a', 0, 0), card('b', 360, 0), card('c', 360, 3000)],
      wires: [demoWire('a', 'out', 'b', 'in'), demoWire('a', 'out', 'c', 'in')]
    };
    const result = settle(graph, OPTIONS);
    expect(height(result)).toBe(120 + 40 + 120);
    expect(at(result, 'b')[1]).toBeLessThan(at(result, 'c')[1]);
    expect(layoutCost(result, OPTIONS)).toBeLessThan(layoutCost(graph, OPTIONS));
  });
});

describe('tidyGraph', () => {
  it('does not scatter the cards of the bus demo', () => {
    const start = demo();
    const result = tidyGraph(start, OPTIONS);
    expect(result.accepted).toBe(true);
    expect(result.after.straight).toBeGreaterThan(result.before.straight);
    expect(result.after).toMatchObject({ overlaps: 0, spacing: 0, backward: 0 });
    for (const [i, c] of result.graph.cards.entries()) {
      const was = start.cards[i];
      expect(Math.hypot(c.x - was.x, c.y - was.y), c.id).toBeLessThan(400);
    }
    expect(height(result.graph)).toBeLessThanOrEqual(height(start));
  });

  it('leaves loose cards where they are, but keeps them in their column', () => {
    const start = demo();
    const result = tidyGraph(start, OPTIONS).graph;
    for (const id of ['date_time.1', 'notes.1']) expect(at(result, id)).toEqual(at(start, id));
    const [column] = at(result, 'email_template_generator.1');
    expect(column).not.toBe(at(start, 'email_template_generator.1')[0]);
    for (const id of ['save_to_file.1', 'data_mapper.2']) {
      expect(at(result, id)).toEqual([column, at(start, id)[1]]);
    }
  });

  it('moves a loose card that lies on another no further than it has to', () => {
    const graph = { cards: [card('a', 0, 0), card('b', 20, 40)], wires: [] };
    const result = tidyGraph(graph, OPTIONS);
    expect(result.after).toMatchObject({ overlaps: 0, spacing: 0 });
    expect(at(result.graph, 'a')).toEqual([0, 0]);
    expect(at(result.graph, 'b')).toEqual([20, 160]);
  });

  it('tidies every connected group in its own place', () => {
    const left = rightToLeft();
    const far = {
      cards: left.cards.map((c) => ({ ...c, id: `${c.id}2`, x: c.x + 5000, y: c.y + 2000 })),
      wires: left.wires.map((w) => ({
        ...{ ...w, id: `${w.id}2`, source: `${w.source}2`, target: `${w.target}2` }
      }))
    };
    const both = { cards: [...left.cards, ...far.cards], wires: [...left.wires, ...far.wires] };
    const result = tidyGraph(both, OPTIONS).graph;
    for (const c of left.cards) {
      const [x, y] = at(result, c.id);
      expect(at(result, `${c.id}2`)).toEqual([x + 5000, y + 2000]);
    }
  });

  it('opens a lane for the bus and keeps every column on its side', () => {
    const { graph } = tidyGraph(demo(), OPTIONS);
    const [{ x }] = demo().bus!;
    for (const id of ['if_else.1', 'url_fetch.1', 'http_request.1']) {
      const c = graph.cards.find((one) => one.id === id)!;
      expect(c.x + c.width).toBeLessThanOrEqual(x - 60);
    }
    for (const id of ['data_mapper.1', 'email_template_generator.1', 'save_to_file.2']) {
      expect(at(graph, id)[0]).toBeGreaterThanOrEqual(x + 60);
    }
  });

  it('a note close to a card does not push the group away', () => {
    const start = rightToLeft();
    const beside = { ...start, cards: [...start.cards, note('n', -300, 100)] };
    expect(places(tidyGraph(beside, OPTIONS).graph).slice(0, -1)).toEqual(
      places(tidyGraph(start, OPTIONS).graph)
    );
  });

  it('changes nothing the second time', () => {
    for (const start of [demo(), rightToLeft()]) {
      const once = tidyGraph(start, OPTIONS).graph;
      const twice = tidyGraph(once, OPTIONS);
      expect(twice.accepted).toBe(false);
      expect(twice.graph).toBe(once);
    }
  });
});

describe('tidyGraph: a selection', () => {
  it('moves only the cards that are meant, and never onto the others', () => {
    const start = rightToLeft();
    const only = new Set(['parse', 'hook', 'check']);
    const result = tidyGraph(start, OPTIONS, only);
    expect(result.accepted).toBe(true);
    for (const c of start.cards) {
      if (!only.has(c.id)) expect(at(result.graph, c.id), c.id).toEqual([c.x, c.y]);
    }
    expect(result.graph.cards.every((c) => c.kind === 'card')).toBe(true);
    expect(measure(result.graph, OPTIONS)).toMatchObject({ overlaps: 0, spacing: 0 });
    expect(at(result.graph, 'hook')[0]).toBeLessThan(at(result.graph, 'parse')[0]);
    expect(at(result.graph, 'parse')[0]).toBeLessThan(at(result.graph, 'check')[0]);
  });

  it('lines up cards that no wire joins', () => {
    const start = {
      cards: [card('a', 3, 0), card('b', 40, 200), card('c', 18, 410), card('d', 900, 7)],
      wires: []
    };
    const { graph } = tidyGraph(start, OPTIONS, new Set(['a', 'b', 'c']));
    expect(places(graph)).toEqual([
      ['a', 20, 0],
      ['b', 20, 200],
      ['c', 20, 420],
      ['d', 900, 7]
    ]);
    expect(tidyGraph(graph, OPTIONS, new Set(['a', 'b', 'c'])).accepted).toBe(false);
  });
});

describe('arrangeGraph', () => {
  it('puts loose cards under the flow and the note back beside its card', () => {
    const { bus: _bus, ...graph } = demo();
    const result = arrangeGraph(graph, OPTIONS, origin).graph;
    const loose = ['date_time.1', 'save_to_file.1', 'data_mapper.2'];
    const flow = result.cards.filter((c) => c.kind === 'card' && !loose.includes(c.id));
    const bottom = Math.max(...flow.map((c) => c.y + c.height));
    for (const id of loose) expect(at(result, id)[1]).toBeGreaterThan(bottom);
    // It was left of "New order?".
    const start = result.cards.find((c) => c.id === 'if_else.1')!;
    const aside = result.cards.find((c) => c.id === 'notes.1')!;
    expect(aside.x + aside.width).toBeLessThanOrEqual(start.x);
    expect(start.x - aside.x - aside.width).toBeLessThan(200);
  });

  it('is no taller than its tallest column needs, and flows left to right', () => {
    const result = arrangeGraph(rightToLeft(), OPTIONS, origin).graph;
    expect(measure(result, OPTIONS)).toMatchObject({ overlaps: 0, spacing: 0, backward: 0 });
    expect(height(result)).toBeLessThanOrEqual(height(rightToLeft()));
  });

  it('does not depend on where the cards were', () => {
    const start = rightToLeft();
    const mixed = {
      ...start,
      cards: start.cards.map((c, i) => ({ ...c, x: (i * 977) % 2000, y: (i * 331) % 900 }))
    };
    expect(places(arrangeGraph(mixed, OPTIONS, origin).graph)).toEqual(
      places(arrangeGraph(start, OPTIONS, origin).graph)
    );
  });

  it('leaves nothing for Tidy up', () => {
    const { bus: _bus, ...graph } = demo();
    for (const start of [graph, rightToLeft()]) {
      const { graph: arranged } = arrangeGraph(start, OPTIONS, origin);
      expect(places(tidyGraph(arranged, OPTIONS).graph)).toEqual(places(arranged));
    }
  });

  it('keeps separate groups apart, below each other', () => {
    const cards = ['a', 'b', 'c', 'd'].map((id) => card(id, 0, 0));
    const wires = [demoWire('a', 'out', 'b', 'in'), demoWire('c', 'out', 'd', 'in')];
    const { graph } = arrangeGraph({ cards, wires }, OPTIONS, origin);
    expect(places(graph)).toEqual([
      ['a', 100, 100],
      ['b', 460, 100],
      ['c', 100, 300],
      ['d', 460, 300]
    ]);
  });
});
