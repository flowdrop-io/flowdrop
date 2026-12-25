import { describe, expect, it } from 'vitest';
import { addBusLine, plugBus, takeBusLine } from '$lib/utils/bus/edits.js';
import {
  busLines,
  busNear,
  lineTakers,
  lineWires,
  plugOffers,
  plugReport
} from '$lib/utils/bus/offers.js';
import { edge, node, workflow } from './fixtures.js';

const nodes = () => [
  node('read', { outputs: ['title', ['tags', 'array']] }),
  node('sum', { inputs: ['content'], outputs: ['summary'] }),
  node('mail', { inputs: ['subject'] }),
  node('merge', {
    outputs: ['merged'],
    dynamic: true,
    extensions: { bus: { config: { output_mode: 'object' } } }
  })
];

/** A bus with title, tags and the summary, which comes after the merge node. */
const start = () =>
  workflow(nodes(), [edge('merge', 'merged', 'sum', 'content')], {
    bus: {
      label: 'Bus',
      path: [
        [0, 0],
        [0, 100]
      ],
      lines: {
        title: { from: 'read-output-title' },
        tags: { from: 'read-output-tags' },
        summary: { from: 'sum-output-summary' },
        gone: { from: 'nobody-output-x' }
      }
    }
  });

const plugged = () => plugBus(start(), { busId: 'bus', nodeId: 'merge' });

describe('busLines', () => {
  it('lists the lines whose source is there, with its data type', () => {
    expect(busLines(start(), 'bus').map((item) => [item.line, item.dataType])).toEqual([
      ['title', 'string'],
      ['tags', 'array'],
      ['summary', 'string']
    ]);
    expect(busLines(start(), 'other')).toEqual([]);
  });
});

describe('plugOffers', () => {
  it('splits the cable from the rest and says which would loop', () => {
    const { taken, others } = plugOffers(plugged(), 'bus', 'merge');
    expect(taken.map((item) => item.line)).toEqual(['title', 'tags']);
    expect(others.map((item) => [item.line, item.loops])).toEqual([['summary', true]]);
  });
});

describe('a line named like the loopback input', () => {
  it('says it loops, and plugging leaves it out', () => {
    let document = start();
    document.nodes[1].data.metadata.outputs.push({
      id: 'loop_back',
      name: 'loop_back',
      type: 'output',
      dataType: 'string'
    });
    document.edges = [edge('merge', 'merged', 'sum', 'content')];
    document = addBusLine(document, { busId: 'bus', nodeId: 'sum', portId: 'loop_back' });
    const { others } = plugOffers(document, 'bus', 'merge');
    expect(others.find((item) => item.line === 'loop_back')!.loops).toBe(true);
    const next = plugBus(document, { busId: 'bus', nodeId: 'merge' });
    expect(next.edges.filter((e) => e.target === 'merge').map((e) => e.sourceHandle)).not.toContain(
      'sum-output-loop_back'
    );
  });
});

describe('lineTakers', () => {
  it('names each taker of a line once, and none for a line nobody takes', () => {
    const taken = takeBusLine(plugged(), {
      busId: 'bus',
      line: 'title',
      nodeId: 'mail',
      portId: 'subject'
    });
    const takers = lineTakers(taken, 'bus');
    expect(takers.get('title')?.map((item) => item.id)).toEqual(['merge', 'mail']);
    expect(takers.get('summary')).toEqual([]);
  });
});

describe('plugReport', () => {
  it('counts the cable, the loops left out and the config the plug set', () => {
    expect(plugReport(start(), plugged(), 'bus', 'merge')).toEqual({
      plugged: 2,
      loops: ['summary'],
      config: [{ label: 'output_mode', value: 'object' }]
    });
  });

  it('reports no config that was already so', () => {
    const before = start();
    before.nodes[3].data.config = { output_mode: 'object' };
    const after = plugBus(before, { busId: 'bus', nodeId: 'merge' });
    expect(plugReport(before, after, 'bus', 'merge').config).toEqual([]);
  });
});

describe('busNear', () => {
  it('finds the bus within reach, with the spot on it', () => {
    expect(busNear(start(), [20, 50], 26)).toEqual({ busId: 'bus', at: [0, 50] });
    expect(busNear(start(), [30, 50], 26)).toBeNull();
  });
});

describe('lineWires', () => {
  it('looks through the cards a few times, however many wires the bus has', () => {
    const takers = Array.from({ length: 100 }, (_, i) => node(`m${i}`, { inputs: ['in'] }));
    const buses = start().metadata.buses!;
    buses.bus.lines!.title.to = takers.map((taker) => `${taker.id}-input-in`);
    const document = workflow(
      [...nodes(), ...takers],
      takers.map((taker) => edge('read', 'title', taker.id, 'in')),
      buses
    );
    let reads = 0;
    const cards = new Proxy(document.nodes, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      }
    });
    const [title] = lineWires({ ...document, nodes: cards }, 'bus');
    expect(title.targets).toHaveLength(100);
    // Once for the map and once for each of the four lines' sources.
    expect(reads).toBeLessThan(cards.length * 8);
  });
});
