import { describe, expect, it } from 'vitest';
import {
  addBusLine,
  plugBus,
  removeBusLine,
  reshapeBus,
  takeBusLine,
  unplugBus
} from '$lib/utils/bus/edits.js';
import { reconcileBuses } from '$lib/utils/bus/reconcile.js';
import { busAttachments, readBuses } from '$lib/utils/bus/read.js';
import type { Workflow } from '$lib/types/index.js';
import { drawnOn, withBus, workflow, port } from './fixtures.js';

const bus = (document: Workflow) => readBuses(document).get('bus')!;
const without = (document: Workflow, id: string): Workflow => ({
  ...document,
  nodes: document.nodes.filter((n) => n.id !== id),
  edges: document.edges.filter((e) => e.source !== id && e.target !== id)
});
const full = () =>
  reshapeBus(
    takeBusLine(plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' }), {
      busId: 'bus',
      line: 'author',
      nodeId: 'email.1',
      portId: 'to'
    }),
    {
      busId: 'bus',
      pins: [
        { for: 'user.1-output-author', at: [290, 100] },
        { for: 'email.1-input-to', at: [290, 200] },
        { for: 'merge.1', at: [290, 300] }
      ]
    }
  );

/** The result must leave the graph alone and be settled. */
function reconciled(document: Workflow): Workflow {
  const result = reconcileBuses(document);
  expect(result.nodes).toBe(document.nodes);
  expect(result.edges).toBe(document.edges);
  expect(reconcileBuses(result)).toBe(result);
  return result;
}

describe('reconcileBuses', () => {
  it('returns the same workflow when nothing is gone', () => {
    const document = full();
    expect(reconcileBuses(document)).toBe(document);
  });

  it.each([
    ['no metadata', undefined],
    ['only the type id, as a backend sends a node type it cannot resolve', { node_type_id: 'x' }]
  ])('keeps the lines of a node of unknown type: %s', (_name, metadata) => {
    const document = full();
    document.nodes[0].data.metadata = metadata as never;
    expect(reconcileBuses(document)).toBe(document);
  });

  it.each([undefined, [], null, 'junk', { bus: { path: 'junk', lines: { a: 'x' } } }])(
    'leaves %j as it is',
    (buses) => {
      const document = workflow([], [], buses);
      expect(reconcileBuses(document)).toBe(document);
    }
  );

  it('drops the lines and pins of a deleted source', () => {
    const next = reconciled(without(full(), 'user.1'));
    expect(Object.keys(bus(next).lines)).toEqual(['title', 'body']);
    expect(bus(next).pins.map((p) => p.for)).toEqual(['merge.1']);
  });

  it('drops the line of a port that is gone, but not of an unknown node', () => {
    const document = full();
    const read = document.nodes[0];
    const trimmed = {
      ...read,
      data: {
        ...read.data,
        metadata: {
          ...read.data.metadata,
          outputs: read.data.metadata.outputs.filter((p) => p.id !== 'title')
        }
      }
    };
    const next = reconciled({ ...document, nodes: [trimmed, ...document.nodes.slice(1)] });
    expect(Object.keys(bus(next).lines)).toEqual(['body', 'author']);

    const unknown = { ...read, data: { label: 'read', config: {} } } as unknown as typeof read;
    const kept = { ...document, nodes: [unknown, ...document.nodes.slice(1)] };
    expect(reconcileBuses(kept)).toBe(kept);
  });

  const withOutputs = (document: Workflow, keep: (id: string) => boolean): Workflow => ({
    ...document,
    nodes: document.nodes.map((n) => ({
      ...n,
      data: {
        ...n.data,
        metadata: { ...n.data.metadata, outputs: n.data.metadata.outputs.filter((p) => keep(p.id)) }
      }
    }))
  });

  it('keeps every line, tap and plug of nodes that arrive with empty port lists', () => {
    const document = full();
    const unresolved = {
      ...document,
      nodes: document.nodes.map((n) => ({
        ...n,
        data: { ...n.data, metadata: { ...n.data.metadata, inputs: [], outputs: [] } }
      }))
    };
    expect(reconcileBuses(unresolved, null)).toBe(unresolved);
    const unwired = reconcileBuses({ ...unresolved, edges: [] }, null);
    expect(Object.keys(bus(unwired).lines)).toEqual(['title', 'body', 'author']);
  });

  it('drops the lines of ports a change took away, down to none', () => {
    const document = { ...full(), edges: [] };
    const none = withOutputs(document, () => false);
    expect(reconcileBuses(none, document).metadata.buses!.bus).not.toHaveProperty('lines');
  });

  it('keeps a wired line of an unlisted port when loading, not when the port is taken away', () => {
    const document = full();
    const trimmed = withOutputs(document, (id) => id !== 'title');
    expect(reconcileBuses(trimmed, null)).toBe(trimmed);
    // Already unlisted before the change: the change did not take it away.
    expect(reconcileBuses(trimmed, trimmed)).toBe(trimmed);
    expect(Object.keys(bus(reconcileBuses(trimmed, document)).lines)).toEqual(['body', 'author']);
    // Without a wire the line has nothing to hold on to.
    const unwired = { ...trimmed, edges: [] };
    expect(Object.keys(bus(reconcileBuses(unwired, null)).lines)).toEqual(['body', 'author']);
  });

  it('keeps a loaded line of an unlisted port through later bus edits', () => {
    const trimmed = withOutputs(full(), (id) => id !== 'title');
    const next = reshapeBus(trimmed, { busId: 'bus', pins: [] });
    const unplugged = unplugBus(next, { busId: 'bus', nodeId: 'merge.1' });
    expect(Object.keys(bus(unplugged).lines)).toContain('title');
  });

  it('drops a plug that receives nothing, and its pin', () => {
    const document = full();
    const next = reconciled({
      ...document,
      edges: document.edges.filter((e) => e.target !== 'merge.1')
    });
    expect(next.metadata.buses!.bus).not.toHaveProperty('plugs');
    expect(bus(next).pins.map((p) => p.for)).toEqual(['user.1-output-author', 'email.1-input-to']);
  });

  it('drops the plug of a deleted node', () => {
    const next = reconciled(without(full(), 'merge.1'));
    expect(bus(next).plugs).toEqual([]);
  });

  it('drops the pin of a tap that is gone', () => {
    const document = full();
    const next = reconciled({
      ...document,
      edges: document.edges.filter((e) => e.target !== 'email.1')
    });
    expect(bus(next).lines.author.to).toEqual([]);
    expect(next.metadata.buses!.bus.lines!.author).not.toHaveProperty('to');
    expect(bus(next).pins.map((p) => p.for)).toEqual(['user.1-output-author', 'merge.1']);
  });

  it('holds over many random edits', () => {
    let seed = 1;
    const random = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const pick = <T>(list: readonly T[]): T => list[random(list.length)];
    const nodeIds = ['read.1', 'user.1', 'merge.1', 'email.1', 'sum.1'];
    const lines = ['title', 'body', 'author', 'summary', 'nope'];
    const outputs: [string, string][] = [
      ['read.1', 'title'],
      ['read.1', 'a-input-b-output-c'],
      ['user.1', 'author'],
      ['sum.1', 'summary']
    ];
    let changes = 0;

    for (let run = 0; run < 60; run++) {
      let document = withBus();
      for (let step = 0; step < 60; step++) {
        const target = pick([
          ['email.1', 'to'],
          ['email.1', 'subject'],
          ['sum.1', 'content']
        ]);
        const edits: (() => Workflow)[] = [
          () => {
            const [nodeId, portId] = pick(outputs);
            return addBusLine(document, { busId: 'bus', nodeId, portId });
          },
          () =>
            takeBusLine(document, {
              busId: 'bus',
              line: pick(lines),
              nodeId: target[0],
              portId: target[1]
            }),
          () => plugBus(document, { busId: 'bus', nodeId: 'merge.1' }),
          () => unplugBus(document, { busId: 'bus', nodeId: 'merge.1', lines: [pick(lines)] }),
          () => removeBusLine(document, { busId: 'bus', line: pick(lines) }),
          () => {
            const attached = busAttachments(document, 'bus', bus(document));
            return attached.length
              ? reshapeBus(document, {
                  busId: 'bus',
                  pins: [...bus(document).pins, { for: pick(attached).for, at: [290, 50] }]
                })
              : document;
          },
          // Edits that know nothing about buses.
          () => ({ ...document, edges: document.edges.filter(() => random(4) > 0) }),
          () => (random(4) === 0 ? without(document, pick(nodeIds)) : document),
          () => ({
            ...document,
            edges: document.edges.map((e) =>
              random(3) === 0 ? { ...e, targetHandle: `${e.target}-input-moved` } : e
            )
          }),
          () => {
            // Another editor lists wires that may not be there.
            const next = structuredClone(document);
            const line = Object.values(next.metadata.buses!.bus.lines ?? {})[0];
            if (line) line.to = [...(line.to ?? []), 'email.1-input-to', 'nobody-input-x'];
            return next;
          }
        ];
        document = pick(edits)();
        const next = reconciled(document);
        if (next !== document) changes++;
        document = next;

        const ids = new Set(document.nodes.map((n) => n.id));
        const state = bus(document);
        for (const { from } of Object.values(state.lines)) {
          expect(ids.has(from.split('-output-')[0])).toBe(true);
        }
        for (const plug of state.plugs) expect(ids.has(plug.node)).toBe(true);
        // What the bus lists and what is drawn on it are the same wires.
        const listed = [
          ...Object.values(state.lines).flatMap((line) => line.to.map((to) => [line.from, to])),
          ...state.plugs.flatMap((plug) =>
            Object.entries(plug.inputs).map(([line, to]) => [state.lines[line].from, to])
          )
        ].map(String);
        const shown = document.edges
          .filter((e) => drawnOn(document, e))
          .map((e) => String([e.sourceHandle, e.targetHandle]));
        expect(new Set(shown)).toEqual(new Set(listed));
        const attached = new Set(busAttachments(document, 'bus', state).map((a) => a.for));
        for (const pin of state.pins) expect(attached.has(pin.for)).toBe(true);
      }
    }
    expect(changes).toBeGreaterThan(50);
  });
});

it('drops the plug of a node that only takes the bus through a static input', () => {
  const start = withBus();
  start.nodes[2].data.metadata.inputs.push(port('context', 'input'));
  const plugged = takeBusLine(plugBus(start, { busId: 'bus', nodeId: 'merge.1' }), {
    busId: 'bus',
    line: 'title',
    nodeId: 'merge.1',
    portId: 'context'
  });
  expect(reconcileBuses(plugged)).toBe(plugged);
  const separate = plugged.edges.filter((e) => e.targetHandle === 'merge.1-input-context');
  expect(separate).toHaveLength(1);
  expect(bus(reconcileBuses({ ...plugged, edges: separate })).plugs).toEqual([]);
});
